// Authenticated endpoint for the native Windows updater. The storage bucket stays private.
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const match = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  if (!supabaseUrl || !anonKey || !serviceKey) return res.status(503).json({ error: 'Desktop updates are not configured on the server.' });
  if (!match) return res.status(401).json({ error: 'Sign in is required.' });
  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${match[1]}` } });
    if (!userResponse.ok) return res.status(401).json({ error: 'Session expired. Sign in again.' });
    const user = await userResponse.json();
    if (!user || !user.id) return res.status(401).json({ error: 'Invalid session.' });
    const adminHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const manifestResponse = await fetch(`${supabaseUrl}/storage/v1/object/desktop-updates/latest.json`, { headers: adminHeaders, cache: 'no-store' });
    if (!manifestResponse.ok) return res.status(404).json({ error: 'No desktop update has been published yet.' });
    const manifest = await manifestResponse.json();
    if (!manifest || typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$/.test(manifest.version) || typeof manifest.file !== 'string' || !/^releases\/[A-Za-z0-9.-]+\/SchoolManagementNative-win-x64\.zip$/.test(manifest.file) || !/^[a-f0-9]{64}$/.test(manifest.sha256 || '') || !Number.isSafeInteger(manifest.size) || manifest.size < 1) return res.status(502).json({ error: 'The update manifest is invalid.' });
    const encodedPath = manifest.file.split('/').map(encodeURIComponent).join('/');
    const signedResponse = await fetch(`${supabaseUrl}/storage/v1/object/sign/desktop-updates/${encodedPath}`, { method: 'POST', headers: { ...adminHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }) });
    if (!signedResponse.ok) return res.status(502).json({ error: 'Could not create a secure download link.' });
    const signed = await signedResponse.json();
    const signedPath = signed.signedURL || signed.signedUrl;
    if (typeof signedPath !== 'string' || !signedPath) return res.status(502).json({ error: 'Storage returned an invalid download link.' });
    const downloadUrl = /^https?:\/\//i.test(signedPath) ? signedPath : `${supabaseUrl}/storage/v1${signedPath.startsWith('/') ? signedPath : `/${signedPath}`}`;
    res.setHeader('Cache-Control', 'no-store, private');
    return res.status(200).json({ version: manifest.version, sha256: manifest.sha256, size: manifest.size, platform: 'windows-x64', download_url: downloadUrl });
  } catch (error) {
    console.error('desktop-update endpoint failed:', error && error.message ? error.message : 'unknown error');
    return res.status(500).json({ error: 'Could not check for desktop updates.' });
  }
}
