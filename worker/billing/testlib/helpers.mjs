/* 테스트 공용 도우미 — node:sqlite 기반 D1 어댑터 + PortOne V2 가짜 서버 + Worker 호출 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { hmacSha256Base64, base64ToBytes } from '../src/crypto.js';

export const SCHEMA_SQL = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');

export function createD1() {
  const db = new DatabaseSync(':memory:');
  return {
    _db: db,
    exec(sql) {
      db.exec(sql);
    },
    prepare(sql) {
      const stmt = db.prepare(sql);
      const make = (args) => ({
        bind(...a) {
          return make(a);
        },
        async first(col) {
          const r = stmt.get(...args);
          if (r === undefined) return null;
          return col ? r[col] : { ...r };
        },
        async all() {
          const rows = stmt.all(...args).map((r) => ({ ...r }));
          return { results: rows, success: true, meta: { changes: 0 } };
        },
        async run() {
          const r = stmt.run(...args);
          return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        }
      });
      return make([]);
    },
    async batch(list) {
      const out = [];
      for (const s of list) out.push(await s.run());
      return out;
    }
  };
}

export function schemaStatements(sql) {
  return String(sql)
    .replace(/^\s*--.*$/gm, '')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function applySchema(db) {
  const stmts = schemaStatements(SCHEMA_SQL);
  for (const s of stmts) db.exec(s);
  return stmts.length;
}

export const TEST_WEBHOOK_SECRET_RAW = 'webhook-test-secret-bytes-32!!';
export const TEST_WEBHOOK_SECRET = 'whsec_' + Buffer.from(TEST_WEBHOOK_SECRET_RAW, 'latin1').toString('base64');

export function makeEnv(overrides) {
  const db = createD1();
  applySchema(db);
  return {
    DB: db,
    ALLOWED_ORIGINS: 'https://woncheollab.com,https://www.woncheollab.com,http://localhost:8912',
    APP_BASE_URL: 'https://woncheollab.com/shopeemate-ai/',
    PORTONE_STORE_ID: 'store-test-0001',
    PORTONE_CHANNEL_KEY: 'channel-key-test-0001',
    PORTONE_BILLING_CHANNEL_KEY: '',
    PORTONE_API_SECRET: 'secret-test-api-key',
    PORTONE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    ...(overrides || {})
  };
}

export async function call(worker, env, method, path, opts) {
  const o = opts || {};
  const headers = { Origin: 'https://woncheollab.com', ...(o.headers || {}) };
  if (o.token) headers.Authorization = 'Bearer ' + o.token;
  let body;
  if (o.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
  }
  const req = new Request('https://shopeemate-billing.uuyt556.workers.dev' + path, { method, headers, body });
  const res = await worker.fetch(req, env);
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

/* ───────── PortOne V2 가짜 서버 ─────────
 *  api.portone.io 로 가는 globalThis.fetch 를 가로채 응답한다. */
export class FakePortOne {
  constructor(options) {
    this.apiSecret = (options && options.apiSecret) || 'secret-test-api-key';
    this.payments = new Map();
    this.billingKeys = new Map();
    this.calls = [];
    this.failBillingCharge = false;
    this.failBillingKeyDelete = false;
    this.nextStatus = 'PAID';
  }

  install() {
    this._orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => this.handle(String(url), init || {});
    return this;
  }

  uninstall() {
    if (this._orig) globalThis.fetch = this._orig;
  }

  jsonBody(init) {
    try {
      return init.body ? JSON.parse(init.body) : null;
    } catch (e) {
      return null;
    }
  }

  addPayment(p) {
    this.payments.set(p.id, p);
    return p;
  }

  addBillingKey(key, customerId) {
    this.billingKeys.set(key, { billingKey: key, customerId: customerId || null });
    return key;
  }

  async handle(url, init) {
    const method = (init.method || 'GET').toUpperCase();
    const headers = init.headers || {};
    const path = url.replace('https://api.portone.io', '');
    this.calls.push({ method, path, body: this.jsonBody(init) });

    if (headers.Authorization !== 'PortOne ' + this.apiSecret) {
      return new Response(JSON.stringify({ type: 'UnauthorizedError', message: 'invalid api secret' }), { status: 401 });
    }

    let m;
    if (method === 'GET' && (m = /^\/payments\/([^/]+)$/.exec(path))) {
      const p = this.payments.get(decodeURIComponent(m[1]));
      if (!p) return new Response(JSON.stringify({ type: 'PaymentNotFoundError', message: 'payment not found' }), { status: 404 });
      return new Response(JSON.stringify(p), { status: 200 });
    }
    if (method === 'POST' && (m = /^\/payments\/([^/]+)\/billing-key$/.exec(path))) {
      if (this.failBillingCharge) {
        return new Response(JSON.stringify({ type: 'PaymentFailedError', message: 'card declined' }), { status: 400 });
      }
      const paymentId = decodeURIComponent(m[1]);
      const body = this.jsonBody(init);
      if (!body || !this.billingKeys.has(body.billingKey)) {
        return new Response(JSON.stringify({ type: 'BillingKeyNotFoundError', message: 'billing key not found' }), { status: 404 });
      }
      if (this.payments.has(paymentId)) {
        return new Response(JSON.stringify({ type: 'AlreadyPaidError', message: 'already paid' }), { status: 409 });
      }
      const payment = {
        id: paymentId,
        status: this.nextStatus,
        transactionId: 'tx-' + paymentId,
        storeId: 'store-test-0001',
        currency: body.currency || 'KRW',
        totalAmount: body.amount ? body.amount.total : undefined,
        amount: { total: body.amount ? body.amount.total : 0, currency: body.currency || 'KRW' },
        customer: { id: body.customer && body.customer.id, name: body.customer && body.customer.name, email: body.customer && body.customer.email, phoneNumber: body.customer && body.customer.phoneNumber },
        customData: body.customData,
        orderName: body.orderName,
        channel: { name: 'KG이니시스', pgProvider: 'INICIS' },
        paidAt: new Date().toISOString(),
        receiptUrl: 'https://receipt.portone.io/' + paymentId
      };
      this.payments.set(paymentId, payment);
      return new Response(JSON.stringify({ payment }), { status: 200 });
    }
    if (method === 'GET' && (m = /^\/billing-keys\/([^/]+)$/.exec(path))) {
      const k = decodeURIComponent(m[1]);
      if (!this.billingKeys.has(k)) return new Response(JSON.stringify({ type: 'BillingKeyNotFoundError', message: 'billing key not found' }), { status: 404 });
      return new Response(JSON.stringify({ billingKeyInfo: { billingKey: k, ...this.billingKeys.get(k) } }), { status: 200 });
    }
    if (method === 'DELETE' && (m = /^\/billing-keys\/([^/]+)$/.exec(path))) {
      if (this.failBillingKeyDelete) {
        return new Response(JSON.stringify({ type: 'UnknownError', message: 'delete failed' }), { status: 500 });
      }
      const k = decodeURIComponent(m[1]);
      if (!this.billingKeys.has(k)) return new Response(JSON.stringify({ type: 'BillingKeyAlreadyDeletedError', message: 'already deleted' }), { status: 400 });
      this.billingKeys.delete(k);
      return new Response(JSON.stringify({}), { status: 200 });
    }
    return new Response(JSON.stringify({ type: 'NotFoundError', message: 'unknown path ' + path }), { status: 404 });
  }
}

/* Standard Webhooks 서명 헤더 생성 (테스트용) */
export async function signWebhook(rawBody, eventId, timestampSec, secret) {
  const secretRaw = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const secretBytes = base64ToBytes(secretRaw);
  const sig = await hmacSha256Base64(secretBytes, eventId + '.' + timestampSec + '.' + rawBody);
  return {
    'webhook-id': eventId,
    'webhook-timestamp': String(timestampSec),
    'webhook-signature': 'v1,' + sig
  };
}

export async function signWebhookWithRawKey(rawBody, eventId, timestampSec, rawKey) {
  const secretBytes = new Uint8Array(Buffer.from(rawKey, 'latin1'));
  const sig = await hmacSha256Base64(secretBytes, eventId + '.' + timestampSec + '.' + rawBody);
  return { 'webhook-id': eventId, 'webhook-timestamp': String(timestampSec), 'webhook-signature': 'v1,' + sig };
}
