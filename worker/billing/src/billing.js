/* 쇼피메이트 AI v1.4.0 — 결제·구독 핵심 로직
 *  · 단건 부가 서비스 결제: 클라이언트 paymentId → PortOne V2 결제 단건 조회로 상태·금액·통화·고객 검증
 *  · 정기결제: 빌링키 등록 + 서버 청구(POST /payments/{id}/billing-key) + 재조회 검증 + 다음 결제일 저장
 *  · 해지: 해지 예약 + 다음 결제 중지 + 빌링키 삭제
 *  · 갱신 배치: 매일 크론(scheduled) 에서 다음 결제일이 된 구독을 서버 청구 */

import { HttpError, jsonResponse, readJson } from './http.js';
import { requireAuth, customerKeyFor } from './auth.js';
import {
  PAID_PLANS,
  ADDONS,
  planPrice,
  addonProduct,
  orderNameForPlan,
  orderNameForAddon,
  CURRENCY
} from './catalog.js';
import {
  portoneConfig,
  getPayment,
  getBillingKey,
  deleteBillingKey,
  payWithBillingKey,
  paymentAmountTotal,
  paymentPgLabel
} from './portone.js';
import { randomHex } from './crypto.js';

const PAYMENT_ID_RE = /^[A-Za-z0-9_\-=]{6,40}$/;
const PHONE_RE = /^01[016789]\d{7,8}$/;

export function normalizePhone(v) {
  return String(v || '').replace(/[^0-9]/g, '');
}

export function newPaymentId(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + randomHex(5);
}

export function addMonthsIso(iso, months) {
  const d = new Date(iso);
  const day = d.getUTCDate();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, daysInMonth));
  return first.toISOString();
}

function addHoursIso(iso, hours) {
  return new Date(new Date(iso).getTime() + hours * 3600 * 1000).toISOString();
}

export function publicPayment(row) {
  return {
    id: row.id,
    kind: row.kind,
    productId: row.product_id,
    productName: row.product_name,
    cycle: row.cycle || null,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    pg: row.pg || '',
    portoneTxId: row.portone_tx_id || null,
    receiptUrl: row.receipt_url || null,
    createdAt: row.created_at,
    paidAt: row.paid_at || null,
    cancelledAt: row.cancelled_at || null
  };
}

export function publicSubscription(row, nowIso) {
  if (!row) return null;
  const now = nowIso || new Date().toISOString();
  const plan = PAID_PLANS[row.plan_id];
  let effective = row.status;
  if (row.status === 'active' && row.cancel_at_period_end && row.current_period_end <= now) effective = 'expired';
  return {
    id: row.id,
    planId: row.plan_id,
    planName: plan ? plan.name : row.plan_id,
    billingCycle: row.billing_cycle,
    status: row.status,
    effectiveStatus: effective,
    amount: row.amount,
    currency: row.currency,
    startedAt: row.started_at,
    currentPeriodEnd: row.current_period_end,
    nextBillingAt: row.next_billing_at || null,
    cancelAtPeriodEnd: !!row.cancel_at_period_end,
    cancelledAt: row.cancelled_at || null,
    paymentId: row.payment_id || null,
    updatedAt: row.updated_at
  };
}

async function insertPayment(env, p) {
  await env.DB.prepare(
    'INSERT INTO payments (id, user_id, kind, product_id, product_name, cycle, amount, currency, status, pg, portone_tx_id, receipt_url, data, created_at, paid_at, cancelled_at) ' +
    'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(
    p.id, p.user_id, p.kind, p.product_id, p.product_name, p.cycle || null, p.amount, p.currency || CURRENCY,
    p.status, p.pg || null, p.portone_tx_id || null, p.receipt_url || null, p.data || null,
    p.created_at, p.paid_at || null, p.cancelled_at || null
  ).run();
}

/* PortOne 결제 객체 검증 (단건·구독 공통) */
function checkPaidPayment(payment, { amount, customerKey, storeId }) {
  if (!payment || typeof payment !== 'object') return 'payment_missing';
  if (payment.status !== 'PAID') return 'status_' + String(payment.status || 'unknown').toLowerCase();
  const total = paymentAmountTotal(payment);
  if (!(total === amount)) return 'amount_mismatch';
  if (payment.currency && payment.currency !== CURRENCY) return 'currency_mismatch';
  if (storeId && payment.storeId && payment.storeId !== storeId) return 'store_mismatch';
  const payCustomerKey = payment.customer && (payment.customer.id || payment.customer.customerId);
  if (payCustomerKey && customerKey && payCustomerKey !== customerKey) return 'customer_mismatch';
  return null;
}

/* ───────── POST /api/billing/payments/verify — 단건 부가 서비스 결제 검증 ───────── */
export async function handleVerifyPayment({ request, env, cors }) {
  const { user } = await requireAuth(env, request);
  const body = await readJson(request);
  const paymentId = String(body.paymentId || '').trim();
  const productId = String(body.productId || '').trim();

  if (!PAYMENT_ID_RE.test(paymentId)) throw new HttpError(400, 'invalid_payment_id', '결제 ID 형식이 올바르지 않습니다.');
  const product = addonProduct(productId);
  if (!product) throw new HttpError(400, 'invalid_product', '알 수 없는 부가 서비스 상품입니다.');

  const existing = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
  if (existing) {
    if (existing.user_id !== user.id) throw new HttpError(409, 'payment_conflict', '이미 다른 계정에 반영된 결제입니다.');
    return jsonResponse({ ok: true, alreadyProcessed: true, payment: publicPayment(existing) }, 200, cors);
  }

  const cfg = portoneConfig(env);
  if (!cfg.configured) throw new HttpError(503, 'portone_not_configured', '포트원 + KG이니시스 키가 아직 등록되지 않았습니다.');

  let payment;
  try {
    payment = await getPayment(env, paymentId);
  } catch (e) {
    if (e && e.status === 404) throw new HttpError(404, 'payment_not_found', '포트원에서 결제 내역을 찾을 수 없습니다.');
    throw e;
  }
  const reason = checkPaidPayment(payment, { amount: product.price, customerKey: customerKeyFor(user.id), storeId: cfg.storeId });
  if (reason) {
    throw new HttpError(422, 'verification_failed', '결제 검증에 실패했습니다 (' + reason + ').');
  }

  const now = new Date().toISOString();
  const row = {
    id: paymentId,
    user_id: user.id,
    kind: 'addon',
    product_id: product.productId,
    product_name: product.name,
    cycle: null,
    amount: product.price,
    currency: CURRENCY,
    status: 'paid',
    pg: paymentPgLabel(payment),
    portone_tx_id: payment.transactionId || payment.pgTxId || null,
    receipt_url: payment.receiptUrl || null,
    data: JSON.stringify({ addonKey: product.addonKey, count: product.count }),
    created_at: now,
    paid_at: payment.paidAt || now
  };
  try {
    await insertPayment(env, row);
  } catch (e) {
    /* 동시 검증 요청(UNIQUE 충돌) → 먼저 저장된 행을 돌려준다 */
    const again = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
    if (again) {
      if (again.user_id !== user.id) throw new HttpError(409, 'payment_conflict', '이미 다른 계정에 반영된 결제입니다.');
      return jsonResponse({ ok: true, alreadyProcessed: true, payment: publicPayment(again) }, 200, cors);
    }
    throw e;
  }
  return jsonResponse({ ok: true, payment: publicPayment(row) }, 200, cors);
}

/* ───────── POST /api/billing/subscriptions/activate — 빌링키 등록 + 첫 결제 + 다음 결제일 저장 ───────── */
export async function handleActivateSubscription({ request, env, cors }) {
  const { user } = await requireAuth(env, request);
  const body = await readJson(request);
  const planId = String(body.planId || '').trim();
  const billingCycle = String(body.billingCycle || '').trim();
  const billingKey = String(body.billingKey || '').trim();
  const phone = normalizePhone(body.phone);

  const amount = planPrice(planId, billingCycle);
  if (amount === null) throw new HttpError(400, 'invalid_plan', '요금제 또는 결제 주기가 올바르지 않습니다.');
  if (billingKey.length < 8 || billingKey.length > 200) throw new HttpError(400, 'invalid_billing_key', '빌링키가 올바르지 않습니다.');
  if (!PHONE_RE.test(phone)) throw new HttpError(400, 'invalid_phone', 'KG이니시스 정기결제에는 휴대폰 번호(010으로 시작하는 10~11자리)가 필요합니다.');

  const cfg = portoneConfig(env);
  if (!cfg.configured) throw new HttpError(503, 'portone_not_configured', '포트원 + KG이니시스 키가 아직 등록되지 않았습니다.');

  const current = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(user.id).first();
  if (current && current.status === 'active') {
    throw new HttpError(409, 'already_subscribed', '이미 정기결제를 이용 중입니다. 요금제를 바꾸려면 해지 후 다시 가입해 주세요.');
  }

  /* 빌링키가 실제로 발급된 것인지 PortOne 에서 확인 */
  try {
    await getBillingKey(env, billingKey);
  } catch (e) {
    if (e && e.status === 404) throw new HttpError(400, 'invalid_billing_key', '발급된 빌링키를 찾을 수 없습니다.');
    throw e;
  }

  const now = new Date().toISOString();
  const customerKey = customerKeyFor(user.id);
  const paymentId = newPaymentId('smbsub');
  const orderName = orderNameForPlan(planId, billingCycle);
  const months = billingCycle === 'yearly' ? 12 : 1;

  const chargeInput = {
    billingKey,
    orderName,
    customer: { id: customerKey, name: user.name, email: user.email, phoneNumber: phone },
    amount: { total: amount },
    currency: CURRENCY,
    customData: JSON.stringify({ t: 'sub', uid: user.id, planId, cycle: billingCycle })
  };

  const payRes = await payWithBillingKey(env, paymentId, chargeInput);
  /* 결제 응답만 믿지 않고 단건 조회로 상태·금액을 다시 확인한다 */
  let verified;
  try {
    verified = await getPayment(env, paymentId);
  } catch (e) {
    verified = payRes;
  }
  const reason = checkPaidPayment(verified, { amount, customerKey, storeId: cfg.storeId });
  if (reason) {
    throw new HttpError(502, 'payment_not_completed', '첫 결제 검증에 실패했습니다 (' + reason + '). 잠시 후 다시 시도해 주세요.');
  }

  const periodEnd = addMonthsIso(now, months);
  await insertPayment(env, {
    id: paymentId,
    user_id: user.id,
    kind: 'subscription',
    product_id: planId,
    product_name: PAID_PLANS[planId].name + (billingCycle === 'yearly' ? ' 연간' : ' 월간'),
    cycle: billingCycle,
    amount,
    currency: CURRENCY,
    status: 'paid',
    pg: paymentPgLabel(verified),
    portone_tx_id: verified.transactionId || verified.pgTxId || null,
    receipt_url: verified.receiptUrl || null,
    data: JSON.stringify({ months }),
    created_at: now,
    paid_at: verified.paidAt || now
  });

  const subId = current ? current.id : 'sub_' + randomHex(8);
  if (current) {
    await env.DB.prepare(
      'UPDATE subscriptions SET plan_id = ?, billing_cycle = ?, status = ?, amount = ?, currency = ?, billing_key = ?, customer_key = ?, payment_id = ?, ' +
      'started_at = ?, current_period_end = ?, next_billing_at = ?, cancel_at_period_end = 0, cancelled_at = NULL, updated_at = ? WHERE user_id = ?'
    ).bind(planId, billingCycle, 'active', amount, CURRENCY, billingKey, customerKey, paymentId, now, periodEnd, periodEnd, now, user.id).run();
  } else {
    await env.DB.prepare(
      'INSERT INTO subscriptions (id, user_id, plan_id, billing_cycle, status, amount, currency, billing_key, customer_key, payment_id, started_at, current_period_end, next_billing_at, cancel_at_period_end, cancelled_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)'
    ).bind(subId, user.id, planId, billingCycle, 'active', amount, CURRENCY, billingKey, customerKey, paymentId, now, periodEnd, periodEnd, now).run();
  }

  if (user.phone !== phone) {
    await env.DB.prepare('UPDATE users SET phone = ?, updated_at = ? WHERE id = ?').bind(phone, now, user.id).run();
  }

  const saved = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(user.id).first();
  return jsonResponse({ ok: true, subscription: publicSubscription(saved, now) }, 201, cors);
}

/* ───────── POST /api/billing/subscriptions/cancel — 해지 예약 / 다음 결제 중지 ───────── */
export async function handleCancelSubscription({ request, env, cors }) {
  const { user } = await requireAuth(env, request);
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(user.id).first();
  if (!sub) throw new HttpError(404, 'no_subscription', '해지할 정기결제가 없습니다.');
  if (sub.status !== 'active') throw new HttpError(409, 'not_active', '현재 이용 중인 정기결제가 아닙니다 (' + sub.status + ').');
  const now = new Date().toISOString();
  if (sub.cancel_at_period_end) {
    return jsonResponse({ ok: true, alreadyCancelled: true, subscription: publicSubscription(sub, now) }, 200, cors);
  }

  const cfg = portoneConfig(env);
  let billingKeyReleased = null; /* null: 키 없음/미설정, 'released', 'failed' */
  let keepKey = true;
  if (sub.billing_key && cfg.configured) {
    try {
      await deleteBillingKey(env, sub.billing_key);
      billingKeyReleased = 'released';
      keepKey = false;
    } catch (e) {
      billingKeyReleased = 'failed';
    }
  }

  await env.DB.prepare(
    'UPDATE subscriptions SET cancel_at_period_end = 1, cancelled_at = ?, next_billing_at = NULL, billing_key = ?, updated_at = ? WHERE user_id = ?'
  ).bind(now, keepKey ? sub.billing_key : null, now, user.id).run();

  const saved = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(user.id).first();
  return jsonResponse({
    ok: true,
    billingKeyReleased,
    message: '정기결제 해지가 예약되었습니다. 다음 결제는 중지되고 ' + sub.current_period_end.slice(0, 10) + '까지 이용할 수 있습니다.',
    subscription: publicSubscription(saved, now)
  }, 200, cors);
}

/* ───────── GET /api/billing/history — 내 구독 상태 + 결제 내역 ───────── */
export async function handleHistory({ request, env, cors }) {
  const { user } = await requireAuth(env, request);
  const now = new Date().toISOString();
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ?').bind(user.id).first();
  const list = await env.DB.prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').bind(user.id).all();
  const payments = ((list && list.results) || []).map(publicPayment);
  const totalPaid = payments.filter((p) => p.status === 'paid').reduce((n, p) => n + Number(p.amount || 0), 0);

  /* 보유 부가 서비스(결제 완료 건을 상품별로 합산) */
  const addonMap = new Map();
  for (const p of payments) {
    if (p.kind !== 'addon' || p.status !== 'paid') continue;
    const cur = addonMap.get(p.productId) || { productId: p.productId, productName: p.productName, quantity: 0, lastPaidAt: null };
    cur.quantity += 1;
    if (!cur.lastPaidAt || p.paidAt > cur.lastPaidAt) cur.lastPaidAt = p.paidAt;
    addonMap.set(p.productId, cur);
  }

  return jsonResponse({
    ok: true,
    subscription: publicSubscription(sub, now),
    payments,
    addons: Array.from(addonMap.values()),
    summary: { totalPaid, paymentCount: payments.length }
  }, 200, cors);
}

/* ───────── 정기결제 갱신 배치 (scheduled: 매일 03:00 KST) ───────── */
export async function renewDueSubscriptions(env, nowIso) {
  const now = nowIso || new Date().toISOString();
  const cfg = portoneConfig(env);
  if (!cfg.configured) return { ok: true, skipped: 'portone_not_configured', due: 0, charged: 0, failed: 0, expired: 0 };

  /* 1) 해지 예약 후 이용 기간이 끝난 구독 → expired */
  const exp = await env.DB.prepare(
    'UPDATE subscriptions SET status = ?, updated_at = ? WHERE status = ? AND cancel_at_period_end = 1 AND current_period_end <= ?'
  ).bind('expired', now, 'active', now).run();
  const expired = (exp && exp.meta && exp.meta.changes) || 0;

  /* 2) 다음 결제일이 된 구독(정상 + 지난 실패 재시도) */
  const dueRes = await env.DB.prepare(
    'SELECT s.*, u.name AS u_name, u.email AS u_email, u.phone AS u_phone FROM subscriptions s JOIN users u ON u.id = s.user_id ' +
    "WHERE s.status IN ('active', 'past_due') AND s.cancel_at_period_end = 0 AND s.billing_key IS NOT NULL AND s.next_billing_at IS NOT NULL AND s.next_billing_at <= ? " +
    'ORDER BY s.next_billing_at ASC LIMIT 20'
  ).bind(now).all();
  const due = (dueRes && dueRes.results) || [];
  let charged = 0;
  let failed = 0;

  for (const sub of due) {
    const amount = planPrice(sub.plan_id, sub.billing_cycle);
    const months = sub.billing_cycle === 'yearly' ? 12 : 1;
    if (amount === null) {
      await env.DB.prepare('UPDATE subscriptions SET status = ?, next_billing_at = NULL, updated_at = ? WHERE id = ?')
        .bind('cancelled', now, sub.id).run();
      failed++;
      continue;
    }
    const paymentId = newPaymentId('smbsub');
    let verified = null;
    try {
      const payRes = await payWithBillingKey(env, paymentId, {
        billingKey: sub.billing_key,
        orderName: orderNameForPlan(sub.plan_id, sub.billing_cycle),
        customer: { id: sub.customer_key, name: sub.u_name, email: sub.u_email, ...(sub.u_phone ? { phoneNumber: sub.u_phone } : {}) },
        amount: { total: amount },
        currency: CURRENCY,
        customData: JSON.stringify({ t: 'renewal', uid: sub.user_id, planId: sub.plan_id, cycle: sub.billing_cycle })
      });
      try {
        verified = await getPayment(env, paymentId);
      } catch (e) {
        verified = payRes;
      }
      const reason = checkPaidPayment(verified, { amount, customerKey: sub.customer_key, storeId: cfg.storeId });
      if (reason) throw new Error('verification_failed:' + reason);

      const base = sub.current_period_end > now ? sub.current_period_end : now;
      const newEnd = addMonthsIso(base, months);
      await insertPayment(env, {
        id: paymentId,
        user_id: sub.user_id,
        kind: 'subscription',
        product_id: sub.plan_id,
        product_name: PAID_PLANS[sub.plan_id].name + (sub.billing_cycle === 'yearly' ? ' 연간' : ' 월간'),
        cycle: sub.billing_cycle,
        amount,
        currency: CURRENCY,
        status: 'paid',
        pg: paymentPgLabel(verified),
        portone_tx_id: verified.transactionId || verified.pgTxId || null,
        receipt_url: verified.receiptUrl || null,
        data: JSON.stringify({ months, renewal: true }),
        created_at: now,
        paid_at: verified.paidAt || now
      });
      await env.DB.prepare(
        'UPDATE subscriptions SET status = ?, payment_id = ?, current_period_end = ?, next_billing_at = ?, updated_at = ? WHERE id = ?'
      ).bind('active', paymentId, newEnd, newEnd, now, sub.id).run();
      charged++;
    } catch (e) {
      await env.DB.prepare(
        'UPDATE subscriptions SET status = ?, next_billing_at = ?, updated_at = ? WHERE id = ?'
      ).bind('past_due', addHoursIso(now, 24), now, sub.id).run();
      failed++;
    }
  }
  return { ok: true, due: due.length, charged, failed, expired };
}

export { ADDONS, orderNameForAddon };
