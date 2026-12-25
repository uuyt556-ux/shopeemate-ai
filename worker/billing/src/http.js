/* 쇼피메이트 AI v1.4.0 — HTTP 공통 유틸 (JSON 응답, CORS, 요청 본문 파싱) */

export const DEFAULT_ORIGINS =
  'https://woncheollab.com,https://www.woncheollab.com,https://uuyt556-ux.github.io,' +
  'http://127.0.0.1:8912,http://localhost:8912,http://127.0.0.1:8914,http://localhost:8914';

export const MAX_BODY_BYTES = 16 * 1024;

export function allowedOrigins(env) {
  const raw = String((env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGINS);
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/* 요청 Origin 이 허용 목록에 있을 때만 CORS 헤더를 돌려준다. */
export function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) return {};
  const list = allowedOrigins(env);
  if (!list.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin'
  };
}

export function jsonResponse(data, status, cors, extraHeaders) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(cors || {}),
    ...(extraHeaders || {})
  };
  return new Response(JSON.stringify(data), { status: status || 200, headers });
}

export function preflight(request, env) {
  const cors = corsHeaders(request, env);
  return new Response(null, {
    status: 204,
    headers: {
      ...cors,
      'Access-Control-Max-Age': '600'
    }
  });
}

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

/* 요청 본문을 JSON 으로 읽는다. 크기 제한·형식 오류는 HttpError 로 던진다. */
export async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError(413, 'payload_too_large', '요청 본문이 너무 큽니다.');
  }
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('not an object');
    }
    return data;
  } catch (e) {
    throw new HttpError(400, 'invalid_json', 'JSON 본문을 해석할 수 없습니다.');
  }
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || '';
}
