import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T } from './_shared.js';
import { sendNotificationPush, notifyTeachersOfScheduleChange } from './_notifications.js';

function clean(body) {
  return {
    name: String(body?.name || '').trim(),
    subject: String(body?.subject || '').trim(),
    phone: body?.phone ? String(body.phone).trim() : null,
    classes: Array.isArray(body?.classes) ? [...new Set(body.classes.map(String))] : [],
  };
}

async function validate(sid, t, res) {
  if (t.name.length < 3) {
    res.status(400).json({ error: 'اسم المدرس مطلوب (3 أحرف على الأقل)', field: 'name' });
    return false;
  }
  if (!t.subject) {
    res.status(400).json({ error: 'يرجى اختيار المادة', field: 'subject' });
    return false;
  }
  const { data: subj } = await supabase.from(T.subjects).select('key').eq('school_id', sid).eq('key', t.subject).maybeSingle();
  if (!subj) {
    res.status(400).json({ error: 'المادة المختارة غير موجودة في مدرستك', field: 'subject' });
    return false;
  }
  if (t.classes.length) {
    const { data: cls } = await supabase.from(T.classes).select('id').eq('school_id', sid).in('id', t.classes);
    const valid = new Set((cls || []).map((c) => c.id));
    t.classes = t.classes.filter((c) => valid.has(c));
  }
  return true;
}

function baghdadToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function isIsoDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value); }


async function notificationsResource(req, res, ctx) {
  const sid = ctx.school_id;
  if (req.method === 'GET') {
    if (req.query?.config === 'push') {
      return res.status(200).json({
        enabled: !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
        publicKey: process.env.VAPID_PUBLIC_KEY || null,
      });
    }
    if (ctx.role === 'principal') {
      const { data: notifications, error } = await supabase.from(T.notifications)
        .select('*').eq('school_id', sid).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      if (!notifications?.length) return res.status(200).json([]);
      const ids = notifications.map((item) => item.id);
      const [reads, accounts, teachers] = await Promise.all([
        supabase.from(T.notificationReads).select('notification_id,account_id,read_at').eq('school_id', sid).in('notification_id', ids),
        supabase.from(T.accounts).select('id,full_name,teacher_id').eq('school_id', sid),
        supabase.from(T.teachers).select('id,name').eq('school_id', sid),
      ]);
      for (const result of [reads, accounts, teachers]) if (result.error) throw result.error;
      const accountMap = new Map((accounts.data || []).map((item) => [item.id, item]));
      const teacherMap = new Map((teachers.data || []).map((item) => [item.id, item.name]));
      const readMap = new Map();
      for (const read of reads.data || []) {
        const list = readMap.get(read.notification_id) || [];
        const account = accountMap.get(read.account_id);
        list.push({
          account_id: read.account_id, full_name: account?.full_name || 'مدرس',
          teacher_name: account?.teacher_id ? teacherMap.get(account.teacher_id) || '' : '',
          read_at: read.read_at,
        });
        readMap.set(read.notification_id, list);
      }
      return res.status(200).json(notifications.map((item) => {
        const read_by = readMap.get(item.id) || [];
        return { ...item, read_count: read_by.length, read_by };
      }));
    }
    if (ctx.role !== 'teacher' || !ctx.account.teacher_id) {
      return res.status(403).json({ error: 'صندوق الإشعارات متاح لحسابات المدرسين فقط' });
    }
    const [broadcast, targeted, reads] = await Promise.all([
      supabase.from(T.notifications).select('*').eq('school_id', sid).is('target_teacher_id', null).order('created_at', { ascending: false }).limit(100),
      supabase.from(T.notifications).select('*').eq('school_id', sid).eq('target_teacher_id', ctx.account.teacher_id).order('created_at', { ascending: false }).limit(100),
      supabase.from(T.notificationReads).select('notification_id,read_at').eq('school_id', sid).eq('account_id', ctx.account.id),
    ]);
    for (const result of [broadcast, targeted, reads]) if (result.error) throw result.error;
    const readMap = new Map((reads.data || []).map((item) => [item.notification_id, item.read_at]));
    const items = [...(broadcast.data || []), ...(targeted.data || [])]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 100)
      .map((item) => ({ ...item, is_read: readMap.has(item.id), read_at: readMap.get(item.id) || null }));
    return res.status(200).json(items);
  }

  if (req.method === 'POST') {
    const action = String(req.body?.action || '');
    if (action === 'send') {
      if (ctx.role !== 'principal') return res.status(403).json({ error: 'إرسال الإشعارات متاح لمدير المدرسة فقط' });
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();
      const targetTeacherId = req.body?.target_teacher_id ? String(req.body.target_teacher_id) : null;
      if (!title || title.length > 120) return res.status(400).json({ error: 'عنوان الإشعار مطلوب وبحد أقصى 120 حرفاً' });
      if (!body || body.length > 2000) return res.status(400).json({ error: 'نص الإشعار مطلوب وبحد أقصى 2000 حرف' });
      if (targetTeacherId) {
        const { data: teacher, error } = await supabase.from(T.teachers).select('id')
          .eq('school_id', sid).eq('id', targetTeacherId).maybeSingle();
        if (error) throw error;
        if (!teacher) return res.status(404).json({ error: 'المدرس المحدد غير موجود في مدرستك' });
      }
      const { data, error } = await supabase.from(T.notifications).insert({
        school_id: sid, created_by: ctx.account.id, target_teacher_id: targetTeacherId, title, body,
      }).select().single();
      if (error) throw error;
      await logActivity(ctx, 'إرسال إشعار: ' + title, 'notification');
      const push = await sendNotificationPush(data);
      return res.status(201).json({ ...data, push_sent: push.sent, push_total: push.total });
    }
    if (action === 'read') {
      if (ctx.role !== 'teacher' || !ctx.account.teacher_id) return res.status(403).json({ error: 'تسجيل قراءة الإشعار متاح للمدرس فقط' });
      const notificationId = String(req.body?.notification_id || '');
      if (!notificationId) return res.status(400).json({ error: 'الإشعار غير محدد' });
      const { data: notice, error: noticeError } = await supabase.from(T.notifications)
        .select('id,target_teacher_id').eq('school_id', sid).eq('id', notificationId).maybeSingle();
      if (noticeError) throw noticeError;
      if (!notice) return res.status(404).json({ error: 'الإشعار غير موجود' });
      if (notice.target_teacher_id && notice.target_teacher_id !== ctx.account.teacher_id) {
        return res.status(403).json({ error: 'هذا الإشعار غير موجه إلى حسابك' });
      }
      const { error } = await supabase.from(T.notificationReads).upsert({
        school_id: sid, notification_id: notificationId, account_id: ctx.account.id,
      }, { onConflict: 'notification_id,account_id', ignoreDuplicates: true });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    if (action === 'subscribe') {
      if (ctx.role !== 'teacher' || !ctx.account.teacher_id) return res.status(403).json({ error: 'تفعيل إشعارات الجهاز متاح لحساب المدرس فقط' });
      const subscription = req.body?.subscription || {};
      const endpoint = String(subscription.endpoint || '');
      const p256dh = String(subscription.keys?.p256dh || '');
      const auth = String(subscription.keys?.auth || '');
      if (!endpoint.startsWith('https://') || !p256dh || !auth) return res.status(400).json({ error: 'بيانات اشتراك الإشعارات غير صالحة' });
      const { error } = await supabase.from(T.pushSubscriptions).upsert({
        school_id: sid, account_id: ctx.account.id, teacher_id: ctx.account.teacher_id,
        endpoint, p256dh, auth, user_agent: String(req.headers['user-agent'] || '').slice(0, 300),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'endpoint' });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    if (action === 'unsubscribe') {
      if (ctx.role !== 'teacher') return res.status(403).json({ error: 'غير مسموح' });
      const endpoint = String(req.body?.endpoint || '');
      if (!endpoint) return res.status(400).json({ error: 'اشتراك الإشعارات غير محدد' });
      const { error } = await supabase.from(T.pushSubscriptions).delete()
        .eq('school_id', sid).eq('account_id', ctx.account.id).eq('endpoint', endpoint);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'إجراء إشعارات غير معروف' });
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;

    if (String(req.query?.resource || '') === 'notifications') return await notificationsResource(req, res, ctx);

    // Attendance is routed through this existing function to stay within Vercel Hobby's function limit.
    if (String(req.query?.resource || '') === 'attendance') {
      if (ctx.role !== 'principal') return res.status(403).json({ error: 'سجل حضور المدرسين متاح لمدير المدرسة فقط' });
      if (req.method === 'GET') {
        const date = String(req.query?.date || '');
        const month = String(req.query?.month || '');
        let query = supabase.from(T.teacherAttendance).select(month ? 'id, teacher_id, attendance_date, signed_at' : 'id, teacher_id, attendance_date, signed_at, signature_data').eq('school_id', sid);
        if (month) {
          if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'صيغة الشهر غير صحيحة' });
          const [year, mm] = month.split('-').map(Number);
          const next = new Date(Date.UTC(year, mm, 1)).toISOString().slice(0, 10);
          query = query.gte('attendance_date', `${month}-01`).lt('attendance_date', next);
        } else {
          const selected = date || baghdadToday();
          if (!isIsoDate(selected)) return res.status(400).json({ error: 'صيغة التاريخ غير صحيحة' });
          query = query.eq('attendance_date', selected);
        }
        const { data, error } = await query.order('signed_at', { ascending: true }).limit(5000);
        if (error) throw error;
        return res.status(200).json({ records: data || [] });
      }
      if (req.method === 'POST') {
        if (!(await requireAdminWrite(ctx, req, res))) return;
        const teacherId = String(req.body?.teacher_id || '').trim();
        const signature = String(req.body?.signature_data || '');
        if (!teacherId) return res.status(400).json({ error: 'يرجى اختيار المدرس' });
        if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(signature)) return res.status(400).json({ error: 'التوقيع غير صالح، يرجى إعادة التوقيع' });
        const bytes = Buffer.from(signature.slice(signature.indexOf(',') + 1), 'base64');
        if (bytes.length < 100 || bytes.length > 512000 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return res.status(400).json({ error: 'حجم أو صيغة صورة التوقيع غير مقبولة' });
        const { data: teacher, error: teacherError } = await supabase.from(T.teachers).select('id, name').eq('school_id', sid).eq('id', teacherId).maybeSingle();
        if (teacherError) throw teacherError;
        if (!teacher) return res.status(404).json({ error: 'المدرس غير موجود في هذه المدرسة' });
        const { data, error } = await supabase.from(T.teacherAttendance).insert({ school_id: sid, teacher_id: teacherId, attendance_date: baghdadToday(), signature_data: signature, signed_by_account: ctx.account.id }).select('id, teacher_id, attendance_date, signed_at').single();
        if (error?.code === '23505') return res.status(409).json({ error: 'هذا المدرس مسجل حضوره مسبقاً اليوم' });
        if (error) throw error;
        await logActivity(ctx, `تم تسجيل حضور المدرس: ${teacher.name}`, 'attendance');
        return res.status(201).json(data);
      }
      return res.status(405).json({ error: 'Method not allowed' });
    }

    if (req.method === 'GET') {
      let q = supabase.from(T.teachers).select('*').eq('school_id', sid).order('created_at');
      if (ctx.restrictedTeacher) q = q.eq('id', ctx.account.teacher_id || '__none__');
      const { data, error } = await q;
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const t = clean(req.body);
      if (!(await validate(sid, t, res))) return;
      const suppliedId = String(req.headers['x-offline-sync'] === '1' ? req.body?.id || '' : '');
      const id = /^t_off_[a-z0-9]+$/i.test(suppliedId) ? suppliedId : `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const { data, error } = await supabase.from(T.teachers).insert({ id, school_id: sid, ...t }).select().single();
      if (error) throw error;
      await logActivity(ctx, `إضافة مدرس جديد: ${t.name}`, 'teacher');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const t = clean(req.body);
      if (!(await validate(sid, t, res))) return;
      const { data: before } = await supabase.from(T.teachers).select('*').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { data, error } = await supabase.from(T.teachers).update(t).eq('school_id', sid).eq('id', id).select().single();
      if (error) throw error;
      if (before.subject !== t.subject) {
        await supabase.from(T.entries).update({ subject: t.subject }).eq('school_id', sid).eq('teacher_id', id).eq('subject', before.subject);
      }
      await logActivity(ctx, `تعديل بيانات المدرس: ${t.name}`, 'teacher');
      const profileChanged = before.name !== t.name || before.subject !== t.subject || String(before.phone || '') !== String(t.phone || '') || JSON.stringify(before.classes || []) !== JSON.stringify(t.classes || []);
      if (profileChanged) {
        try {
          await notifyTeachersOfScheduleChange(sid, ctx.account.id, [id], 'قام مدير المدرسة بتحديث بياناتك الدراسية. افتح حسابك للاطلاع على المعلومات المحدّثة.');
        } catch (noticeError) { console.error('Teacher profile notification failed:', noticeError); }
      }
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const { data: before } = await supabase.from(T.teachers).select('name').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { error: e1 } = await supabase.from(T.entries).delete().eq('school_id', sid).eq('teacher_id', id);
      if (e1) throw e1;
      await supabase.from(T.accounts).update({ teacher_id: null, active: false }).eq('school_id', sid).eq('teacher_id', id);
      const { error } = await supabase.from(T.teachers).delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await logActivity(ctx, `حذف المدرس: ${before.name} وحصصه من الجداول`, 'teacher');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
