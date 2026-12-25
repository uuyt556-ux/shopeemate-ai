/* 쇼피메이트 AI v1.4.0 — 요금제·부가 서비스 카탈로그 (서버 확정 금액, 단일 진실 원천)
 * 클라이언트가 보낸 금액은 절대 신뢰하지 않고 이 상수만 사용합니다.
 * 금액 단위: KRW, 부가세(VAT) 별도 — 프론트엔드 요금제 카드 표기와 동일. */

export const WORKER_VERSION = '1.4.0';
export const CURRENCY = 'KRW';
export const PG_PROVIDER_LABEL = 'KG이니시스';
export const PORTONE_LABEL = '포트원(PortOne V2)';

/* 유료 플랜 — 월간 정가 / 연간(15% 할인) 월 환산가.
 * 연간 결제 금액 = 연간 월 환산가 × 12개월 (한 번에 결제). */
export const PAID_PLANS = {
  starter: { id: 'starter', name: 'STARTER', monthly: 29000, yearlyMonthly: 24650 },
  pro: { id: 'pro', name: 'PRO', monthly: 59000, yearlyMonthly: 50150 },
  business: { id: 'business', name: 'BUSINESS', monthly: 196800, yearlyMonthly: 166400 }
};

export const BILLING_CYCLES = ['monthly', 'yearly'];

/* 부가 서비스 단건 결제 팩 — 1회 결제로 월간 이용권 1개월치를 구매 */
export const ADDONS = {
  bulk: {
    key: 'bulk',
    name: '원클릭 AI 대량 소싱',
    packs: { 100: 80000, 200: 140000, 300: 190000, 500: 290000 }
  },
  video: {
    key: 'video',
    name: 'AI 상품 비디오 생성',
    packs: { 10: 95000, 30: 240000, 50: 370000 }
  }
};

export function planPrice(planId, cycle) {
  const p = PAID_PLANS[planId];
  if (!p || !BILLING_CYCLES.includes(cycle)) return null;
  return cycle === 'monthly' ? p.monthly : p.yearlyMonthly * 12;
}

export function addonProduct(productId) {
  const m = /^(bulk|video)_(\d+)$/.exec(String(productId || ''));
  if (!m) return null;
  const addon = ADDONS[m[1]];
  const count = Number(m[2]);
  const price = addon && addon.packs[count];
  if (!price) return null;
  const unit = m[1] === 'bulk' ? '건' : '편';
  return {
    productId: addon.key + '_' + count,
    addonKey: addon.key,
    addonName: addon.name,
    count,
    unit,
    price,
    name: addon.name + ' ' + (m[1] === 'bulk' ? '월간 등록권 ' : '월간 비디오 생성권 ') + count + unit,
    orderName: orderNameForAddon(addon.key, count)
  };
}

/* KG이니시스 orderName 은 UTF-8 40바이트 이하만 허용됩니다. */
export function orderNameForPlan(planId, cycle) {
  const p = PAID_PLANS[planId];
  if (!p) return null;
  return '쇼피메이트 ' + p.name + (cycle === 'yearly' ? ' 연간' : ' 월간');
}

export function orderNameForAddon(addonKey, count) {
  if (addonKey === 'bulk') return '쇼피메이트 대량소싱 ' + count + '건';
  if (addonKey === 'video') return '쇼피메이트 AI비디오 ' + count + '편';
  return '쇼피메이트 부가서비스';
}

export function buildPublicConfig(env) {
  const storeId = String(env.PORTONE_STORE_ID || '').trim();
  const channelKey = String(env.PORTONE_CHANNEL_KEY || '').trim();
  const billingChannelKey = String(env.PORTONE_BILLING_CHANNEL_KEY || '').trim() || channelKey;
  const apiSecret = String(env.PORTONE_API_SECRET || '').trim();
  const webhookSecret = String(env.PORTONE_WEBHOOK_SECRET || '').trim();
  const configured = !!(storeId && channelKey && apiSecret);

  const plans = [{ id: 'free', name: 'FREE', monthly: 0, yearly: 0, yearlyTotal: 0, selectable: false }];
  for (const id of Object.keys(PAID_PLANS)) {
    const p = PAID_PLANS[id];
    plans.push({
      id: p.id,
      name: p.name,
      monthly: p.monthly,
      yearlyMonthly: p.yearlyMonthly,
      yearly: p.yearlyMonthly,
      yearlyTotal: p.yearlyMonthly * 12,
      yearlyDiscountPct: 15,
      selectable: true
    });
  }

  const addons = {};
  for (const key of Object.keys(ADDONS)) {
    const a = ADDONS[key];
    addons[key] = {
      key: a.key,
      name: a.name,
      packs: Object.keys(a.packs).map((count) => {
        const c = Number(count);
        const prod = addonProduct(a.key + '_' + c);
        return { productId: prod.productId, count: c, price: a.packs[c], name: prod.name };
      })
    };
  }

  return {
    ok: true,
    version: WORKER_VERSION,
    mode: configured ? 'configured' : 'unconfigured',
    provider: { portone: PORTONE_LABEL, pg: PG_PROVIDER_LABEL },
    storeId: configured ? storeId : '',
    channelKey: configured ? channelKey : '',
    billingChannelKey: configured ? billingChannelKey : '',
    webhookConfigured: !!webhookSecret,
    currency: CURRENCY,
    vatIncluded: false,
    plans,
    addons,
    cancelPolicy: '해지 예약 시 즉시 다음 결제가 중지되며, 이미 결제한 이용 기간(currentPeriodEnd)까지 사용할 수 있습니다.'
  };
}
