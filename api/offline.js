import crypto from 'node:crypto';
import supabase from './db-client.js';
import { cors, requireUser, sendError, requireAdminWrite, T, sha256 } from './_shared.js';
import { signOfflinePermit, verifyOfflinePermit } from './_offline.js';
import scheduleHandler from './schedule.js';
import teachersHandler from './teachers.js';
import classesHandler from './classes.js';
import subjectsHandler from './subjects.js';
import settingsHandler from './settings.js';
import authHandler from './auth.js';


async function issuePermit(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (ctx.role !== 'principal') return res.status(403).json({ error: 'تصريح العمل دون إنترنت خاص بمدير المدرسة' });
    if (!(await requireAdminWrite(ctx, req, res))) return;

    const { data: setting, error } = await supabase
      .from(T.settings)
      .select('value')
      .eq('id', ctx.school_id + ':admin_code_hash')
      .maybeSingle();
    if (error) throw error;

    const issuedAt = Date.now();
    const expiresAt = issuedAt + 7 * 24 * 60 * 60 * 1000;
    const signed = signOfflinePermit({
      v: 1,
      account_id: ctx.account.id,
      school_id: ctx.school_id,
      role: 'principal',
      iat: issuedAt,
      exp: expiresAt,
      code_fingerprint: sha256(setting?.value || 'DEFAULT_ADMIN_CODE'),
    });

    return res.status(200).json({
      ...signed,
      account_id: ctx.account.id,
      school_id: ctx.school_id,
      issued_at: new Date(issuedAt).toISOString(),
      expires_at: new Date(expiresAt).toISOString(),
    });
  } catch (err) {
    if (String(err?.message || '').includes('Offline signing key')) {
      return res.status(503).json({ error: 'تصريح العمل دون إنترنت غير مفعّل على الخادم حالياً. تواصل مع مسؤول النظام.' });
    }
    sendError(res, err);
  }
}



const OPERATIONS_TABLE = 'sm_offline_operations';
const MAX_OPERATIONS = 20;
const MAX_PERMIT_AGE = 7 * 24 * 60 * 60 * 1000 + 60 * 1000;

function responseShim() {
  return {
    statusCode: 200,
    body: null,
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end(body) { this.body = body || null; return this; },
  };
}

function responseResult(id, status, body, ok = status >= 200 && status < 300) {
  return { id, status, ok, body };
}


function resolveOfflineRoute(operation) {
  const path = String(operation?.path || '');
  const method = String(operation?.method || '').toUpperCase();
  const body = operation?.body || {};
  if (path === '/api/schedule' && method === 'POST' && body.action === 'bulk') return { type: 'schedule', handler: scheduleHandler };
  if (path === '/api/teachers' && ['POST', 'PUT', 'DELETE'].includes(method)) return { type: 'teacher', table: T.teachers, key: 'id', handler: teachersHandler };
  if (path === '/api/classes' && ['POST', 'PUT', 'DELETE'].includes(method)) return { type: 'class', table: T.classes, key: 'id', handler: classesHandler };
  if (path === '/api/subjects' && ['POST', 'PUT', 'DELETE'].includes(method)) return { type: 'subject', table: T.subjects, key: 'key', handler: subjectsHandler };
  if (path === '/api/settings' && method === 'PUT') return { type: 'settings', handler: settingsHandler };
  if (path === '/api/classes?resource=students' && ['POST', 'PUT', 'DELETE'].includes(method)) {
    if (method === 'POST' && body.action === 'import') return { type: 'student_import', handler: classesHandler, query: { resource: 'students' } };
    if (method === 'POST' && body.action === 'attendance') return { type: 'attendance', handler: classesHandler, query: { resource: 'students' } };
    if (method === 'POST' && body.action === 'create') return { type: 'student', table: 'sm_students', key: 'id', handler: classesHandler, query: { resource: 'students' } };
    if (method === 'PUT' || method === 'DELETE') return { type: 'student', table: 'sm_students', key: 'id', handler: classesHandler, query: { resource: 'students' } };
  }
  if (path === '/api/auth' && method === 'PUT' && !body.password) return { type: 'account', table: T.accounts, key: 'id', handler: authHandler };
  return null;
}

function projectRecord(type, row) {
  if (!row) return null;
  const fields = {
    teacher: ['id', 'name', 'subject', 'phone', 'classes'],
    class: ['id', 'grade', 'section', 'name'],
    subject: ['key', 'label', 'color', 'grades'],
    student: ['id', 'class_id', 'name', 'student_code'],
    account: ['id', 'username', 'full_name', 'role', 'teacher_id', 'active', 'permissions'],
  }[type] || [];
  const result = {};
  for (const field of fields) {
    let value = row[field] ?? null;
    if (Array.isArray(value)) value = [...value].map(String).sort();
    if (field === 'permissions' && value && typeof value === 'object') value = Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
    result[field] = value;
  }
  return JSON.stringify(result);
}

function patchMatches(type, current, body) {
  if (!current) return false;
  const keys = {
    teacher: ['name', 'subject', 'phone', 'classes'],
    class: ['grade', 'section', 'name'],
    subject: ['label', 'color', 'grades'],
    student: ['name', 'class_id', 'student_code'],
    account: ['full_name', 'role', 'teacher_id', 'active', 'permissions'],
  }[type] || [];
  const desired = {};
  const actual = {};
  for (const key of keys) if (body[key] !== undefined) {
    let value = body[key] ?? null;
    let currentValue = current[key] ?? null;
    if (Array.isArray(value)) value = [...value].map(String).sort();
    if (Array.isArray(currentValue)) currentValue = [...currentValue].map(String).sort();
    if (['name', 'full_name', 'label', 'subject'].includes(key) && typeof value === 'string') value = value.trim().replace(/\s+/g, ' ');
    if (['phone', 'student_code', 'teacher_id'].includes(key) && value === '') value = null;
    if (type === 'class' && key === 'name' && !value) value = 'الصف ' + body.grade + ' ' + (body.section === 'A' ? 'ألف' : body.section === 'B' ? 'باء' : body.section);
    if (key === 'permissions' && value && typeof value === 'object') value = Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]]));
    if (key === 'permissions' && currentValue && typeof currentValue === 'object') currentValue = Object.fromEntries(Object.keys(currentValue).sort().map((k) => [k, currentValue[k]]));
    desired[key] = value;
    actual[key] = currentValue;
  }
  return JSON.stringify(desired) === JSON.stringify(actual);
}

function normalizeAbsences(rows) {
  const unique = new Map();
  for (const row of rows || []) unique.set(String(row.student_id), { student_id: String(row.student_id), reason: row.reason || null });
  return [...unique.values()].sort((a, b) => a.student_id.localeCompare(b.student_id));
}

async function processGenericOperation(ctx, req, adminToken, operation, route) {
  const body = operation.body || {};
  const id = String(operation.id);
  let current = null;
  let currentSettings = null;

  if (route.type === 'settings') {
    const { data, error } = await supabase.from(T.settings).select('key,value').eq('school_id', ctx.school_id);
    if (error) throw error;
    currentSettings = {};
    for (const row of data || []) if (!String(row.key).startsWith('admin_code')) currentSettings[row.key] = row.value;
    const keys = ['school_name', 'academic_year', 'principal_name', 'deputy_name'].filter((key) => body[key] !== undefined);
    const desiredAlreadyApplied = keys.every((key) => String(currentSettings[key] ?? '') === String(body[key] ?? ''));
    if (desiredAlreadyApplied) return await finishGenericOperation(ctx, id, 200, { ok: true, already_applied: true });
    if (!operation.baseData || keys.some((key) => String(currentSettings[key] ?? '') !== String(operation.baseData[key] ?? ''))) {
      return await finishGenericOperation(ctx, id, 409, { error: 'تغيّرت إعدادات المدرسة على الخادم منذ آخر تحميل. احتفظنا بتعديلاتك محلياً ولم نستبدل إعدادات أحدث.', code: 'OFFLINE_BASE_VERSION_CONFLICT' }, false);
    }
  } else if (route.type === 'attendance') {
    const classId = String(body.class_id || '');
    const date = String(body.date || '');
    const { data, error } = await supabase.from('sm_student_absences').select('student_id,reason').eq('school_id', ctx.school_id).eq('class_id', classId).eq('attendance_date', date);
    if (error) throw error;
    const currentCanonical = JSON.stringify(normalizeAbsences(data));
    const desiredCanonical = JSON.stringify(normalizeAbsences((body.absent_ids || []).map((student_id) => ({ student_id, reason: String(body.reason || '').trim() || null }))));
    if (currentCanonical === desiredCanonical) return await finishGenericOperation(ctx, id, 200, { ok: true, already_applied: true });
    if (!Array.isArray(operation.baseData) || currentCanonical !== JSON.stringify(normalizeAbsences(operation.baseData))) {
      return await finishGenericOperation(ctx, id, 409, { error: 'تغيّرت غيابات هذه الشعبة والتاريخ على الخادم منذ آخر تحميل. احتفظنا بتعديلاتك محلياً ولم نستبدل السجل الأحدث.', code: 'OFFLINE_BASE_VERSION_CONFLICT' }, false);
    }
  } else if (route.type !== 'student_import') {
    const keyValue = String(body[route.key] || '');
    const { data, error } = await supabase.from(route.table).select('*').eq('school_id', ctx.school_id).eq(route.key, keyValue).maybeSingle();
    if (error) throw error;
    current = data;
    if (operation.method === 'POST') {
      if (current) {
        const same = route.type === 'class'
          ? current.grade === body.grade && current.section === body.section
          : patchMatches(route.type, current, body);
        if (same) return await finishGenericOperation(ctx, id, 200, { ok: true, already_applied: true });
        return await finishGenericOperation(ctx, id, 409, { error: 'يوجد سجل آخر يستخدم نفس المعرّف؛ لم نكتب فوق البيانات الموجودة.', code: 'OFFLINE_ID_CONFLICT' }, false);
      }
    } else if (operation.method === 'DELETE') {
      if (!current) return await finishGenericOperation(ctx, id, 200, { ok: true, already_applied: true });
      if (!operation.baseRecord || projectRecord(route.type, current) !== projectRecord(route.type, operation.baseRecord)) {
        return await finishGenericOperation(ctx, id, 409, { error: 'تغيّرت بيانات هذا السجل على الخادم منذ آخر تحميل. احتفظنا بتعديلك محلياً ولم نحذف النسخة الأحدث.', code: 'OFFLINE_BASE_VERSION_CONFLICT' }, false);
      }
    } else {
      if (!current) return await finishGenericOperation(ctx, id, 404, { error: 'السجل المطلوب تعديله لم يعد موجوداً على الخادم.' }, false);
      if (patchMatches(route.type, current, body)) return await finishGenericOperation(ctx, id, 200, { ok: true, already_applied: true });
      if (!operation.baseRecord || projectRecord(route.type, current) !== projectRecord(route.type, operation.baseRecord)) {
        return await finishGenericOperation(ctx, id, 409, { error: 'تغيّرت بيانات هذا السجل على الخادم منذ آخر تحميل. احتفظنا بتعديلك محلياً ولم نستبدل النسخة الأحدث.', code: 'OFFLINE_BASE_VERSION_CONFLICT' }, false);
      }
    }
  }

  const subReq = {
    method: operation.method,
    headers: { ...req.headers, 'x-admin-token': adminToken, 'x-offline-sync': '1' },
    body,
    query: route.query || {},
  };
  const subRes = responseShim();
  await route.handler(subReq, subRes);
  const status = Number(subRes.statusCode || 500);
  const responseBody = subRes.body || { error: 'لم يرجع الخادم نتيجة واضحة للعملية' };
  return await finishGenericOperation(ctx, id, status, responseBody, status >= 200 && status < 300);
}

async function finishGenericOperation(ctx, id, status, body, ok = status >= 200 && status < 300) {
  const nextStatus = ok ? 'completed' : status >= 500 ? 'pending' : 'failed';
  const { error } = await supabase.from(OPERATIONS_TABLE).update({
    status: nextStatus,
    response: { status, body },
    processed_at: nextStatus === 'pending' ? null : new Date().toISOString(),
  }).eq('operation_id', id).eq('school_id', ctx.school_id);
  if (error) throw error;
  return responseResult(id, status, body, ok);
}

async function processOperation(ctx, req, adminToken, operation) {
  const id = String(operation?.id || '');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(id)) return responseResult(id, 400, { error: 'معرّف عملية المزامنة غير صحيح' }, false);
  const route = resolveOfflineRoute(operation);
  if (!route) return responseResult(id, 400, { error: 'نوع التعديل غير مدعوم للمزامنة دون إنترنت' }, false);
  const body = operation.body || {};
  const classId = String(body.class_id || '');
  if (route.type === 'schedule' && (!classId || !Array.isArray(body.entries) || body.entries.length > 30)) {
    return responseResult(id, 400, { error: 'بيانات الجدول غير مكتملة أو تتجاوز الحد المسموح' }, false);
  }
  if (route.type === 'student_import' && (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 2000)) {
    return responseResult(id, 400, { error: 'قائمة استيراد التلاميذ غير صالحة أو تتجاوز الحد المسموح' }, false);
  }
  if (route.type === 'attendance' && (!body.class_id || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) || !Array.isArray(body.absent_ids) || body.absent_ids.length > 5000)) {
    return responseResult(id, 400, { error: 'بيانات تسجيل الغياب غير مكتملة' }, false);
  }
  const deviceId = String(operation.deviceId || '').slice(0, 120);
  if (!deviceId) return responseResult(id, 400, { error: 'معرّف الجهاز مفقود' }, false);

  const hashPayload = route.type === 'schedule' && operation.baseRecord === undefined && operation.baseData === undefined
    ? { path: operation.path, method: operation.method, body }
    : { path: operation.path, method: operation.method, body, baseRecord: operation.baseRecord || null, baseData: operation.baseData || null };
  const requestHash = crypto.createHash('sha256').update(JSON.stringify(hashPayload)).digest('hex');

  const { data: prior, error: priorError } = await supabase
    .from(OPERATIONS_TABLE)
    .select('operation_id,account_id,request_hash,status,response,created_at')
    .eq('operation_id', id)
    .eq('school_id', ctx.school_id)
    .maybeSingle();
  if (priorError) throw priorError;

  if (prior) {
    if (prior.account_id !== ctx.account.id || prior.request_hash !== requestHash) {
      return responseResult(id, 409, { error: 'معرّف العملية مستخدم لبيانات مختلفة؛ تم إيقاف المزامنة لحماية الجدول' }, false);
    }
    if (prior.status === 'completed' && prior.response) {
      return responseResult(id, prior.response.status || 200, prior.response.body || { ok: true });
    }
    if (prior.status === 'failed' && prior.response) {
      return responseResult(id, prior.response.status || 409, prior.response.body || { error: 'فشلت العملية سابقاً' }, false);
    }
    if (prior.status === 'processing' && Date.now() - new Date(prior.created_at).getTime() < 120000) {
      return responseResult(id, 202, { error: 'العملية قيد المعالجة؛ ستتم مراجعتها تلقائياً' }, false);
    }
    const { error } = await supabase.from(OPERATIONS_TABLE)
      .update({ status: 'processing', response: null, processed_at: null })
      .eq('operation_id', id).eq('school_id', ctx.school_id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from(OPERATIONS_TABLE).insert({
      operation_id: id,
      school_id: ctx.school_id,
      account_id: ctx.account.id,
      device_id: deviceId,
      operation_type: route.type + '.' + String(operation.method).toLowerCase(),
      entity_type: route.type,
      entity_id: route.type === 'schedule' ? classId : route.type === 'settings' ? ctx.school_id : route.type === 'attendance' ? (String(body.class_id) + ':' + String(body.date)) : route.type === 'student_import' ? 'import-batch' : String(body.id || body.key || ''),
      request_hash: requestHash,
      status: 'processing',
      created_at: new Date().toISOString(),
    });
    if (error) {
      if (error.code === '23505') return responseResult(id, 202, { error: 'العملية قيد المعالجة؛ أعد المحاولة بعد قليل' }, false);
      throw error;
    }
  }

  if (route.type !== 'schedule') return await processGenericOperation(ctx, req, adminToken, operation, route);

  if (!Array.isArray(body.base_entries) || body.base_entries.length > 30) {
    const conflictBody = { error: 'نسخة الجدول الأساسية غير موجودة؛ لم نكتب فوق بيانات الخادم' };
    await supabase.from(OPERATIONS_TABLE).update({
      status: 'failed',
      response: { status: 409, body: conflictBody },
      processed_at: new Date().toISOString(),
    }).eq('operation_id', id).eq('school_id', ctx.school_id);
    return responseResult(id, 409, conflictBody, false);
  }

  const { data: teacherRows, error: teacherError } = await supabase
    .from('sm_teachers')
    .select('id,subject')
    .eq('school_id', ctx.school_id);
  if (teacherError) throw teacherError;
  const teacherSubjects = new Map((teacherRows || []).map((teacher) => [String(teacher.id), teacher.subject || null]));
  const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const normalize = (rows) => (rows || []).map((entry) => ({
    day: String(entry.day),
    period: Number(entry.period),
    teacher_id: String(entry.teacher_id),
    subject: entry.subject || teacherSubjects.get(String(entry.teacher_id)) || null,
  })).sort((a, b) => compareText(a.day, b.day)
    || a.period - b.period
    || compareText(a.teacher_id, b.teacher_id)
    || compareText(String(a.subject || ''), String(b.subject || '')));

  const { data: currentRows, error: currentError } = await supabase
    .from('sm_entries')
    .select('day,period,teacher_id,subject')
    .eq('school_id', ctx.school_id)
    .eq('class_id', classId);
  if (currentError) throw currentError;

  const currentCanonical = JSON.stringify(normalize(currentRows));
  const desiredCanonical = JSON.stringify(normalize(body.entries));
  const baseCanonical = JSON.stringify(normalize(body.base_entries));

  if (currentCanonical === desiredCanonical) {
    const alreadyApplied = { ok: true, already_applied: true };
    await supabase.from(OPERATIONS_TABLE).update({
      status: 'completed',
      response: { status: 200, body: alreadyApplied },
      processed_at: new Date().toISOString(),
    }).eq('operation_id', id).eq('school_id', ctx.school_id);
    return responseResult(id, 200, alreadyApplied);
  }

  if (currentCanonical !== baseCanonical) {
    const conflictBody = {
      error: 'تغيّر جدول هذا الصف على الخادم منذ آخر مزامنة. احتفظنا بتعديلاتك محلياً ولم نستبدل تعديلات الموقع؛ افتح الجدول وراجع التغييرات ثم احفظ من جديد.',
      code: 'OFFLINE_BASE_VERSION_CONFLICT',
    };
    await supabase.from(OPERATIONS_TABLE).update({
      status: 'failed',
      response: { status: 409, body: conflictBody },
      processed_at: new Date().toISOString(),
    }).eq('operation_id', id).eq('school_id', ctx.school_id);
    return responseResult(id, 409, conflictBody, false);
  }

  const subReq = {
    method: 'POST',
    headers: { ...req.headers, 'x-admin-token': adminToken },
    body,
    query: {},
  };
  const subRes = responseShim();
  await scheduleHandler(subReq, subRes);
  const status = Number(subRes.statusCode || 500);
  const responseBody = subRes.body || { error: 'لم يرجع الخادم نتيجة واضحة للعملية' };
  const nextStatus = status >= 200 && status < 300 ? 'completed' : status >= 500 ? 'pending' : 'failed';
  const { error: updateError } = await supabase.from(OPERATIONS_TABLE)
    .update({
      status: nextStatus,
      response: { status, body: responseBody },
      processed_at: nextStatus === 'pending' ? null : new Date().toISOString(),
    })
    .eq('operation_id', id)
    .eq('school_id', ctx.school_id);
  if (updateError) throw updateError;
  return responseResult(id, status, responseBody);
}

async function syncHandler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (ctx.role !== 'principal') return res.status(403).json({ error: 'مزامنة التعديلات دون إنترنت متاحة لمدير المدرسة فقط' });

    let permit;
    try { permit = verifyOfflinePermit(req.headers['x-offline-permit']); }
    catch { return res.status(503).json({ error: 'تعذر التحقق من تصريح المزامنة على الخادم' }); }
    if (!permit || permit.v !== 1 || permit.role !== 'principal'
      || permit.account_id !== ctx.account.id || permit.school_id !== ctx.school_id
      || !Number.isFinite(permit.iat) || !Number.isFinite(permit.exp)
      || permit.exp <= Date.now() || permit.iat > Date.now() + 60000
      || permit.exp - permit.iat > MAX_PERMIT_AGE) {
      return res.status(403).json({ error: 'انتهت صلاحية تصريح العمل دون إنترنت أو لم يعد صالحاً. اتصل بالإنترنت وأدخل رمز المدير مجدداً.' });
    }

    const { data: setting, error: settingError } = await supabase
      .from(T.settings)
      .select('value')
      .eq('id', ctx.school_id + ':admin_code_hash')
      .maybeSingle();
    if (settingError) throw settingError;
    if (sha256(setting?.value || 'DEFAULT_ADMIN_CODE') !== permit.code_fingerprint) {
      return res.status(403).json({ error: 'تغيّر رمز المدير منذ إصدار التصريح؛ أدخل الرمز الحالي قبل المزامنة.' });
    }

    const operations = Array.isArray(req.body?.operations) ? req.body.operations : [];
    if (!operations.length || operations.length > MAX_OPERATIONS) {
      return res.status(400).json({ error: 'يجب إرسال عملية واحدة إلى 20 عمليات في كل دفعة' });
    }

    const temporaryToken = crypto.randomBytes(32).toString('hex');
    const { error: sessionError } = await supabase.from(T.adminSessions).insert({
      id: sha256(temporaryToken),
      school_id: ctx.school_id,
      account_id: ctx.account.id,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    if (sessionError) throw sessionError;

    try {
      const results = [];
      for (const operation of operations) {
        results.push(await processOperation(ctx, req, temporaryToken, operation));
      }
      return res.status(200).json({ results });
    } finally {
      await supabase.from(T.adminSessions).delete().eq('id', sha256(temporaryToken));
    }
  } catch (err) {
    sendError(res, err);
  }
}



async function desktopUpdateHandler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    // Public read-only update discovery; school authentication is not required.
    const { data: manifestBlob, error: manifestError } = await supabase.storage
      .from('desktop-updates')
      .download('latest.json');
    if (manifestError || !manifestBlob) return res.status(404).json({ error: 'No desktop update has been published yet.' });
    const manifest = JSON.parse(await manifestBlob.text());
    const validVersion = typeof manifest?.version === 'string' && /^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$/.test(manifest.version);
    const validHash = /^[a-f0-9]{64}$/.test(manifest?.sha256 || '');
    const validSize = Number.isSafeInteger(manifest?.size) && manifest.size > 0;
    const parts = manifest?.parts;
    if (!validVersion || !validHash || !validSize || !Array.isArray(parts) || parts.length < 1 || parts.length > 32) {
      return res.status(502).json({ error: 'The update manifest is invalid.' });
    }
    let totalSize = 0;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const expectedFile = `releases/${manifest.version}/SchoolManagement-win-x64.part${String(i).padStart(3, '0')}`;
      if (!part || part.file !== expectedFile || !Number.isSafeInteger(part.size) || part.size < 1 || part.size > 45 * 1024 * 1024) {
        return res.status(502).json({ error: 'The update manifest contains an invalid package part.' });
      }
      totalSize += part.size;
    }
    if (totalSize !== manifest.size) return res.status(502).json({ error: 'The update package size does not match its parts.' });
    const downloads = [];
    for (const part of parts) {
      const { data: signed, error: signedError } = await supabase.storage
        .from('desktop-updates')
        .createSignedUrl(part.file, 300);
      if (signedError || !signed?.signedUrl) return res.status(502).json({ error: 'Could not create a secure update download link.' });
      downloads.push({ download_url: signed.signedUrl, size: part.size });
    }
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(200).json({ version: manifest.version, sha256: manifest.sha256, size: manifest.size, platform: 'windows-x64', parts: downloads });
  } catch (error) {
    console.error('desktop update check failed:', error?.message || 'unknown error');
    return res.status(500).json({ error: 'Could not check for desktop updates.' });
  }
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const action = req.body?.action;
  if (action === 'desktop_update') return desktopUpdateHandler(req, res);
  if (action === 'issue_permit') return issuePermit(req, res);
  if (action === 'sync') return syncHandler(req, res);
  return res.status(400).json({ error: 'Offline action not supported' });
}
