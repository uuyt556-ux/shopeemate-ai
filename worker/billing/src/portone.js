/* 쇼피메이트 AI v1.4.0 — PortOne V2 REST API 클라이언트 (서버 전용)
 *  · 인증: Authorization: PortOne <V2 API Secret>  (api.portone.io)
 *  · 서버에서만 호출하며, 시크릿 값은 어떤 응답에도 포함하지 않는다. */

export const PORTONE_API_BASE = 'https://api.portone.io';

export class PortOneError extends Error {
  constructor(code, message, status, data) {
    super(message || code);
    this.name = 'PortOneError';
    this.code = code || 'portone_error';
    this.status = status || 502;
    this.data = data || null;
  }
}

export function portoneConfig(env) {
  const storeId = String(env.PORTONE_STORE_ID || '').trim();
  const channelKey = String(env.PORTONE_CHANNEL_KEY || '').trim();
  const billingChannelKey = String(env.PORTONE_BILLING_CHANNEL_KEY || '').trim() || channelKey;
  const apiSecret = String(env.PORTONE_API_SECRET || '').trim();
  const webhookSecret = String(env.PORTONE_WEBHOOK_SECRET || '').trim();
  return {
    storeId,
    channelKey,
    billingChannelKey,
    apiSecret,
    webhookSecret,
    configured: !!(storeId && channelKey && apiSecret)
  };
}

/* api.portone.io 호출 공통. 비 2xx 는 PortOneError 로 던진다. */
export async function portoneFetch(env, path, options) {
  const cfg = portoneConfig(env);
  if (!cfg.apiSecret) {
    throw new PortOneError('portone_not_configured', 'PortOne API Secret 이 아직 등록되지 않았습니다.', 503);
  }
  const opts = options || {};
  const method = opts.method || 'GET';
  const headers = { Authorization: 'PortOne ' + cfg.apiSecret };
  let body;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res;
  try {
    res = await fetch(PORTONE_API_BASE + path, { method, headers, body });
  } catch (e) {
    throw new PortOneError('portone_unreachable', 'PortOne 서버에 연결하지 못했습니다.', 502);
  }
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    data = null;
  }
  if (!res.ok) {
    const code = (data && data.type) || 'portone_http_' + res.status;
    const message = (data && data.message) || 'PortOne 요청이 실패했습니다 (HTTP ' + res.status + ')';
    throw new PortOneError(code, message, res.status, data);
  }
  return data || {};
}

/* 결제 단건 조회 — 서버 검증의 기준 데이터 */
export async function getPayment(env, paymentId) {
  return portoneFetch(env, '/payments/' + encodeURIComponent(paymentId));
}

/* 빌링키 조회 — 발급된 빌링키가 실제로 존재하는지 확인 */
export async function getBillingKey(env, billingKey) {
  return portoneFetch(env, '/billing-keys/' + encodeURIComponent(billingKey));
}

/* 빌링키 삭제 — 해지 예약 시 다음 결제와 재청구를 막는다 */
export async function deleteBillingKey(env, billingKey) {
  return portoneFetch(env, '/billing-keys/' + encodeURIComponent(billingKey), { method: 'DELETE' });
}

/* 빌링키 결제(서버 청구) — 첫 결제 및 정기결제 갱신에 사용 */
export async function payWithBillingKey(env, paymentId, input) {
  const data = await portoneFetch(env, '/payments/' + encodeURIComponent(paymentId) + '/billing-key', {
    method: 'POST',
    body: input
  });
  return (data && data.payment) || data;
}

/* 결제 취소(환불) — 관리자 수동 처리용 (현재 자동 호출 없음) */
export async function cancelPayment(env, paymentId, reason) {
  return portoneFetch(env, '/payments/' + encodeURIComponent(paymentId) + '/cancel', {
    method: 'POST',
    body: { reason: reason || '고객 요청' }
  });
}

export function paymentAmountTotal(payment) {
  const n = Number(payment && payment.amount && payment.amount.total);
  return Number.isFinite(n) ? n : NaN;
}

export function paymentPgLabel(payment) {
  const ch = payment && payment.channel;
  if (ch && typeof ch === 'object') {
    if (ch.name) return String(ch.name);
    if (ch.pgProvider) return String(ch.pgProvider);
  }
  if (payment && payment.pgProvider) return String(payment.pgProvider);
  return 'KG이니시스';
}
