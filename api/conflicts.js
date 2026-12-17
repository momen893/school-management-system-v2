import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, deny, T } from './_shared.js';
import { describePairs, detectConflicts } from './_conflicts.js';

// Full scan of every timetable of the caller's school for teacher double-bookings.
export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (!ctx.can('manage_schedule') && !ctx.can('view_all')) return deny(res);
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const sid = ctx.school_id;

    const [entries, classes, teachers] = await Promise.all([
      supabase.from(T.entries).select('*').eq('school_id', sid).range(0, 4999),
      supabase.from(T.classes).select('*').eq('school_id', sid),
      supabase.from(T.teachers).select('id,name,subject').eq('school_id', sid),
    ]);
    for (const r of [entries, classes, teachers]) if (r.error) throw r.error;

    const conflicts = describePairs(detectConflicts(entries.data), classes.data, teachers.data).sort(
      (a, b) => a.teacher_name.localeCompare(b.teacher_name, 'ar') || a.day_order - b.day_order || a.period - b.period,
    );
    if (req.method === 'POST') {
      await logActivity(ctx, `فحص شامل لتعارضات المدرسين: ${conflicts.length ? `${conflicts.length} تعارض` : 'لا توجد تعارضات'}`, 'conflict');
    }
    return res.status(200).json({ scanned_at: new Date().toISOString(), total_entries: entries.data.length, conflicts });
  } catch (err) {
    sendError(res, err);
  }
}
