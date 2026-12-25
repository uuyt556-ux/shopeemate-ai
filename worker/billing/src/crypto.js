/* 쇼피메이트 AI v1.4.0 — Web Crypto 유틸
 *  · 비밀번호: PBKDF2-SHA256 (랜덤 16바이트 솔트, 100,000회) → "pbkdf2$sha256$<iter>$<saltB64>$<hashB64>"
 *  · 세션 토큰: 32바이트 랜덤(base64url) → D1 에는 SHA-256 hex 해시만 저장
 *  · 웹훅 서명: Standard Webhooks (HMAC-SHA256, base64) */

const enc = new TextEncoder();

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomBytes(length) {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function randomHex(byteLength) {
  return bytesToHex(randomBytes(byteLength));
}

export function randomToken(byteLength) {
  return bytesToBase64Url(randomBytes(byteLength || 32));
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(text)));
  return bytesToHex(new Uint8Array(digest));
}

export function timingSafeEqualStr(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export const PBKDF2_ITERATIONS = 100000;

async function derivePbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derivePbkdf2(String(password), salt, PBKDF2_ITERATIONS);
  return 'pbkdf2$sha256$' + PBKDF2_ITERATIONS + '$' + bytesToBase64(salt) + '$' + bytesToBase64(hash);
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;
  const iterations = Number(parts[2]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 600000) return false;
  let salt;
  let expected;
  try {
    salt = base64ToBytes(parts[3]);
    expected = base64ToBytes(parts[4]);
  } catch (e) {
    return false;
  }
  const actual = await derivePbkdf2(String(password), salt, iterations);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

export async function hmacSha256Base64(secretBytes, message) {
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return bytesToBase64(new Uint8Array(sig));
}

/* Standard Webhooks 서명 검증.
 *   secret: "whsec_<base64>" 형식(포트원 콘솔에서 발급) — whsec_ 접두어는 디코딩 전에 제거.
 *   signHeader: "webhook-signature" 헤더 값 ("v1,<base64> v1,<base64>" 공백 구분 목록)
 *   서명 대상: `${webhook-id}.${webhook-timestamp}.${rawBody}` */
export async function verifyStandardWebhook({ secret, webhookId, webhookTimestamp, signatureHeader, rawBody, toleranceSeconds }) {
  if (!secret || !webhookId || !webhookTimestamp || !signatureHeader) return { ok: false, reason: 'missing_headers' };
  const ts = Number(webhookTimestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: 'invalid_timestamp' };
  const nowSec = Math.floor(Date.now() / 1000);
  const tol = typeof toleranceSeconds === 'number' ? toleranceSeconds : 300;
  if (Math.abs(nowSec - ts) > tol) return { ok: false, reason: 'timestamp_out_of_tolerance' };

  const secretRaw = String(secret).startsWith('whsec_') ? String(secret).slice(6) : String(secret);
  let secretBytes;
  try {
    secretBytes = base64ToBytes(secretRaw);
  } catch (e) {
    return { ok: false, reason: 'invalid_secret' };
  }
  const signedContent = webhookId + '.' + webhookTimestamp + '.' + rawBody;
  const expected = await hmacSha256Base64(secretBytes, signedContent);
  const candidates = String(signatureHeader)
    .split(' ')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.indexOf(',');
      return idx >= 0 ? entry.slice(idx + 1).trim() : entry;
    });
  for (const candidate of candidates) {
    if (timingSafeEqualStr(candidate, expected)) return { ok: true };
  }
  return { ok: false, reason: 'signature_mismatch' };
}
