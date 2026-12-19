import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T } from './_shared.js';

function baghdadToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function isIsoDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value); }

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (ctx.role !== 'principal') {
      return res.status(403).json({ error: 'سجل حضور المدرسين متاح لمدير المدرسة فقط' });
    }
    const table = T.teacherAttendance;

    if (req.method === 'GET') {
      const date = String(req.query?.date || '');
      const month = String(req.query?.month || '');
      let query = supabase.from(table)
        .select('id, teacher_id, attendance_date, signed_at')
        .eq('school_id', ctx.school_id);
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
      if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(signature)) {
        return res.status(400).json({ error: 'التوقيع غير صالح، يرجى إعادة التوقيع' });
      }
      const bytes = Buffer.from(signature.slice(signature.indexOf(',') + 1), 'base64');
      if (bytes.length < 100 || bytes.length > 512000 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
        return res.status(400).json({ error: 'حجم أو صيغة صورة التوقيع غير مقبولة' });
      }
      const { data: teacher, error: teacherError } = await supabase.from(T.teachers)
        .select('id, name').eq('school_id', ctx.school_id).eq('id', teacherId).maybeSingle();
      if (teacherError) throw teacherError;
      if (!teacher) return res.status(404).json({ error: 'المدرس غير موجود في هذه المدرسة' });
      const { data, error } = await supabase.from(table).insert({
        school_id: ctx.school_id,
        teacher_id: teacherId,
        attendance_date: baghdadToday(),
        signature_data: signature,
        signed_by_account: ctx.account.id,
      }).select('id, teacher_id, attendance_date, signed_at').single();
      if (error?.code === '23505') return res.status(409).json({ error: 'هذا المدرس مسجل حضوره مسبقاً اليوم' });
      if (error) throw error;
      await logActivity(ctx, `تم تسجيل حضور المدرس: ${teacher.name}`, 'attendance');
      return res.status(201).json(data);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
