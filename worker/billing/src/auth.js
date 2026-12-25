/* 쇼피메이트 AI v1.4.0 — 서버 회원 인증 (회원가입·로그인·로그아웃·내 정보)
 *  · 비밀번호: PBKDF2-SHA256 해시만 D1 에 저장
 *  · 세션: 32바이트 랜덤 토큰을 클라이언트에 Bearer 로 주고, D1 에는 SHA-256 해시만 저장 (30일) */

import { HttpError, jsonResponse, readJson } from './http.js';
import {
  hashPassword,
  verifyPassword,
  randomHex,
  randomToken,
  sha256Hex,
  timingSafeEqualStr
} from './crypto.js';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function normalizeEmail(v) {
  return String(v || '').trim().toLowerCase();
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone || '',
    createdAt: row.created_at
  };
}

export function customerKeyFor(userId) {
  return 'smb_' + userId;
}

export function userIdFromCustomerKey(customerKey) {
  const s = String(customerKey || '');
  return s.startsWith('smb_usr_') ? s.slice(4) : null;
}

function bearerToken(request) {
  const h = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : '';
}

/* Authorization: Bearer <token> → { user, session } 또는 null */
export async function authenticate(env, request) {
  const token = bearerToken(request);
  if (!token || token.length < 20 || token.length > 200) return null;
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    'SELECT s.token_hash AS s_token_hash, s.expires_at AS s_expires_at, u.id, u.email, u.name, u.phone, u.created_at, u.updated_at ' +
    'FROM sessions s JOIN users u ON u.id = s.user_id ' +
    'WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(tokenHash, now).first();
  if (!row) return null;
  return {
    user: { id: row.id, email: row.email, name: row.name, phone: row.phone || '', created_at: row.created_at, updated_at: row.updated_at },
    tokenHash
  };
}

export async function requireAuth(env, request) {
  const auth = await authenticate(env, request);
  if (!auth) throw new HttpError(401, 'unauthorized', '로그인이 필요합니다. 다시 로그인해 주세요.');
  return auth;
}

async function createSession(env, userId) {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).bind(tokenHash, userId, now.toISOString(), expiresAt).run();
  return { token, expiresAt };
}

/* POST /api/auth/signup { name, email, password } */
export async function handleSignup({ request, env, cors }) {
  const body = await readJson(request);
  const name = String(body.name || '').trim();
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  if (name.length < 1 || name.length > 40) throw new HttpError(400, 'invalid_name', '이름을 1~40자로 입력해 주세요.');
  if (email.length > 254 || !EMAIL_RE.test(email)) throw new HttpError(400, 'invalid_email', '올바른 이메일 형식으로 입력해 주세요.');
  if (password.length < 8 || password.length > 128) throw new HttpError(400, 'weak_password', '비밀번호는 8자 이상 입력해 주세요.');

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first('id');
  if (existing) throw new HttpError(409, 'email_taken', '이미 가입된 이메일입니다. 로그인해 주세요.');

  const now = new Date().toISOString();
  const userId = 'usr_' + randomHex(8);
  const passwordHash = await hashPassword(password);
  try {
    await env.DB.prepare(
      'INSERT INTO users (id, email, name, phone, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(userId, email, name, null, passwordHash, now, now).run();
  } catch (e) {
    /* 동시 가입 경합(UNIQUE) → 409 */
    if (/unique/i.test(String(e && e.message))) throw new HttpError(409, 'email_taken', '이미 가입된 이메일입니다. 로그인해 주세요.');
    throw e;
  }
  const session = await createSession(env, userId);
  const user = { id: userId, email, name, phone: '', created_at: now };
  return jsonResponse({ ok: true, user: publicUser(user), token: session.token, expiresAt: session.expiresAt }, 201, cors);
}

/* POST /api/auth/login { email, password } */
export async function handleLogin({ request, env, cors }) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!email || !password) throw new HttpError(400, 'invalid_input', '이메일과 비밀번호를 입력해 주세요.');

  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  /* 계정이 없어도 해시 검증과 비슷한 시간이 걸리도록 더미 해시를 검증한다(타이밍 차이 완화). */
  const stored = row ? row.password_hash : 'pbkdf2$sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
  const ok = await verifyPassword(password, stored);
  if (!row || !ok) throw new HttpError(401, 'invalid_credentials', '이메일 또는 비밀번호가 일치하지 않습니다.');

  const session = await createSession(env, row.id);
  return jsonResponse({ ok: true, user: publicUser(row), token: session.token, expiresAt: session.expiresAt }, 200, cors);
}

/* POST /api/auth/logout */
export async function handleLogout({ request, env, cors }) {
  const auth = await requireAuth(env, request);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(auth.tokenHash).run();
  return jsonResponse({ ok: true }, 200, cors);
}

/* GET /api/auth/me */
export async function handleMe({ request, env, cors }) {
  const auth = await requireAuth(env, request);
  return jsonResponse({ ok: true, user: publicUser(auth.user) }, 200, cors);
}

export { timingSafeEqualStr };
