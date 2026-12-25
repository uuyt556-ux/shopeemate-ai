/* 쇼피메이트 AI v1.4.0 — PortOne V2 웹훅 수신
 *  · Standard Webhooks 서명 검증 (webhook-id · webhook-timestamp · webhook-signature)
 *  · webhook_events 테이블로 webhook-id 기준 멱등성 보장
 *  · Transaction.Paid / Transaction.Cancelled / Transaction.Failed / BillingKey.Deleted 반영
 *  · 알 수 없는 type 은 오류 없이 무시하고 200 을 돌려준다 (PortOne 권장) */

import { jsonResponse } from './http.js';
import { sha256Hex, verifyStandardWebhook } from './crypto.js';
import { portoneConfig, getPayment, paymentAmountTotal, paymentPgLabel } from './portone.js';
import { addonProduct, CURRENCY } from './catalog.js';
import { userIdFromCustomerKey } from './auth.js';

const WEBHOOK_TOLERANCE_SECONDS = 300;

async function recordEvent(env, eventId, type, payloadHash) {
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      'INSERT INTO webhook_events (event_id, type, received_at, payload_hash, status, detail) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(eventId, type || 'unknown', now, payloadHash, 'processed', null).run();
    return { inserted: true };
  } catch (e) {
    /* 이미 있는 이벤트 → 멱등 처리. 단, 이전 처리가 실패했으면 다시 처리한다. */
    const existing = await env.DB.prepare('SELECT status FROM webhook_events WHERE event_id = ?').bind(eventId).first();
    if (existing && existing.status === 'failed') {
      await env.DB.prepare('UPDATE webhook_events SET status = ?, detail = NULL WHERE event_id = ?').bind('processed', eventId).run();
      return { inserted: true, retried: true };
    }
    return { inserted: false, existing };
  }
}

async function markEvent(env, eventId, status, detail) {
  await env.DB.prepare('UPDATE webhook_events SET status = ?, detail = ? WHERE event_id = ?')
    .bind(status, detail ? String(detail).slice(0, 500) : null, eventId).run();
}

/* 결제 객체로 payments 행을 만들거나 갱신 (웹훅이 브라우저 검증보다 먼저 도착한 경우 대비) */
async function reconcilePaidPayment(env, paymentId) {
  const existing = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
  if (existing) {
    if (existing.status !== 'paid') {
      await env.DB.prepare('UPDATE payments SET status = ?, paid_at = COALESCE(paid_at, ?) WHERE id = ?')
        .bind('paid', new Date().toISOString(), paymentId).run();
    }
    return { matched: true, action: 'updated_existing' };
  }

  const cfg = portoneConfig(env);
  if (!cfg.apiSecret) return { matched: false, action: 'not_found_no_api_secret' };

  let payment;
  try {
    payment = await getPayment(env, paymentId);
  } catch (e) {
    return { matched: false, action: 'payment_lookup_failed' };
  }
  if (!payment || payment.status !== 'PAID') return { matched: false, action: 'not_paid' };

  let custom = null;
  try {
    custom = payment.customData ? JSON.parse(payment.customData) : null;
  } catch (e) {
    custom = null;
  }
  const customerKey = payment.customer && (payment.customer.id || payment.customer.customerId);
  const derivedUserId = userIdFromCustomerKey(customerKey);
  const uid = (custom && custom.uid) || derivedUserId;
  if (!uid) return { matched: false, action: 'unmatched_customer' };

  const userRow = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(uid).first();
  if (!userRow) return { matched: false, action: 'user_not_found' };

  const now = new Date().toISOString();
  const base = {
    id: paymentId,
    user_id: uid,
    status: 'paid',
    currency: CURRENCY,
    pg: paymentPgLabel(payment),
    portone_tx_id: payment.transactionId || payment.pgTxId || null,
    receipt_url: payment.receiptUrl || null,
    data: payment.customData || null,
    created_at: now,
    paid_at: payment.paidAt || now
  };

  const product = custom && custom.productId ? addonProduct(custom.productId) : null;
  const total = paymentAmountTotal(payment);
  if (product && total === product.price) {
    const row = {
      ...base,
      kind: 'addon',
      product_id: product.productId,
      product_name: product.name,
      cycle: null,
      amount: product.price
    };
    try {
      await env.DB.prepare(
        'INSERT INTO payments (id, user_id, kind, product_id, product_name, cycle, amount, currency, status, pg, portone_tx_id, receipt_url, data, created_at, paid_at, cancelled_at) ' +
        'VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)'
      ).bind(row.id, row.user_id, row.kind, row.product_id, row.product_name, row.amount, row.currency, row.status, row.pg, row.portone_tx_id, row.receipt_url, row.data, row.created_at, row.paid_at).run();
      return { matched: true, action: 'reconciled_addon' };
    } catch (e) {
      return { matched: false, action: 'insert_conflict' };
    }
  }
  /* 구독 결제는 subscriptions.activate / 갱신 배치가 처리하므로 여기서는 대기·무시 */
  return { matched: false, action: 'unmatched_product' };
}

async function findSubscriptionForPayment(env, paymentId) {
  return env.DB.prepare('SELECT * FROM subscriptions WHERE payment_id = ?').bind(paymentId).first();
}

/* POST /api/billing/webhook */
export async function handleWebhook({ request, env, cors }) {
  const cfg = portoneConfig(env);
  if (!cfg.webhookSecret) {
    return jsonResponse({ ok: false, error: 'webhook_not_configured', message: '웹훅 시크릿이 아직 등록되지 않았습니다.' }, 503, cors);
  }
  const rawBody = await request.text();
  if (rawBody.length > 256 * 1024) return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, cors);

  const webhookId = request.headers.get('webhook-id') || '';
  const webhookTimestamp = request.headers.get('webhook-timestamp') || '';
  const signatureHeader = request.headers.get('webhook-signature') || '';
  const verify = await verifyStandardWebhook({
    secret: cfg.webhookSecret,
    webhookId,
    webhookTimestamp,
    signatureHeader,
    rawBody,
    toleranceSeconds: WEBHOOK_TOLERANCE_SECONDS
  });
  if (!verify.ok) {
    return jsonResponse({ ok: false, error: 'invalid_signature', reason: verify.reason }, 401, cors);
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch (e) {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400, cors);
  }
  const type = String((event && event.type) || '');
  const data = (event && event.data) || {};
  const payloadHash = await sha256Hex(rawBody);

  const rec = await recordEvent(env, webhookId, type, payloadHash);
  if (!rec.inserted) {
    return jsonResponse({ ok: true, duplicate: true, eventId: webhookId }, 200, cors);
  }

  try {
    let detail = 'ignored';
    const paymentId = String(data.paymentId || '');

    if (type === 'Transaction.Paid') {
      if (!paymentId) {
        detail = 'missing_payment_id';
      } else {
        const r = await reconcilePaidPayment(env, paymentId);
        detail = r.action;
      }
    } else if (type === 'Transaction.Cancelled' || type === 'Transaction.PartialCancelled') {
      const row = paymentId ? await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first() : null;
      const now = new Date().toISOString();
      if (row) {
        await env.DB.prepare('UPDATE payments SET status = ?, cancelled_at = ? WHERE id = ?')
          .bind(type === 'Transaction.Cancelled' ? 'cancelled' : 'partial_cancelled', now, paymentId).run();
        if (type === 'Transaction.Cancelled' && row.kind === 'subscription') {
          const sub = await findSubscriptionForPayment(env, paymentId);
          if (sub) {
            await env.DB.prepare(
              'UPDATE subscriptions SET status = ?, cancel_at_period_end = 1, next_billing_at = NULL, cancelled_at = COALESCE(cancelled_at, ?), updated_at = ? WHERE id = ?'
            ).bind('cancelled', now, now, sub.id).run();
          }
        }
        detail = 'payment_cancelled';
      } else {
        detail = 'payment_not_found';
      }
    } else if (type === 'Transaction.Failed') {
      if (paymentId) {
        const row = await env.DB.prepare('SELECT * FROM payments WHERE id = ?').bind(paymentId).first();
        if (row && row.status !== 'paid') {
          await env.DB.prepare('UPDATE payments SET status = ? WHERE id = ?').bind('failed', paymentId).run();
          detail = 'payment_failed';
        } else {
          detail = 'no_pending_payment';
        }
      }
    } else if (type === 'BillingKey.Deleted') {
      const billingKey = String(data.billingKey || '');
      const sub = billingKey ? await env.DB.prepare('SELECT * FROM subscriptions WHERE billing_key = ?').bind(billingKey).first() : null;
      if (sub) {
        const now = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE subscriptions SET status = ?, cancel_at_period_end = 1, next_billing_at = NULL, billing_key = NULL, cancelled_at = COALESCE(cancelled_at, ?), updated_at = ? WHERE id = ?'
        ).bind('cancelled', now, now, sub.id).run();
        detail = 'billing_key_deleted';
      } else {
        detail = 'subscription_not_found';
      }
    } else {
      detail = 'ignored_type';
    }

    await markEvent(env, webhookId, 'processed', detail);
    return jsonResponse({ ok: true, eventId: webhookId, type, detail }, 200, cors);
  } catch (e) {
    await markEvent(env, webhookId, 'failed', (e && e.message) || 'processing_error');
    return jsonResponse({ ok: false, error: 'webhook_processing_failed' }, 500, cors);
  }
}
