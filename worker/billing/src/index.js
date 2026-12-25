/* 쇼피메이트 AI v1.4.0 — Cloudflare Worker: 포트원(PortOne V2) + KG이니시스 결제 백엔드
 *   라우팅:
 *     GET  /health
 *     GET  /api/billing/config
 *     POST /api/auth/signup | /api/auth/login | /api/auth/logout
 *     GET  /api/auth/me
 *     POST /api/billing/payments/verify
 *     POST /api/billing/subscriptions/activate
 *     POST /api/billing/subscriptions/cancel
 *     GET  /api/billing/history
 *     POST /api/billing/webhook
 *   scheduled(): 매일 03:00 KST — 다음 결제일이 된 정기결제 갱신 청구
 *   · 기존 harudam-aikey-proxy Worker 와는 별개의 Worker 입니다. 이 코드는 그 Worker 를 호출하거나 의존하지 않습니다. */

import { corsHeaders, jsonResponse, preflight, HttpError } from './http.js';
import { WORKER_VERSION, buildPublicConfig, PG_PROVIDER_LABEL } from './catalog.js';
import { portoneConfig, PortOneError } from './portone.js';
import { handleSignup, handleLogin, handleLogout, handleMe } from './auth.js';
import {
  handleVerifyPayment,
  handleActivateSubscription,
  handleCancelSubscription,
  handleHistory,
  renewDueSubscriptions
} from './billing.js';
import { handleWebhook } from './webhook.js';

async function handleHealth({ env, cors }) {
  const cfg = portoneConfig(env);
  let connected = false;
  let tables = 0;
  let schemaReady = false;
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").first();
    tables = Number((row && row.n) || 0);
    connected = true;
    const need = ['users', 'sessions', 'subscriptions', 'payments', 'webhook_events'];
    const found = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    const names = new Set(((found && found.results) || []).map((r) => r.name));
    schemaReady = need.every((t) => names.has(t));
  } catch (e) {
    connected = false;
  }
  const body = {
    ok: connected,
    service: 'shopeemate-billing',
    version: WORKER_VERSION,
    time: new Date().toISOString(),
    db: { connected, tables, schemaReady },
    portoneConfigured: cfg.configured,
    webhookConfigured: !!cfg.webhookSecret,
    provider: { portone: 'PortOne V2', pg: PG_PROVIDER_LABEL }
  };
  return jsonResponse(body, connected ? 200 : 503, cors);
}

const ROUTES = {
  '/api/auth/signup': { POST: handleSignup },
  '/api/auth/login': { POST: handleLogin },
  '/api/auth/logout': { POST: handleLogout },
  '/api/auth/me': { GET: handleMe },
  '/api/billing/config': { GET: ({ env, cors }) => jsonResponse(buildPublicConfig(env), 200, cors) },
  '/api/billing/payments/verify': { POST: handleVerifyPayment },
  '/api/billing/subscriptions/activate': { POST: handleActivateSubscription },
  '/api/billing/subscriptions/cancel': { POST: handleCancelSubscription },
  '/api/billing/history': { GET: handleHistory },
  '/api/billing/webhook': { POST: handleWebhook }
};

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return preflight(request, env);

    const url = new URL(request.url);
    let path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (path === '/' && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'shopeemate-billing',
          version: WORKER_VERSION,
          message: '쇼피메이트 AI 결제 백엔드 (PortOne V2 + KG이니시스)',
          endpoints: ['/health', ...Object.keys(ROUTES)]
        }, 200, cors);
      }
      if (path === '/health' && request.method === 'GET') return await handleHealth({ env, cors });

      const route = ROUTES[path];
      if (!route) return jsonResponse({ ok: false, error: 'not_found', path }, 404, cors);
      const handler = route[request.method];
      if (!handler) return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405, cors);
      return await handler({ request, env, url, cors });
    } catch (e) {
      if (e instanceof HttpError) {
        return jsonResponse({ ok: false, error: e.code, message: e.message }, e.status, cors);
      }
      if (e instanceof PortOneError) {
        const status = e.code === 'portone_not_configured' ? 503 : (e.status === 404 ? 404 : 502);
        return jsonResponse({ ok: false, error: e.code, message: '결제 서비스 처리 중 오류가 발생했습니다. (' + e.code + ')' }, status, cors);
      }
      console.error('shopeemate-billing error:', e && e.message ? e.message : String(e));
      return jsonResponse({ ok: false, error: 'internal_error', message: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, 500, cors);
    }
  },

  async scheduled(event, env, ctx) {
    const now = new Date().toISOString();
    try {
      const result = await renewDueSubscriptions(env, now);
      console.log('shopeemate-billing renewal:', JSON.stringify(result));
    } catch (e) {
      console.error('shopeemate-billing renewal failed:', e && e.message ? e.message : String(e));
    }
  }
};
