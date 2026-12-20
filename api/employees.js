import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite } from './_shared.js';

function baghdadToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function isIsoDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)); }
function validSignature(value) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value)) return false;
  const bytes = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
  return bytes.length >= 100 && bytes.length <= 512000 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (ctx.role !== 'principal') return res.status(403).json({ error: 'سجل حضور الموظفين متاح لمدير المدرسة فقط' });
    const sid = ctx.school_id;
    if (req.method === 'GET') {
      const date = String(req.query?.date || '');
      const month = String(req.query?.month || '');
      let query = supabase.from('sm_employee_attendance').select(month ? 'id, employee_id, attendance_date, signed_at' : 'id, employee_id, attendance_date, signed_at, signature_data').eq('school_id', sid);
      if (month) {
        if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'صيغة الشهر غير صحيحة' });
        const [year, mm] = month.split('-').map(Number);
        if (mm < 1 || mm > 12) return res.status(400).json({ error: 'صيغة الشهر غير صحيحة' });
        const next = new Date(Date.UTC(year, mm, 1)).toISOString().slice(0, 10);
        query = query.gte('attendance_date', `${month}-01`).lt('attendance_date', next);
      } else {
        const selected = date || baghdadToday();
        if (!isIsoDate(selected)) return res.status(400).json({ error: 'صيغة التاريخ غير صحيحة' });
        query = query.eq('attendance_date', selected);
      }
      const [{ data: employees, error: employeeError }, { data: records, error: recordError }] = await Promise.all([
        supabase.from('sm_employees').select('id,name,created_at').eq('school_id', sid).order('created_at', { ascending: true }),
        query.order('signed_at', { ascending: true }).limit(5000),
      ]);
      if (employeeError) throw employeeError;
      if (recordError) throw recordError;
      return res.status(200).json({ employees: employees || [], records: records || [] });
    }
    if (req.method === 'POST') {
      if (!(await requireAdminWrite(ctx, req, res))) return;
      if (String(req.body?.action || '') === 'add') {
        const name = String(req.body?.name || '').trim();
        if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'اسم الموظف مطلوب (من حرفين إلى 120 حرفاً)' });
        const id = `e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const { data, error } = await supabase.from('sm_employees').insert({ id, school_id: sid, name }).select('id,name,created_at').single();
        if (error) throw error;
        await logActivity(ctx, `إضافة موظف إلى سجل التوقيع: ${name}`, 'attendance');
        return res.status(201).json(data);
      }
      const employeeId = String(req.body?.employee_id || '').trim();
      const signature = String(req.body?.signature_data || '');
      if (!employeeId) return res.status(400).json({ error: 'يرجى اختيار الموظف' });
      if (!validSignature(signature)) return res.status(400).json({ error: 'التوقيع غير صالح، يرجى إعادة التوقيع' });
      const { data: employee, error: employeeError } = await supabase.from('sm_employees').select('id,name').eq('school_id', sid).eq('id', employeeId).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) return res.status(404).json({ error: 'الموظف غير موجود في هذه المدرسة' });
      const { data, error } = await supabase.from('sm_employee_attendance').insert({ school_id: sid, employee_id: employeeId, attendance_date: baghdadToday(), signature_data: signature, signed_by_account: ctx.account.id }).select('id,employee_id,attendance_date,signed_at').single();
      if (error?.code === '23505') return res.status(409).json({ error: 'هذا الموظف مسجل حضوره مسبقاً اليوم' });
      if (error) throw error;
      await logActivity(ctx, `تم تسجيل حضور الموظف: ${employee.name}`, 'attendance');
      return res.status(201).json(data);
    }
    if (req.method === 'DELETE') {
      if (!(await requireAdminWrite(ctx, req, res))) return;
      const id = String(req.body?.id || '').trim();
      if (!id) return res.status(400).json({ error: 'الموظف غير محدد' });
      const { data: employee, error: readError } = await supabase.from('sm_employees').select('name').eq('school_id', sid).eq('id', id).maybeSingle();
      if (readError) throw readError;
      if (!employee) return res.status(404).json({ error: 'الموظف غير موجود' });
      const { error } = await supabase.from('sm_employees').delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await logActivity(ctx, `حذف موظف من سجل التوقيع: ${employee.name}`, 'attendance');
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) { sendError(res, err); }
}
