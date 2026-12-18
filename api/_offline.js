import crypto from 'node:crypto';

const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

function privateKey() {
  const configured = String(process.env.OFFLINE_PERMIT_PRIVATE_KEY_B64 || '').trim();
  if (!configured) throw new Error('Offline signing key is not configured');
  let key;
  if (configured.includes('-----BEGIN')) {
    key = crypto.createPrivateKey(configured);
  } else {
    const decoded = Buffer.from(configured, 'base64');
    const decodedText = decoded.toString('utf8').trim();
    if (decodedText.includes('-----BEGIN')) {
      key = crypto.createPrivateKey(decodedText);
    } else {
      try {
        key = crypto.createPrivateKey({ key: decoded, format: 'der', type: 'pkcs8' });
      } catch {
        const seed = decoded.length === 64 ? decoded.subarray(0, 32) : decoded;
        if (seed.length !== 32) throw new Error('Offline signing key format is invalid');
        key = crypto.createPrivateKey({ key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' });
      }
    }
  }
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Offline signing key must be Ed25519');
  return key;
}

export function signOfflinePermit(payload) {
  const key = privateKey();
  const publicKey = crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signaturePart = crypto.sign(null, Buffer.from(payloadPart), key).toString('base64url');
  return { token: payloadPart + '.' + signaturePart, public_key: publicKey };
}

export function verifyOfflinePermit(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const key = privateKey();
  const valid = crypto.verify(null, Buffer.from(parts[0]), crypto.createPublicKey(key), Buffer.from(parts[1], 'base64url'));
  if (!valid) return null;
  try {
    return JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
