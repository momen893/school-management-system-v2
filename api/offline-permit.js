import supabase from './db-client.js';
import { cors, requireUser, sendError, requireAdminWrite, T, sha256 } from './_shared.js';
import { signOfflinePermit } from './_offline.js';

export default async function handler(req, res) {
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
