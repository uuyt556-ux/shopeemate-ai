/* 쇼피메이트 AI v1.4.0 — 결제 백엔드 단위·통합 테스트 (node:test + node:sqlite 가짜 D1 + 가짜 PortOne V2)
 * 실행: cd worker/billing && node --test test/ */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { renewDueSubscriptions, addMonthsIso, newPaymentId } from '../src/billing.js';
import { PAID_PLANS, ADDONS, planPrice, addonProduct, orderNameForPlan, orderNameForAddon, BILLING_CYCLES } from '../src/catalog.js';
import { hashPassword, verifyPassword } from '../src/crypto.js';
import {
  makeEnv,
  call,
  FakePortOne,
  signWebhook,
  TEST_WEBHOOK_SECRET,
  TEST_WEBHOOK_SECRET_RAW,
  schemaStatements,
  SCHEMA_SQL
} from '../testlib/helpers.mjs';

function byteLength(s) {
  return Buffer.byteLength(s, 'utf8');
}

async function signup(env, email, name, password) {
  const r = await call(worker, env, 'POST', '/api/auth/signup', { body: { name: name || '테스터', email, password: password || 'password-1234' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { token: r.data.token, user: r.data.user };
}

test('schema.sql — 5개 테이블 + 인덱스가 생성되고 두 번 실행해도 안전(멱등)', async () => {
  const env = makeEnv();
  const tables = env.DB._db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const t of ['users', 'sessions', 'subscriptions', 'payments', 'webhook_events']) assert.ok(tables.includes(t), 'missing table ' + t);
  const stmts = schemaStatements(SCHEMA_SQL);
  assert.ok(stmts.length >= 10);
  /* 다시 적용해도 오류 없음 */
  for (const s of stmts) env.DB.exec(s);
  const idx = env.DB._db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map((r) => r.name);
  assert.ok(idx.includes('idx_users_email'));
  assert.ok(idx.includes('idx_payments_user_created'));
  assert.ok(idx.includes('idx_subscriptions_status_next'));
});

test('비밀번호 해시 — PBKDF2-SHA256 랜덤 솔트, 원문 미포함, 검증 성공/실패', async () => {
  const h1 = await hashPassword('password-1234');
  const h2 = await hashPassword('password-1234');
  assert.notEqual(h1, h2, '솔트가 달라야 함');
  assert.ok(h1.startsWith('pbkdf2$sha256$100000$'));
  assert.ok(!h1.includes('password-1234'));
  assert.equal(await verifyPassword('password-1234', h1), true);
  assert.equal(await verifyPassword('wrong-password', h1), false);
  assert.equal(await verifyPassword('password-1234', 'garbage'), false);
});

test('GET /health — DB 연결·스키마·포트원 설정 여부(시크릿 값 미노출)', async () => {
  const env = makeEnv();
  const r = await call(worker, env, 'GET', '/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.db.connected, true);
  assert.equal(r.data.db.schemaReady, true);
  assert.equal(r.data.portoneConfigured, true);
  assert.equal(r.data.webhookConfigured, true);
  assert.ok(!JSON.stringify(r.data).includes('secret-test-api-key'));
  assert.ok(!JSON.stringify(r.data).includes(TEST_WEBHOOK_SECRET));

  const env2 = makeEnv({ PORTONE_STORE_ID: '', PORTONE_CHANNEL_KEY: '', PORTONE_API_SECRET: '', PORTONE_WEBHOOK_SECRET: '' });
  const r2 = await call(worker, env2, 'GET', '/health');
  assert.equal(r2.status, 200);
  assert.equal(r2.data.portoneConfigured, false);
  assert.equal(r2.data.db.connected, true);
});

test('GET /api/billing/config — 키 미설정이면 mode unconfigured, 설정 시 서버 확정 금액·공개 식별자만 반환', async () => {
  const env = makeEnv();
  const r = await call(worker, env, 'GET', '/api/billing/config');
  assert.equal(r.status, 200);
  assert.equal(r.data.mode, 'configured');
  assert.equal(r.data.storeId, 'store-test-0001');
  assert.equal(r.data.channelKey, 'channel-key-test-0001');
  assert.equal(r.data.billingChannelKey, 'channel-key-test-0001');
  assert.equal(r.data.currency, 'KRW');
  assert.ok(!JSON.stringify(r.data).includes('secret-test-api-key'), 'API 시크릿 노출 금지');
  assert.ok(!JSON.stringify(r.data).includes('whsec_'), '웹훅 시크릿 노출 금지');

  const plans = Object.fromEntries(r.data.plans.map((p) => [p.id, p]));
  assert.equal(plans.free.selectable, false);
  assert.equal(plans.starter.monthly, 29000);
  assert.equal(plans.starter.yearlyTotal, 24650 * 12);
  assert.equal(plans.pro.monthly, 59000);
  assert.equal(plans.pro.yearlyTotal, 50150 * 12);
  assert.equal(plans.business.monthly, 196800);
  assert.equal(plans.business.yearlyTotal, 166400 * 12);
  assert.deepEqual(r.data.addons.bulk.packs.map((x) => [x.productId, x.price]), [
    ['bulk_100', 80000], ['bulk_200', 140000], ['bulk_300', 190000], ['bulk_500', 290000]
  ]);
  assert.deepEqual(r.data.addons.video.packs.map((x) => [x.productId, x.price]), [
    ['video_10', 95000], ['video_30', 240000], ['video_50', 370000]
  ]);

  const env2 = makeEnv({ PORTONE_STORE_ID: '', PORTONE_CHANNEL_KEY: '', PORTONE_API_SECRET: '', PORTONE_WEBHOOK_SECRET: '' });
  const r2 = await call(worker, env2, 'GET', '/api/billing/config');
  assert.equal(r2.data.mode, 'unconfigured');
  assert.equal(r2.data.storeId, '');
  assert.equal(r2.data.channelKey, '');
  assert.equal(r2.data.webhookConfigured, false);
  assert.equal(r2.data.plans.find((p) => p.id === 'starter').monthly, 29000, '미설정이어도 플랜 금액은 정직하게 내려준다');
});

test('CORS — 허용 오리진만 반영, OPTIONS 204, 다른 오리진 미허용', async () => {
  const env = makeEnv();
  const ok = await call(worker, env, 'GET', '/api/billing/config', { headers: { Origin: 'https://woncheollab.com' } });
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://woncheollab.com');
  assert.equal(ok.headers.get('Vary'), 'Origin');
  const bad = await call(worker, env, 'GET', '/api/billing/config', { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null);
  const pre = await worker.fetch(new Request('https://x.workers.dev/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://woncheollab.com', 'Access-Control-Request-Method': 'POST' }
  }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://woncheollab.com');
  assert.ok(pre.headers.get('Access-Control-Allow-Headers').includes('Authorization'));
});

test('회원가입·로그인·내 정보·로그아웃 — 세션 토큰은 해시로만 저장', async () => {
  const env = makeEnv();
  const s1 = await call(worker, env, 'POST', '/api/auth/signup', { body: { name: '홍길동', email: 'Seller@Example.com', password: 'password-1234' } });
  assert.equal(s1.status, 201);
  assert.equal(s1.data.user.email, 'seller@example.com');
  assert.ok(s1.data.token.length >= 40);
  assert.equal(s1.data.user.password_hash, undefined);

  /* D1 에는 토큰 원문이 아니라 SHA-256 해시만 */
  const rows = env.DB._db.prepare('SELECT token_hash FROM sessions').all();
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, s1.data.token);
  assert.equal(rows[0].token_hash.length, 64);
  const pwRow = env.DB._db.prepare('SELECT password_hash FROM users').get();
  assert.ok(pwRow.password_hash.startsWith('pbkdf2$sha256$'));
  assert.ok(!pwRow.password_hash.includes('password-1234'));

  /* 중복 이메일 */
  const dup = await call(worker, env, 'POST', '/api/auth/signup', { body: { name: '다른사람', email: 'seller@example.com', password: 'password-1234' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.error, 'email_taken');

  /* 약한 비밀번호 / 잘못된 이메일 */
  assert.equal((await call(worker, env, 'POST', '/api/auth/signup', { body: { name: 'a', email: 'x@y.com', password: '1234567' } })).status, 400);
  assert.equal((await call(worker, env, 'POST', '/api/auth/signup', { body: { name: 'a', email: 'not-email', password: 'password-1234' } })).status, 400);

  /* 로그인 실패/성공 */
  const bad = await call(worker, env, 'POST', '/api/auth/login', { body: { email: 'seller@example.com', password: 'wrong-pass-1' } });
  assert.equal(bad.status, 401);
  assert.equal(bad.data.error, 'invalid_credentials');
  const noUser = await call(worker, env, 'POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'password-1234' } });
  assert.equal(noUser.status, 401);

  const ok = await call(worker, env, 'POST', '/api/auth/login', { body: { email: 'SELLER@example.com', password: 'password-1234' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.name, '홍길동');
  assert.notEqual(ok.data.token, s1.data.token);

  /* 내 정보 */
  const me = await call(worker, env, 'GET', '/api/auth/me', { token: ok.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'seller@example.com');
  assert.equal((await call(worker, env, 'GET', '/api/auth/me')).status, 401);
  assert.equal((await call(worker, env, 'GET', '/api/auth/me', { token: 'x'.repeat(43) })).status, 401);

  /* 로그아웃 → 그 토큰은 무효화 */
  const out = await call(worker, env, 'POST', '/api/auth/logout', { token: ok.data.token });
  assert.equal(out.status, 200);
  assert.equal((await call(worker, env, 'GET', '/api/auth/me', { token: ok.data.token })).status, 401);
  /* 다른 세션(s1)은 유지 */
  assert.equal((await call(worker, env, 'GET', '/api/auth/me', { token: s1.data.token })).status, 200);
});

test('단건 부가 서비스 결제 검증 — 서버 재조회, 금액·상태·고객 검증, 멱등 처리', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'addon@example.com');
    /* 로그인 필수 */
    const noAuth = await call(worker, env, 'POST', '/api/billing/payments/verify', { body: { paymentId: 'smbp-addon-0001', productId: 'bulk_100' } });
    assert.equal(noAuth.status, 401);

    const paymentId = 'smbp-addon-0001';
    po.addPayment({
      id: paymentId, status: 'PAID', transactionId: 'tx-0001', storeId: 'store-test-0001',
      currency: 'KRW', amount: { total: 80000, currency: 'KRW' },
      customer: { id: 'smb_' + user.id, email: 'addon@example.com' }, paidAt: '2026-12-25T05:00:00.000Z',
      receiptUrl: 'https://receipt.portone.io/' + paymentId, channel: { name: 'KG이니시스', pgProvider: 'INICIS' }
    });

    const r1 = await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId, productId: 'bulk_100', amount: 1 } });
    assert.equal(r1.status, 200, JSON.stringify(r1.data));
    assert.equal(r1.data.payment.status, 'paid');
    assert.equal(r1.data.payment.amount, 80000);
    assert.equal(r1.data.payment.kind, 'addon');
    assert.equal(r1.data.payment.productName, '원클릭 AI 대량 소싱 월간 등록권 100건');
    assert.equal(r1.data.payment.pg, 'KG이니시스');
    assert.ok(po.calls.some((c) => c.method === 'GET' && c.path === '/payments/' + paymentId), 'PortOne 재조회를 거쳐야 함');

    /* 같은 결제를 다시 검증해도 중복 저장 없이 same payment */
    const r2 = await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId, productId: 'bulk_100' } });
    assert.equal(r2.status, 200);
    assert.equal(r2.data.alreadyProcessed, true);
    assert.equal(env.DB._db.prepare('SELECT COUNT(*) AS n FROM payments').get().n, 1);

    /* 다른 사용자가 같은 paymentId 를 주장 → 409 */
    const other = await signup(env, 'other@example.com');
    const stolen = await call(worker, env, 'POST', '/api/billing/payments/verify', { token: other.token, body: { paymentId, productId: 'bulk_100' } });
    assert.equal(stolen.status, 409);

    /* 이미 등록된 paymentId 는 다른 상품을 주장해도 저장된 내역 그대로 멱등 반환(권한·금액 변경 없음) */
    const mismatch = await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId, productId: 'video_10' } });
    assert.equal(mismatch.status, 200);
    assert.equal(mismatch.data.alreadyProcessed, true);
    assert.equal(mismatch.data.payment.productId, 'bulk_100');

    po.addPayment({ id: 'smbp-addon-0002', status: 'PAID', currency: 'KRW', amount: { total: 29000 }, customer: { id: 'smb_' + user.id } });
    const wrongPrice = await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-addon-0002', productId: 'video_10' } });
    assert.equal(wrongPrice.status, 422);
    assert.equal(wrongPrice.data.error, 'verification_failed');

    /* 미결제 상태 / 고객 불일치 */
    po.addPayment({ id: 'smbp-addon-0003', status: 'FAILED', currency: 'KRW', amount: { total: 95000 }, customer: { id: 'smb_' + user.id } });
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-addon-0003', productId: 'video_10' } })).status, 422);

    po.addPayment({ id: 'smbp-addon-0004', status: 'PAID', currency: 'KRW', amount: { total: 95000 }, customer: { id: 'smb_usr_someoneelse' } });
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-addon-0004', productId: 'video_10' } })).status, 422);

    /* 존재하지 않는 결제 / 잘못된 상품 / 잘못된 paymentId */
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-not-found-1', productId: 'bulk_100' } })).status, 404);
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-addon-0001', productId: 'free_100' } })).status, 400);
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: '한글id', productId: 'bulk_100' } })).status, 400);
  } finally {
    po.uninstall();
  }
});

test('키 미설정 모드 — 결제 검증·구독 활성화는 503 portone_not_configured (가짜 성공 금지)', async () => {
  const env = makeEnv({ PORTONE_STORE_ID: '', PORTONE_CHANNEL_KEY: '', PORTONE_API_SECRET: '', PORTONE_WEBHOOK_SECRET: '' });
  const { token } = await signup(env, 'unconf@example.com');
  const v = await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-addon-0001', productId: 'bulk_100' } });
  assert.equal(v.status, 503);
  assert.equal(v.data.error, 'portone_not_configured');
  const a = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-0001', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
  assert.equal(a.status, 503);
  assert.equal(a.data.error, 'portone_not_configured');
  const w = await call(worker, env, 'POST', '/api/billing/webhook', { body: { type: 'Transaction.Paid', data: {} } });
  assert.equal(w.status, 503);
});

test('정기결제 활성화 — 빌링키 등록 + 서버 첫 결제 + 재조회 검증 + 다음 결제일 저장', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'sub@example.com', '구독자');
    po.addBillingKey('billing-key-test-0001', 'smb_' + user.id);

    /* 휴대폰 번호 필수 · 잘못된 플랜 */
    assert.equal((await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-test-0001', planId: 'starter', billingCycle: 'monthly', phone: '1234' } })).status, 400);
    assert.equal((await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-test-0001', planId: 'free', billingCycle: 'monthly', phone: '01012345678' } })).status, 400);
    assert.equal((await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-does-not-exist', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } })).status, 400);

    const before = Date.now();
    const r = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', {
      token, body: { billingKey: 'billing-key-test-0001', planId: 'pro', billingCycle: 'yearly', phone: '010-1234-5678', amount: 100 }
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const sub = r.data.subscription;
    assert.equal(sub.planId, 'pro');
    assert.equal(sub.billingCycle, 'yearly');
    assert.equal(sub.status, 'active');
    assert.equal(sub.amount, 50150 * 12, '클라이언트 금액이 아니라 서버 확정 금액(연간 총액)');
    assert.equal(sub.cancelAtPeriodEnd, false);
    assert.equal(sub.nextBillingAt, sub.currentPeriodEnd);
    const periodMs = new Date(sub.currentPeriodEnd).getTime() - before;
    assert.ok(periodMs > 360 * 24 * 3600 * 1000 && periodMs < 370 * 24 * 3600 * 1000, '연간 → 다음 결제일 약 12개월 뒤');

    /* PortOne 빌링키 결제 호출 본문 검증 */
    const charge = po.calls.find((c) => c.method === 'POST' && c.path.endsWith('/billing-key'));
    assert.ok(charge, '빌링키 결제 호출이 있어야 함');
    assert.equal(charge.body.billingKey, 'billing-key-test-0001');
    assert.equal(charge.body.amount.total, 601800);
    assert.equal(charge.body.currency, 'KRW');
    assert.equal(charge.body.customer.id, 'smb_' + user.id);
    assert.equal(charge.body.customer.phoneNumber, '01012345678');
    assert.equal(charge.body.orderName, '쇼피메이트 PRO 연간');
    assert.ok(byteLength(charge.body.orderName) <= 40);
    assert.match(charge.path, /^\/payments\/[A-Za-z0-9_\-=]{6,40}\/billing-key$/);

    /* 재조회(GET /payments/{id}) 검증을 거쳤는지 */
    const paymentRow = env.DB._db.prepare('SELECT * FROM payments').get();
    assert.equal(paymentRow.kind, 'subscription');
    assert.equal(paymentRow.status, 'paid');
    assert.equal(paymentRow.amount, 601800);
    assert.equal(paymentRow.product_id, 'pro');
    assert.ok(po.calls.some((c) => c.method === 'GET' && c.path === '/payments/' + paymentRow.id));

    /* 사용자 휴대폰 번호 저장 */
    assert.equal(env.DB._db.prepare('SELECT phone FROM users WHERE id = ?').get(user.id).phone, '01012345678');

    /* 중복 구독 → 409 */
    const again = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-test-0001', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
    assert.equal(again.status, 409);
    assert.equal(again.data.error, 'already_subscribed');

    /* 결제 응답이 PAID 가 아니면 502 + 구독 미생성 */
    const env2 = makeEnv();
    const u2 = await signup(env2, 'sub2@example.com');
    po.addBillingKey('billing-key-test-0002', 'smb_' + u2.user.id);
    po.nextStatus = 'FAILED';
    const fail = await call(worker, env2, 'POST', '/api/billing/subscriptions/activate', { token: u2.token, body: { billingKey: 'billing-key-test-0002', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
    assert.equal(fail.status, 502);
    assert.equal(env2.DB._db.prepare('SELECT COUNT(*) AS n FROM subscriptions').get().n, 0);
    po.nextStatus = 'PAID';
  } finally {
    po.uninstall();
  }
});

test('구독 해지 — 해지 예약, 다음 결제 중지, 빌링키 삭제, 이용 기간 만료 후 expired', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'cancel@example.com');
    po.addBillingKey('billing-key-cancel', 'smb_' + user.id);
    const act = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-cancel', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
    assert.equal(act.status, 201);

    const c1 = await call(worker, env, 'POST', '/api/billing/subscriptions/cancel', { token });
    assert.equal(c1.status, 200, JSON.stringify(c1.data));
    assert.equal(c1.data.billingKeyReleased, 'released');
    assert.equal(c1.data.subscription.cancelAtPeriodEnd, true);
    assert.equal(c1.data.subscription.nextBillingAt, null);
    assert.equal(c1.data.subscription.status, 'active');
    assert.equal(po.billingKeys.has('billing-key-cancel'), false, 'PG 빌링키 삭제 호출');
    assert.equal(env.DB._db.prepare('SELECT billing_key FROM subscriptions').get().billing_key, null);

    const c2 = await call(worker, env, 'POST', '/api/billing/subscriptions/cancel', { token });
    assert.equal(c2.status, 200);
    assert.equal(c2.data.alreadyCancelled, true);

    /* 이용 기간이 지나면 history 에서 effectiveStatus expired */
    env.DB._db.prepare('UPDATE subscriptions SET current_period_end = ? WHERE user_id = ?').run('2020-01-01T00:00:00.000Z', user.id);
    const h = await call(worker, env, 'GET', '/api/billing/history', { token });
    assert.equal(h.status, 200);
    assert.equal(h.data.subscription.effectiveStatus, 'expired');

    /* 정기결제 없는 사용자 해지 → 404 */
    const other = await signup(env, 'nosub@example.com');
    assert.equal((await call(worker, env, 'POST', '/api/billing/subscriptions/cancel', { token: other.token })).status, 404);

    /* PG 빌링키 삭제 실패해도 로컬 해지는 진행하고 결과를 알린다 */
    const env3 = makeEnv();
    const u3 = await signup(env3, 'cancel2@example.com');
    po.addBillingKey('billing-key-cancel2', 'smb_' + u3.user.id);
    assert.equal((await call(worker, env3, 'POST', '/api/billing/subscriptions/activate', { token: u3.token, body: { billingKey: 'billing-key-cancel2', planId: 'business', billingCycle: 'monthly', phone: '01012345678' } })).status, 201);
    po.failBillingKeyDelete = true;
    const c3 = await call(worker, env3, 'POST', '/api/billing/subscriptions/cancel', { token: u3.token });
    assert.equal(c3.status, 200);
    assert.equal(c3.data.billingKeyReleased, 'failed');
    assert.equal(c3.data.subscription.cancelAtPeriodEnd, true);
    po.failBillingKeyDelete = false;
  } finally {
    po.uninstall();
  }
});

test('내 구독·결제 내역 — 구독 상태 + 결제 내역 + 부가 서비스 합산 + 합계', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'hist@example.com');
    po.addPayment({ id: 'smbp-hist-0001', status: 'PAID', transactionId: 'tx-h1', currency: 'KRW', amount: { total: 80000 }, customer: { id: 'smb_' + user.id }, paidAt: '2026-12-24T01:00:00.000Z' });
    po.addPayment({ id: 'smbp-hist-0002', status: 'PAID', transactionId: 'tx-h2', currency: 'KRW', amount: { total: 80000 }, customer: { id: 'smb_' + user.id }, paidAt: '2026-12-25T01:00:00.000Z' });
    po.addPayment({ id: 'smbp-hist-0003', status: 'PAID', transactionId: 'tx-h3', currency: 'KRW', amount: { total: 95000 }, customer: { id: 'smb_' + user.id }, paidAt: '2026-12-25T02:00:00.000Z' });
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-hist-0001', productId: 'bulk_100' } })).status, 200);
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-hist-0002', productId: 'bulk_100' } })).status, 200);
    assert.equal((await call(worker, env, 'POST', '/api/billing/payments/verify', { token, body: { paymentId: 'smbp-hist-0003', productId: 'video_10' } })).status, 200);

    const h0 = await call(worker, env, 'GET', '/api/billing/history', { token });
    assert.equal(h0.status, 200);
    assert.equal(h0.data.subscription, null);
    assert.equal(h0.data.payments.length, 3);
    assert.equal(h0.data.summary.totalPaid, 255000);
    const bulk = h0.data.addons.find((a) => a.productId === 'bulk_100');
    assert.equal(bulk.quantity, 2);
    assert.equal(h0.data.addons.find((a) => a.productId === 'video_10').quantity, 1);
    assert.equal((await call(worker, env, 'GET', '/api/billing/history')).status, 401);

    po.addBillingKey('billing-key-hist', 'smb_' + user.id);
    assert.equal((await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-hist', planId: 'business', billingCycle: 'monthly', phone: '01012345678' } })).status, 201);
    const h1 = await call(worker, env, 'GET', '/api/billing/history', { token });
    assert.equal(h1.data.subscription.planName, 'BUSINESS');
    assert.equal(h1.data.payments.length, 4);
    assert.equal(h1.data.summary.totalPaid, 255000 + 196800);
  } finally {
    po.uninstall();
  }
});

test('웹훅 — Standard Webhooks 서명 검증, 멱등성, Transaction.Paid/Cancelled, BillingKey.Deleted, 알 수 없는 타입 무시', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'hook@example.com');
    const now = Math.floor(Date.now() / 1000);

    /* 서명 오류 → 401 */
    const raw = JSON.stringify({ type: 'Transaction.Paid', timestamp: '2026-12-25T05:00:00Z', data: { paymentId: 'x' } });
    const bad = await call(worker, env, 'POST', '/api/billing/webhook', { body: raw, headers: { 'webhook-id': 'msg_bad', 'webhook-timestamp': String(now), 'webhook-signature': 'v1,AAAA' } });
    assert.equal(bad.status, 401);
    assert.equal(bad.data.error, 'invalid_signature');
    /* 서명 헤더 없음 → 401 */
    assert.equal((await call(worker, env, 'POST', '/api/billing/webhook', { body: raw })).status, 401);
    /* 오래된 타임스탬프 → 401 */
    const stale = await signWebhook(raw, 'msg_stale', now - 600, TEST_WEBHOOK_SECRET);
    assert.equal((await call(worker, env, 'POST', '/api/billing/webhook', { body: raw, headers: stale })).status, 401);

    /* 브라우저 검증 전에 도착한 Transaction.Paid (customData 로 상품 식별) → 결제 행 보정 */
    po.addPayment({
      id: 'smbp-hook-0001', status: 'PAID', transactionId: 'tx-hook-1', currency: 'KRW', amount: { total: 95000, currency: 'KRW' },
      customer: { id: 'smb_' + user.id }, customData: JSON.stringify({ productId: 'video_10', uid: user.id }), paidAt: '2026-12-25T05:10:00Z'
    });
    const body1 = JSON.stringify({ type: 'Transaction.Paid', timestamp: '2026-12-25T05:10:00Z', data: { paymentId: 'smbp-hook-0001', transactionId: 'tx-hook-1' } });
    const h1 = await signWebhook(body1, 'msg_paid_1', now, TEST_WEBHOOK_SECRET);
    const w1 = await call(worker, env, 'POST', '/api/billing/webhook', { body: body1, headers: h1 });
    assert.equal(w1.status, 200, JSON.stringify(w1.data));
    assert.equal(w1.data.detail, 'reconciled_addon');
    const row = env.DB._db.prepare('SELECT * FROM payments WHERE id = ?').get('smbp-hook-0001');
    assert.equal(row.status, 'paid');
    assert.equal(row.amount, 95000);
    assert.equal(row.product_id, 'video_10');

    /* 같은 webhook-id 재전송 → 멱등(duplicate), 중복 저장 없음 */
    const w2 = await call(worker, env, 'POST', '/api/billing/webhook', { body: body1, headers: h1 });
    assert.equal(w2.status, 200);
    assert.equal(w2.data.duplicate, true);
    assert.equal(env.DB._db.prepare('SELECT COUNT(*) AS n FROM payments').get().n, 1);
    assert.equal(env.DB._db.prepare('SELECT COUNT(*) AS n FROM webhook_events').get().n, 1);

    /* 구독 결제 취소 웹훅 → payments cancelled + subscriptions cancelled */
    po.addBillingKey('billing-key-hook', 'smb_' + user.id);
    const act = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-hook', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
    assert.equal(act.status, 201);
    const subPayId = act.data.subscription.paymentId;
    const body2 = JSON.stringify({ type: 'Transaction.Cancelled', timestamp: '2026-12-25T06:00:00Z', data: { paymentId: subPayId, cancellationId: 'c-1' } });
    const h2 = await signWebhook(body2, 'msg_cancel_1', now, TEST_WEBHOOK_SECRET);
    const w3 = await call(worker, env, 'POST', '/api/billing/webhook', { body: body2, headers: h2 });
    assert.equal(w3.status, 200);
    assert.equal(w3.data.detail, 'payment_cancelled');
    assert.equal(env.DB._db.prepare('SELECT status FROM payments WHERE id = ?').get(subPayId).status, 'cancelled');
    assert.equal(env.DB._db.prepare('SELECT status FROM subscriptions WHERE user_id = ?').get(user.id).status, 'cancelled');

    /* BillingKey.Deleted 웹훅 → 구독 해지·빌링키 제거 */
    const env2 = makeEnv();
    const u2 = await signup(env2, 'hook2@example.com');
    po.addBillingKey('billing-key-hook2', 'smb_' + u2.user.id);
    assert.equal((await call(worker, env2, 'POST', '/api/billing/subscriptions/activate', { token: u2.token, body: { billingKey: 'billing-key-hook2', planId: 'pro', billingCycle: 'monthly', phone: '01012345678' } })).status, 201);
    const body3 = JSON.stringify({ type: 'BillingKey.Deleted', timestamp: '2026-12-25T07:00:00Z', data: { billingKey: 'billing-key-hook2' } });
    const h3 = await signWebhook(body3, 'msg_bkdel_1', now, TEST_WEBHOOK_SECRET);
    const w4 = await call(worker, env2, 'POST', '/api/billing/webhook', { body: body3, headers: h3 });
    assert.equal(w4.status, 200);
    assert.equal(w4.data.detail, 'billing_key_deleted');
    const sub2 = env2.DB._db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').get(u2.user.id);
    assert.equal(sub2.status, 'cancelled');
    assert.equal(sub2.billing_key, null);
    assert.equal(sub2.next_billing_at, null);

    /* 알 수 없는 type → 오류 없이 200, ignored_type */
    const body4 = JSON.stringify({ type: 'SomeFuture.Event', timestamp: '2026-12-25T08:00:00Z', data: {} });
    const h4 = await signWebhook(body4, 'msg_unknown_1', now, TEST_WEBHOOK_SECRET);
    const w5 = await call(worker, env, 'POST', '/api/billing/webhook', { body: body4, headers: h4 });
    assert.equal(w5.status, 200);
    assert.equal(w5.data.detail, 'ignored_type');
  } finally {
    po.uninstall();
  }
});

test('정기결제 갱신 배치 — 다음 결제일 도래 시 서버 청구·기간 연장, 실패 시 past_due(+24시간), 해지 예약 만료 처리', async () => {
  const env = makeEnv();
  const po = new FakePortOne().install();
  try {
    const { token, user } = await signup(env, 'renew@example.com');
    po.addBillingKey('billing-key-renew', 'smb_' + user.id);
    const act = await call(worker, env, 'POST', '/api/billing/subscriptions/activate', { token, body: { billingKey: 'billing-key-renew', planId: 'starter', billingCycle: 'monthly', phone: '01012345678' } });
    assert.equal(act.status, 201);
    const firstEnd = act.data.subscription.currentPeriodEnd;

    /* 아직 갱신일 전 → 아무것도 청구하지 않음 */
    const r0 = await renewDueSubscriptions(env, new Date().toISOString());
    assert.equal(r0.due, 0);
    assert.equal(r0.charged, 0);

    /* 다음 결제일을 과거로 돌려 갱신 도래 상황 만들기 */
    env.DB._db.prepare('UPDATE subscriptions SET next_billing_at = ?, current_period_end = ? WHERE user_id = ?').run('2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', user.id);
    const now = '2026-12-25T18:00:00.000Z';
    const r1 = await renewDueSubscriptions(env, now);
    assert.equal(r1.due, 1);
    assert.equal(r1.charged, 1);
    assert.equal(r1.failed, 0);
    const sub = env.DB._db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').get(user.id);
    assert.equal(sub.status, 'active');
    assert.equal(sub.current_period_end, addMonthsIso(now, 1), '기준일(now)에서 1개월 연장');
    assert.equal(sub.next_billing_at, addMonthsIso(now, 1));
    assert.notEqual(sub.current_period_end, firstEnd);
    const pays = env.DB._db.prepare("SELECT * FROM payments WHERE kind = 'subscription' ORDER BY created_at").all();
    assert.equal(pays.length, 2);
    assert.equal(pays[1].amount, 29000);
    assert.ok(po.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/billing-key')).length >= 2);

    /* 청구 실패 → past_due, 다음 재시도 +24시간 */
    env.DB._db.prepare('UPDATE subscriptions SET next_billing_at = ? WHERE user_id = ?').run('2026-12-01T00:00:00.000Z', user.id);
    po.failBillingCharge = true;
    const r2 = await renewDueSubscriptions(env, now);
    assert.equal(r2.failed, 1);
    const sub2 = env.DB._db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').get(user.id);
    assert.equal(sub2.status, 'past_due');
    assert.equal(sub2.next_billing_at, '2026-12-26T18:00:00.000Z');
    po.failBillingCharge = false;

    /* past_due 재시도 성공 → active 복귀 */
    const r3 = await renewDueSubscriptions(env, '2026-12-26T18:00:00.000Z');
    assert.equal(r3.charged, 1);
    assert.equal(env.DB._db.prepare('SELECT status FROM subscriptions WHERE user_id = ?').get(user.id).status, 'active');

    /* 해지 예약 후 이용 기간 만료 → expired (청구 없음) */
    env.DB._db.prepare('UPDATE subscriptions SET cancel_at_period_end = 1, next_billing_at = NULL, current_period_end = ? WHERE user_id = ?').run('2026-12-20T00:00:00.000Z', user.id);
    const r4 = await renewDueSubscriptions(env, '2026-12-26T18:00:00.000Z');
    assert.equal(r4.expired, 1);
    assert.equal(r4.charged, 0);
    assert.equal(env.DB._db.prepare('SELECT status FROM subscriptions WHERE user_id = ?').get(user.id).status, 'expired');

    /* 키 미설정이면 배치 건너뜀 */
    const envU = makeEnv({ PORTONE_API_SECRET: '' });
    const rU = await renewDueSubscriptions(envU, now);
    assert.equal(rU.skipped, 'portone_not_configured');
  } finally {
    po.uninstall();
  }
});

test('카탈로그 — KG이니시스 제약(orderName UTF-8 40바이트 이하, paymentId 40자 ASCII 이하)과 가격 일관성', async () => {
  for (const planId of Object.keys(PAID_PLANS)) {
    for (const cycle of BILLING_CYCLES) {
      const name = orderNameForPlan(planId, cycle);
      assert.ok(byteLength(name) <= 40, planId + '/' + cycle + ' orderName ' + byteLength(name) + 'bytes: ' + name);
      const price = planPrice(planId, cycle);
      assert.ok(Number.isInteger(price) && price > 0);
    }
  }
  for (const key of Object.keys(ADDONS)) {
    for (const count of Object.keys(ADDONS[key].packs)) {
      const p = addonProduct(key + '_' + count);
      assert.ok(p);
      assert.ok(byteLength(p.orderName) <= 40, 'addon orderName too long: ' + p.orderName);
      assert.ok(byteLength(p.name) <= 100);
      assert.equal(p.price, ADDONS[key].packs[count]);
    }
  }
  assert.equal(planPrice('starter', 'monthly'), 29000);
  assert.equal(planPrice('starter', 'yearly'), 295800);
  assert.equal(planPrice('pro', 'yearly'), 601800);
  assert.equal(planPrice('business', 'yearly'), 1996800);
  assert.equal(planPrice('free', 'monthly'), null);
  assert.equal(addonProduct('bulk_999'), null);
  assert.equal(addonProduct('bulk_100; DROP TABLE payments'), null);

  for (let i = 0; i < 20; i++) {
    const id = newPaymentId('smbsub');
    assert.match(id, /^[A-Za-z0-9_\-=]{6,40}$/);
  }
});

test('라우팅 — 미지의 경로 404, 메서드 불일치 405, 잘못된 JSON 400', async () => {
  const env = makeEnv();
  assert.equal((await call(worker, env, 'GET', '/nope')).status, 404);
  assert.equal((await call(worker, env, 'GET', '/api/auth/login')).status, 405);
  assert.equal((await call(worker, env, 'POST', '/api/auth/login', { body: '{not json' })).status, 400);
});
