/* 쇼피메이트 AI v1.4.1 — 결제·구독 (포트원 PortOne V2 + KG이니시스)
 *  · 서버 회원 세션(Cloudflare Worker + D1)과 PortOne V2 브라우저 SDK(requestPayment / requestIssueBillingKey) 지연 로드
 *  · 키 미설정(mode: 'unconfigured')이면 결제 성공을 흉내내지 않고 "PG 심사·키 등록 대기 중" 안내 모달을 표시
 *  · 금액·플랜은 config(서버 확정 금액)에서만 읽고, 결제 후 서버(/verify, /activate)가 PortOne V2 API 로 재검증
 *  · 「내 구독·결제」 모달: 현재 플랜·상태·다음 결제일·결제 내역·정기결제 해지 예약
 *  · 데모 체험 로그인(브라우저 localStorage)과 분리 — 유료 결제·구독은 서버 회원 로그인 후에만 진행 */
(function () {
  'use strict';

  var S = window.SM || {};
  var API = (S.BILLING_API && S.BILLING_API.baseUrl) || 'https://shopeemate-billing.uuyt556.workers.dev';
  var SDK_URL = (S.BILLING_API && S.BILLING_API.sdkUrl) || 'https://cdn.portone.io/v2/browser-sdk.js';
  var SESSION_KEY = 'shopeemate.session.v1';
  var PENDING_KEY = 'shopeemate.pending.v1';
  var INQUIRY_EMAIL = 'uuyt556@gmail.com';

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  var state = {
    config: null,
    configError: null,
    session: loadSession(),
    checkout: null,
    busy: false,
    sdkPromise: null,
    inited: false
  };

  /* ───────── 공통 유틸 ───────── */
  function toast(msg, ms) {
    if (S.app && S.app.toast) { S.app.toast(msg, ms); return; }
    var t = $('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-show'); }, ms || 2800);
  }
  function openModal(id) { if (S.app && S.app.openModal) { S.app.openModal(id); return; } var m = $(id); if (m) { m.hidden = false; m.classList.add('is-open'); document.body.classList.add('modal-open'); } }
  function closeModal(id) { if (S.app && S.app.closeModal) { S.app.closeModal(id); return; } var m = $(id); if (m) { m.hidden = true; m.classList.remove('is-open'); } }

  function makeErr(code, message, status) {
    var e = new Error(message || code || 'error');
    e.code = code || 'error'; e.status = status || 0;
    return e;
  }
  function rand(n) {
    var out = '';
    var bytes = new Uint8Array(Math.ceil(n / 2));
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out.slice(0, n);
  }
  function won(n) { return '₩' + Number(n || 0).toLocaleString('en-US'); }
  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      var parts = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return o.year + '.' + o.month + '.' + o.day;
    } catch (e) { return String(iso).slice(0, 10); }
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    } catch (e) { return String(iso).slice(0, 16).replace('T', ' '); }
  }
  function addMonthsDate(months) {
    var d = new Date();
    var day = d.getDate();
    var t = new Date(d.getFullYear(), d.getMonth() + months, 1);
    var last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(day, last));
    return t;
  }
  function formatLocalDate(d) {
    return d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2);
  }

  /* ───────── 세션 (서버 회원) 저장 ───────── */
  function loadSession() {
    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && typeof s.token === 'string' && s.token.length >= 20 && s.user && s.user.email) return s;
    } catch (e) { /* ignore */ }
    return null;
  }
  function saveSession(s) {
    state.session = s || null;
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignore */ }
  }
  function getSession() { return state.session; }
  function isServerLoggedIn() { return !!(state.session && state.session.token && state.session.user); }
  function clearSessionLocal() { saveSession(null); }

  /* ───────── API 호출 ───────── */
  async function api(path, opts) {
    var o = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.session && state.session.token) headers.Authorization = 'Bearer ' + state.session.token;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, o.timeoutMs || 15000) : null;
    var res;
    try {
      res = await fetch(API + path, {
        method: o.method || 'GET',
        headers: headers,
        body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
        signal: ctrl ? ctrl.signal : undefined,
        cache: 'no-store'
      });
    } catch (e) {
      if (timer) clearTimeout(timer);
      throw makeErr('network_error', '결제 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (timer) clearTimeout(timer);
    var text = '';
    try { text = await res.text(); } catch (e) { text = ''; }
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      var msg = (data && data.message) || ('요청에 실패했습니다 (' + res.status + ')');
      var err = makeErr((data && data.error) || ('http_' + res.status), msg, res.status);
      err.data = data;
      throw err;
    }
    return data || {};
  }

  /* ───────── 서버 회원 인증 (auth.js 가 호출) ───────── */
  async function serverSignup(name, email, password) {
    var out = await api('/api/auth/signup', { method: 'POST', body: { name: name, email: email, password: password } });
    saveSession({ token: out.token, expiresAt: out.expiresAt, user: out.user });
    return out;
  }
  async function serverLogin(email, password) {
    var out = await api('/api/auth/login', { method: 'POST', body: { email: email, password: password } });
    saveSession({ token: out.token, expiresAt: out.expiresAt, user: out.user });
    return out;
  }
  async function serverLogout() {
    if (isServerLoggedIn()) {
      try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch (e) { /* 서버 무효화 실패와 무관하게 로컬 세션은 지운다 */ }
    }
    saveSession(null);
  }
  async function validateSession() {
    if (!isServerLoggedIn()) return null;
    try {
      var out = await api('/api/auth/me');
      if (out && out.user) {
        state.session.user = out.user;
        saveSession(state.session);
        return out.user;
      }
      return null;
    } catch (e) {
      if (e.status === 401) { saveSession(null); return null; }
      /* 네트워크 오류면 기존 세션을 유지해 둔다 */
      return state.session ? state.session.user : null;
    }
  }

  /* ───────── 설정(config) — 서버 확정 금액 ───────── */
  async function fetchConfig(force) {
    if (state.config && !force) return state.config;
    try {
      var cfg = await api('/api/billing/config', { timeoutMs: 9000 });
      state.config = cfg;
      state.configError = null;
      renderStatus();
      return cfg;
    } catch (e) {
      state.configError = e;
      renderStatus();
      throw e;
    }
  }
  function getConfig() { return state.config; }

  function renderStatus() {
    var els = [$('pgStatusBadge'), $('pgStatusBadgeModal')];
    if (!els.some(function (el) { return !!el; })) return;
    var cls, txt;
    if (state.configError && !state.config) {
      cls = 'is-error';
      txt = '⚠ 결제 서버에 연결할 수 없습니다 — 잠시 후 다시 시도해 주세요';
    } else if (!state.config) {
      cls = 'is-checking';
      txt = '⏳ 결제 서버 상태 확인 중…';
    } else if (state.config.mode === 'configured') {
      cls = 'is-live';
      txt = '✅ 결제 연동됨 — ' + (state.config.provider ? state.config.provider.portone + ' · ' + state.config.provider.pg : '포트원 + KG이니시스');
    } else {
      cls = 'is-pending';
      txt = '🕓 PG 심사·키 등록 대기 중 — 포트원 + KG이니시스 (아직 실제 결제가 진행되지 않습니다)';
    }
    els.forEach(function (el) {
      if (!el) return;
      el.textContent = txt;
      el.className = 'pg-status ' + cls;
      el.setAttribute('data-mode', state.config ? state.config.mode : 'unknown');
    });
  }

  /* ───────── 요금제·부가 서비스 컨텍스트 ───────── */
  function billingCycle() {
    var st = S.app && S.app.getState ? S.app.getState() : null;
    return st && st.billing === 'monthly' ? 'monthly' : 'yearly';
  }
  function findPlan(planId) {
    var cfg = state.config;
    if (cfg && cfg.plans) {
      var p = cfg.plans.filter(function (x) { return x.id === planId; })[0];
      if (p && p.selectable) return { id: p.id, name: p.name, monthly: p.monthly, yearly: p.yearly, yearlyTotal: p.yearlyTotal };
      return null;
    }
    var local = (S.PLANS || []).filter(function (x) { return x.id === planId && x.monthly > 0; })[0];
    if (!local) return null;
    return { id: local.id, name: local.name, monthly: local.monthly, yearly: local.yearly, yearlyTotal: local.yearly * 12 };
  }
  function findAddonPack(addonKey, count) {
    var cfg = state.config;
    var pack = null;
    if (cfg && cfg.addons && cfg.addons[addonKey]) {
      pack = (cfg.addons[addonKey].packs || []).filter(function (x) { return x.count === count; })[0] || null;
    }
    if (!pack) {
      var local = addonKey === 'bulk' ? S.BULK_ADDON : (addonKey === 'video' ? S.VIDEO_ADDON : null);
      var q = local && (local.quotas || []).filter(function (x) { return x.count === count; })[0];
      if (q) pack = { productId: addonKey + '_' + count, count: count, price: q.price, name: local.name };
    }
    if (!pack) return null;
    return {
      productId: addonKey + '_' + count,
      addonKey: addonKey,
      count: count,
      price: pack.price,
      productName: pack.name || (addonKey === 'bulk' ? '원클릭 AI 대량 소싱' : 'AI 상품 비디오 생성'),
      orderName: addonKey === 'bulk' ? ('쇼피메이트 대량소싱 ' + count + '건') : ('쇼피메이트 AI비디오 ' + count + '편'),
      unitLabel: addonKey === 'bulk' ? (count + '건') : (count + '편')
    };
  }

  /* ───────── 로그인 확인 ───────── */
  function requireServerLogin() {
    if (isServerLoggedIn()) return true;
    var lu = (window.SM_AUTH && window.SM_AUTH.getUser) ? window.SM_AUTH.getUser() : null;
    if (lu && lu.via && lu.via !== 'server') {
      toast('데모 체험 로그인 상태입니다 — 유료 결제·구독은 이메일 서버 회원으로 로그인해 주세요', 4000);
    } else {
      toast('유료 결제·구독은 서버 회원 로그인 후 진행할 수 있습니다', 3200);
    }
    if (window.SM_AUTH && window.SM_AUTH.open) window.SM_AUTH.open(true);
    return false;
  }

  /* ───────── 진입점: 요금제 / 부가 서비스 결제 시작 ───────── */
  function startPlan(planId) {
    if (!planId || planId === 'free') return false;
    if (!requireServerLogin()) return true;
    var p = findPlan(planId);
    if (!p) { toast('요금제 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요', 3200); return true; }
    var cycle = billingCycle();
    var amount = cycle === 'yearly' ? p.yearlyTotal : p.monthly;
    var ctx = {
      kind: 'subscription',
      planId: p.id,
      planName: p.name,
      cycle: cycle,
      amount: amount,
      orderName: '쇼피메이트 ' + p.name + (cycle === 'yearly' ? ' 연간' : ' 월간'),
      productLabel: p.name + (cycle === 'yearly' ? ' 연간 구독' : ' 월간 구독'),
      cycleLabel: cycle === 'yearly' ? '연간 결제 (12개월 · 15% 할인)' : '월간 결제 (1개월)'
    };
    proceed(ctx);
    return true;
  }

  function startAddon(addonKey, count) {
    if (!requireServerLogin()) return true;
    var pack = findAddonPack(addonKey, count);
    if (!pack) { toast('부가 서비스 상품 정보를 불러오지 못했습니다', 3200); return true; }
    var ctx = {
      kind: 'addon',
      addonKey: addonKey,
      count: count,
      productId: pack.productId,
      productName: pack.productName,
      productLabel: pack.productName + ' · 월간 ' + pack.unitLabel + ' 이용권',
      orderName: pack.orderName,
      amount: pack.price,
      cycleLabel: '1회 결제 (결제 즉시 1개월 이용권 등록)'
    };
    proceed(ctx);
    return true;
  }

  async function proceed(ctx) {
    try {
      var cfg = await fetchConfig(false);
      if (cfg && cfg.mode === 'configured') openCheckout(ctx);
      else openPending(ctx, false);
    } catch (e) {
      openPending(ctx, true);
    }
  }

  /* ───────── 요약 HTML ───────── */
  function summaryHtml(ctx) {
    return '<dl class="checkout-summary">' +
      '<div><dt>상품</dt><dd><strong>' + esc(ctx.productLabel) + '</strong></dd></div>' +
      '<div><dt>결제 방식</dt><dd>' + esc(ctx.cycleLabel) + '</dd></div>' +
      '<div><dt>결제 금액</dt><dd class="checkout-amount">' + won(ctx.amount) + ' <small>VAT 별도</small></dd></div>' +
      '</dl>';
  }

  /* ───────── 키 미설정 · PG 심사 대기 안내 모달 (가짜 성공 금지) ───────── */
  function openPending(ctx, unreachable) {
    var body = $('pgPendingBody');
    if (!body) return;
    var schedule = ctx.kind === 'subscription' ? ('첫 결제일 오늘 · 다음 결제 예정일 ' + formatLocalDate(addMonthsDate(ctx.cycle === 'yearly' ? 12 : 1)) + ' (결제가 시작되면)') : '결제 즉시 이용권 등록 (결제가 시작되면)';
    var html = '';
    html += '<div class="pg-pending-hero">' +
      '<span class="pg-pending-ico" aria-hidden="true">' + (unreachable ? '⚠' : '🕓') + '</span>' +
      '<div><strong id="pgPendingHeadline">' + (unreachable ? '결제 서버에 연결할 수 없습니다' : 'PG 심사·키 등록 대기 중 (포트원 + KG이니시스)') + '</strong>' +
      '<p>' + (unreachable
        ? '지금은 서버 상태를 확인할 수 없어 결제를 진행하지 않았습니다. 잠시 후 다시 시도해 주세요. <b>어떤 금액도 청구되지 않았습니다.</b>'
        : '포트원(PortOne V2) + KG이니시스 연동 코드는 준비되어 있지만, 아직 포트원 키(Store ID · Channel Key · API Secret)가 등록되지 않아 <b>결제가 진행되지 않았습니다.</b>') + '</p></div></div>';
    html += summaryHtml(ctx);
    if (!unreachable) {
      html += '<ul class="pg-pending-steps">' +
        '<li><b>지금은 청구 없음</b> — 이 화면에서 어떤 결제도 이뤄지지 않았습니다.</li>' +
        '<li><b>키 등록 후</b> — 이 버튼이 포트원 결제창(KG이니시스)으로 연결됩니다.</li>' +
        '<li><b>결제 검증</b> — 결제 금액은 서버가 포트원 API로 다시 조회해 확인한 뒤에만 구독·이용권이 등록됩니다.</li>' +
        '<li><b>정기결제</b> — ' + esc(schedule) + ' · 해지 예약 시 다음 결제가 중지됩니다.</li>' +
        '</ul>';
    }
    html += '<p class="checkout-legal">결제 전 <button class="link-btn" type="button" data-open-modal="modalTerms">이용약관</button> · <button class="link-btn" type="button" data-open-modal="modalRefund">환불규정</button>을 확인해 주세요. 유료 구독·부가 서비스는 결제 즉시 제공되는 디지털 이용권으로, 제공이 시작되면 청약철회가 제한될 수 있습니다. 운영사: 원철프로그램연구소 · 대표 이원철 · 사업자등록번호 449-15-03109 · 고객센터: uuyt556@gmail.com</p>';
    body.innerHTML = html;
    var titleEl = $('modalPgPendingTitle');
    if (titleEl) titleEl.textContent = unreachable ? '결제 서버 연결 대기' : 'PG 심사·키 등록 대기 중';
    openModal('modalPgPending');
  }

  /* ───────── 결제 정보 확인 모달 (키 설정 완료 시) ───────── */
  function openCheckout(ctx) {
    var body = $('checkoutBody');
    if (!body) return;
    ctx.phone = (state.session && state.session.user && state.session.user.phone) || '';
    state.checkout = ctx;
    var extra = '';
    if (ctx.kind === 'subscription') {
      extra = '<li>「카드 등록 후 첫 결제 진행」을 누르면 <b>KG이니시스 카드 등록창</b>이 열립니다. 등록하신 카드로 첫 결제가 이뤄지고, 다음 결제 예정일은 <b>' + formatLocalDate(addMonthsDate(ctx.cycle === 'yearly' ? 12 : 1)) + '</b>입니다.</li>' +
        '<li>정기결제는 「내 구독·결제」에서 언제든 해지 예약할 수 있고, 해지 시 다음 결제가 중지됩니다.</li>';
    } else {
      extra = '<li>결제가 완료되면 서버가 포트원 API로 금액·상태를 확인한 뒤 <b>월간 ' + esc(ctx.productLabel.split('·').pop().replace('이용권', '').trim()) + ' 이용권</b>을 등록합니다.</li>' +
        '<li>부가 서비스는 1회 결제 상품이며 자동 갱신되지 않습니다.</li>';
    }
    body.innerHTML = summaryHtml(ctx) +
      '<ul class="pg-pending-steps">' + extra + '</ul>' +
      '<div class="checkout-form">' +
      '<label class="field"><span>휴대폰 번호 <em>(KG이니시스 결제창 필수)</em></span>' +
      '<input id="checkoutPhone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000" value="' + esc(ctx.phone) + '"></label>' +
      '<label class="checkout-agree"><input id="checkoutAgree" type="checkbox"> <span>결제 내용과 <button class="link-btn" type="button" data-open-modal="modalTerms">이용약관</button> · <button class="link-btn" type="button" data-open-modal="modalRefund">환불규정</button>에 동의합니다.</span></label>' +
      '<p class="auth-error" id="checkoutError" role="alert" hidden></p>' +
      '</div>' +
      '<p class="checkout-legal">결제 금액 ' + won(ctx.amount) + ' (VAT 별도) · 결제대행: 포트원(PortOne V2) · 매입사: KG이니시스 · 운영사: 원철프로그램연구소 (대표 이원철 · 사업자등록번호 449-15-03109)</p>';
    var btn = $('btnCheckoutGo');
    if (btn) { btn.disabled = false; btn.textContent = ctx.kind === 'subscription' ? '카드 등록 후 첫 결제 진행' : '결제창 열기'; }
    openModal('modalCheckout');
  }

  function showCheckoutError(msg) {
    var el = $('checkoutError');
    if (!el) { toast(msg, 3800); return; }
    el.textContent = msg; el.hidden = false;
  }
  function setCheckoutBusy(busy) {
    state.busy = !!busy;
    var btn = $('btnCheckoutGo');
    if (btn) {
      if (busy) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = '결제 진행 중…'; }
      else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
    }
  }

  /* ───────── PortOne V2 SDK 지연 로드 ───────── */
  function loadSdk() {
    if (window.PortOne) return Promise.resolve(window.PortOne);
    if (state.sdkPromise) return state.sdkPromise;
    state.sdkPromise = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = SDK_URL;
      script.async = true;
      script.setAttribute('data-portone-sdk', 'v2');
      script.onload = function () {
        if (window.PortOne) resolve(window.PortOne);
        else { state.sdkPromise = null; reject(makeErr('sdk_load_failed', '포트원 결제 SDK를 불러오지 못했습니다.')); }
      };
      script.onerror = function () {
        state.sdkPromise = null;
        reject(makeErr('sdk_load_failed', '포트원 결제 SDK를 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.'));
      };
      document.head.appendChild(script);
    });
    return state.sdkPromise;
  }

  function savePending(p) { try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch (e) { /* ignore */ } }
  function loadPending() { try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch (e) { return null; } }
  function clearPending() { try { sessionStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ } }

  function redirectUrl() {
    return location.origin + location.pathname + '?v=' + (S.VERSION || '1.4.2');
  }

  /* ───────── 실제 결제 흐름 (mode === 'configured') ───────── */
  async function submitCheckout() {
    if (state.busy) return;
    var ctx = state.checkout;
    if (!ctx) return;
    var errEl = $('checkoutError'); if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    var phoneRaw = ($('checkoutPhone') && $('checkoutPhone').value) || '';
    var phone = phoneRaw.replace(/[^0-9]/g, '');
    var agree = $('checkoutAgree') && $('checkoutAgree').checked;
    if (!/^01[016789]\d{7,8}$/.test(phone)) { showCheckoutError('휴대폰 번호를 010으로 시작하는 10~11자리로 입력해 주세요.'); return; }
    if (!agree) { showCheckoutError('이용약관과 환불규정에 동의해 주세요.'); return; }
    var cfg = state.config;
    if (!cfg || cfg.mode !== 'configured') { closeModal('modalCheckout'); openPending(ctx, false); return; }

    setCheckoutBusy(true);
    try {
      var PortOne = await loadSdk();
      var user = state.session.user;
      var customer = { customerId: 'smb_' + user.id, fullName: user.name || user.email, email: user.email, phoneNumber: phone };
      var retUrl = redirectUrl();

      if (ctx.kind === 'subscription') {
        var issueId = 'smbi-' + Date.now().toString(36) + '-' + rand(8);
        savePending({ kind: 'subscription', planId: ctx.planId, planName: ctx.planName, cycle: ctx.cycle, phone: phone, at: Date.now() });
        var issueRes;
        try {
          issueRes = await PortOne.requestIssueBillingKey({
            storeId: cfg.storeId,
            channelKey: cfg.billingChannelKey || cfg.channelKey,
            billingKeyMethod: 'CARD',
            issueId: issueId,
            issueName: '쇼피메이트 정기결제',
            displayAmount: ctx.amount,
            currency: 'KRW',
            customer: customer,
            redirectUrl: retUrl
          });
        } catch (e) {
          throw makeErr('sdk_error', (e && e.message) ? ('카드 등록창을 여는 중 오류가 발생했습니다: ' + e.message) : '카드 등록창을 열지 못했습니다.');
        }
        if (!issueRes) return; /* 리디렉트 방식으로 진행됨 */
        if (issueRes.code !== undefined) { clearPending(); throw makeErr(issueRes.code || 'issue_failed', issueRes.message || '카드 등록이 취소되었습니다.'); }
        if (!issueRes.billingKey) return; /* 리디렉트 */
        clearPending();
        var act = await api('/api/billing/subscriptions/activate', { method: 'POST', body: { billingKey: issueRes.billingKey, planId: ctx.planId, billingCycle: ctx.cycle, phone: phone } });
        onBillingSuccess(ctx, act, phone);
        return;
      }

      var paymentId = 'smbp-' + Date.now().toString(36) + '-' + rand(8);
      savePending({ kind: 'addon', productId: ctx.productId, productName: ctx.productLabel, amount: ctx.amount, phone: phone, paymentId: paymentId, at: Date.now() });
      var payRes;
      try {
        payRes = await PortOne.requestPayment({
          storeId: cfg.storeId,
          channelKey: cfg.channelKey,
          paymentId: paymentId,
          orderName: ctx.orderName,
          totalAmount: ctx.amount,
          currency: 'KRW',
          payMethod: 'CARD',
          customer: customer,
          customData: JSON.stringify({ productId: ctx.productId, uid: user.id }),
          redirectUrl: retUrl
        });
      } catch (e) {
        throw makeErr('sdk_error', (e && e.message) ? ('결제창을 여는 중 오류가 발생했습니다: ' + e.message) : '결제창을 열지 못했습니다.');
      }
      if (!payRes) return; /* 리디렉트 */
      if (payRes.code !== undefined) { clearPending(); throw makeErr(payRes.code || 'pay_failed', payRes.message || '결제가 취소되었습니다.'); }
      var pid = payRes.paymentId || paymentId;
      var verified = await api('/api/billing/payments/verify', { method: 'POST', body: { paymentId: pid, productId: ctx.productId } });
      clearPending();
      onBillingSuccess(ctx, verified, phone);
    } catch (e) {
      var msg = friendlyError(e);
      showCheckoutError(msg);
      toast(msg, 4200);
    } finally {
      setCheckoutBusy(false);
    }
  }

  function friendlyError(e) {
    if (!e) return '결제 처리 중 오류가 발생했습니다.';
    if (e.code === 'network_error') return e.message;
    if (e.message) return e.message;
    return '결제 처리 중 오류가 발생했습니다.';
  }

  function onBillingSuccess(ctx, out, phone) {
    state.checkout = null;
    if (state.session && state.session.user && phone) {
      state.session.user.phone = phone;
      saveSession(state.session);
    }
    closeModal('modalCheckout');
    if (ctx.kind === 'subscription') {
      var sub = out && out.subscription;
      toast('결제가 완료되었습니다 — ' + ctx.planName + (ctx.cycle === 'yearly' ? ' 연간' : ' 월간') + ' 구독 시작' + (sub ? ' (다음 결제일 ' + fmtDate(sub.nextBillingAt) + ')' : ''), 4600);
    } else {
      toast('결제가 완료되었습니다 — ' + ctx.productName + ' 월간 이용권이 등록되었습니다', 4200);
    }
    setTimeout(function () { openAccount(); }, 500);
  }

  /* ───────── PortOne 리디렉트 복귀 처리 ───────── */
  async function handleReturn() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return; }
    var has = q.has('paymentId') || q.has('billingKey') || q.has('code') || q.has('issueId');
    if (!has) return;
    var strip = function () { try { history.replaceState(null, '', location.pathname + '?v=' + (S.VERSION || '1.4.2')); } catch (e) { /* ignore */ } };
    var pending = loadPending();
    clearPending();
    if (q.get('code')) {
      strip();
      toast('결제가 완료되지 않았습니다 — ' + (q.get('message') || q.get('code')), 4600);
      return;
    }
    if (!pending || !pending.at || (Date.now() - pending.at > 30 * 60 * 1000)) {
      strip();
      toast('결제 결과를 확인할 수 없습니다 — 「내 구독·결제」에서 상태를 확인해 주세요', 4200);
      return;
    }
    try {
      if (q.get('paymentId') && pending.kind === 'addon') {
        var verified = await api('/api/billing/payments/verify', { method: 'POST', body: { paymentId: q.get('paymentId'), productId: pending.productId } });
        strip();
        onBillingSuccess({ kind: 'addon', productName: pending.productName || '부가 서비스' }, verified, pending.phone);
        return;
      }
      if (q.get('billingKey') && pending.kind === 'subscription') {
        var act = await api('/api/billing/subscriptions/activate', { method: 'POST', body: { billingKey: q.get('billingKey'), planId: pending.planId, billingCycle: pending.cycle, phone: pending.phone } });
        strip();
        onBillingSuccess({ kind: 'subscription', planId: pending.planId, planName: pending.planName || '정기결제', cycle: pending.cycle }, act, pending.phone);
        return;
      }
      strip();
      toast('결제 결과를 확인할 수 없습니다 — 「내 구독·결제」에서 상태를 확인해 주세요', 4200);
    } catch (e) {
      strip();
      toast(friendlyError(e), 4600);
    }
  }

  /* ───────── 「내 구독·결제」 모달 ───────── */
  var STATUS_LABEL = {
    active: '이용 중', past_due: '결제 실패 — 재청구 예정', cancelled: '해지됨', expired: '이용 종료'
  };
  var PAY_LABEL = { paid: '결제 완료', cancelled: '취소됨', partial_cancelled: '부분 취소', failed: '실패', pending: '대기' };

  function accountLoadingHtml() {
    return '<p class="acct-loading">내 구독·결제 정보를 불러오는 중…</p>';
  }
  function accountErrorHtml(msg) {
    return '<div class="acct-empty"><strong>불러오지 못했습니다</strong><p>' + esc(msg) + '</p><button class="btn btn-outline btn-sm" type="button" id="btnAccountRetry">다시 시도</button></div>';
  }

  function subStatusBadge(sub) {
    if (sub.status === 'active' && sub.cancelAtPeriodEnd) {
      if (sub.effectiveStatus === 'expired') return '<span class="acct-badge is-off">이용 기간 만료</span>';
      return '<span class="acct-badge is-cancel">해지 예약 · ' + esc(fmtDate(sub.currentPeriodEnd)) + '까지 이용</span>';
    }
    if (sub.status === 'active') return '<span class="acct-badge is-on">이용 중</span>';
    if (sub.status === 'past_due') return '<span class="acct-badge is-warn">' + esc(STATUS_LABEL.past_due) + '</span>';
    return '<span class="acct-badge is-off">' + esc(STATUS_LABEL[sub.status] || sub.status) + '</span>';
  }

  function accountHtml(data) {
    var u = state.session ? state.session.user : {};
    var sub = data.subscription;
    var html = '<div class="acct-user">' +
      '<span class="acct-avatar" aria-hidden="true">' + esc((u.name || u.email || '?').trim().charAt(0).toUpperCase()) + '</span>' +
      '<div><strong>' + esc(u.name || '회원') + '</strong><small>' + esc(u.email || '') + ' · 서버 회원 로그인</small></div>' +
      '</div>';

    html += '<h4 class="acct-h">정기결제 구독</h4>';
    if (sub) {
      var nextLine = sub.cancelAtPeriodEnd
        ? '해지 예약 — 다음 결제 없음 (' + esc(fmtDate(sub.currentPeriodEnd)) + '까지 이용)'
        : (sub.nextBillingAt ? esc(fmtDate(sub.nextBillingAt)) + ' 예정' : '—');
      html += '<div class="acct-sub-card" data-sub-status="' + esc(sub.status) + '">' +
        '<div class="acct-sub-top"><strong>' + esc(sub.planName) + ' <small>' + (sub.billingCycle === 'yearly' ? '연간' : '월간') + '</small></strong>' + subStatusBadge(sub) + '</div>' +
        '<dl class="acct-sub-grid">' +
        '<div><dt>결제 금액</dt><dd>' + won(sub.amount) + ' <small>' + (sub.billingCycle === 'yearly' ? '/ 년 (VAT 별도)' : '/ 월 (VAT 별도)') + '</small></dd></div>' +
        '<div><dt>다음 결제</dt><dd>' + nextLine + '</dd></div>' +
        '<div><dt>시작일</dt><dd>' + esc(fmtDate(sub.startedAt)) + '</dd></div>' +
        '<div><dt>이용 기간</dt><dd>~ ' + esc(fmtDate(sub.currentPeriodEnd)) + '</dd></div>' +
        '</dl>';
      if (sub.status === 'active' && !sub.cancelAtPeriodEnd) {
        html += '<div class="acct-sub-actions"><button class="btn btn-outline btn-sm btn-danger-soft" id="btnCancelSub" type="button">정기결제 해지 예약</button></div>';
      } else if (sub.status === 'active' && sub.cancelAtPeriodEnd) {
        html += '<p class="acct-note">정기결제 해지가 예약되어 다음 결제가 중지되었습니다. 등록된 카드 빌링키는 삭제되었습니다.</p>';
      }
      html += '</div>';
    } else {
      html += '<div class="acct-empty">현재 이용 중인 정기결제가 없습니다.<p>요금제 카드에서 STARTER · PRO · BUSINESS 플랜을 선택할 수 있습니다.</p></div>';
    }

    html += '<h4 class="acct-h">보유 부가 서비스</h4>';
    if (data.addons && data.addons.length) {
      html += '<ul class="acct-addons">' + data.addons.map(function (a) {
        return '<li><span>' + esc(a.productName) + '</span><strong>× ' + a.quantity + '</strong><small>최근 결제 ' + esc(fmtDate(a.lastPaidAt)) + '</small></li>';
      }).join('') + '</ul>';
    } else {
      html += '<p class="acct-note">결제한 부가 서비스가 없습니다.</p>';
    }

    html += '<h4 class="acct-h">결제 내역</h4>';
    if (data.payments && data.payments.length) {
      html += '<div class="table-wrap"><table class="acct-table"><thead><tr><th>결제일</th><th>상품</th><th>상태</th><th>금액</th></tr></thead><tbody>' +
        data.payments.map(function (p) {
          var stLabel = PAY_LABEL[p.status] || p.status;
          var stCls = p.status === 'paid' ? 'is-on' : (p.status === 'cancelled' || p.status === 'partial_cancelled' ? 'is-off' : (p.status === 'failed' ? 'is-warn' : 'is-off'));
          return '<tr><td>' + esc(fmtDateTime(p.createdAt)) + '</td><td><strong>' + esc(p.productName) + '</strong>' + (p.cycle ? ' <small>· ' + (p.cycle === 'yearly' ? '연간' : '월간') + '</small>' : '') + '</td>' +
            '<td><span class="acct-badge ' + stCls + '">' + esc(stLabel) + '</span></td><td class="acct-amt">' + won(p.amount) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>' +
        '<p class="acct-total">누적 결제 금액 <strong>' + won(data.summary && data.summary.totalPaid) + '</strong> <small>(VAT 별도)</small></p>';
    } else {
      html += '<p class="acct-note">결제 내역이 없습니다.</p>';
    }

    html += '<p class="checkout-legal">결제 문의·환불: <a href="mailto:' + INQUIRY_EMAIL + '">' + INQUIRY_EMAIL + '</a> · <button class="link-btn" type="button" data-open-modal="modalRefund">환불규정</button></p>';
    return html;
  }

  async function openAccount() {
    if (!requireServerLogin()) return;
    var body = $('accountBody');
    if (!body) return;
    body.innerHTML = accountLoadingHtml();
    openModal('modalAccount');
    await loadAccount();
  }

  async function loadAccount() {
    var body = $('accountBody');
    if (!body) return;
    try {
      var data = await api('/api/billing/history');
      body.innerHTML = accountHtml(data);
    } catch (e) {
      if (e.status === 401) {
        saveSession(null);
        if (window.SM_AUTH && window.SM_AUTH.syncServerUser) window.SM_AUTH.syncServerUser(null);
        body.innerHTML = accountErrorHtml('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      } else {
        body.innerHTML = accountErrorHtml(friendlyError(e));
      }
    }
  }

  function confirmCancel() {
    var doCancel = async function () {
      try {
        var out = await api('/api/billing/subscriptions/cancel', { method: 'POST', body: {} });
        toast((out && out.message) || '정기결제 해지가 예약되었습니다', 4200);
        if (out && out.billingKeyReleased === 'failed') {
          toast('카드 빌링키 삭제는 지연되었지만 다음 결제는 중지되었습니다', 4200);
        }
        await loadAccount();
      } catch (e) {
        toast(friendlyError(e), 4200);
      }
    };
    if (S.extras && S.extras.showConfirm) {
      S.extras.showConfirm({
        title: '정기결제 해지 예약',
        sub: '다음 결제가 중지됩니다',
        body: '해지 예약 시 다음 결제일의 자동결제가 중지되고, 이미 결제한 이용 기간까지는 계속 이용할 수 있습니다. 등록된 카드 빌링키는 삭제되며, 다시 구독하려면 카드를 새로 등록해야 합니다.',
        okLabel: '해지 예약하기',
        danger: true,
        onOk: doCancel
      });
    } else if (window.confirm('정기결제 해지를 예약할까요? 다음 결제가 중지됩니다.')) {
      doCancel();
    }
  }

  /* ───────── 초기화 ───────── */
  function init() {
    if (state.inited) return;
    state.inited = true;

    var navAcc = $('navAccountBtn');
    if (navAcc) navAcc.addEventListener('click', function () { openAccount(); });
    var footAcc = $('btnFooterAccount');
    if (footAcc) footAcc.addEventListener('click', function () { openAccount(); });
    var mobAcc = $('btnMobileAccount');
    if (mobAcc) mobAcc.addEventListener('click', function () { openAccount(); });

    var go = $('btnCheckoutGo');
    if (go) go.addEventListener('click', function () { submitCheckout(); });
    var inquiry = $('btnPgPendingInquiry');
    if (inquiry) inquiry.addEventListener('click', async function () {
      var ok = (S.app && S.app.copyText) ? await S.app.copyText(INQUIRY_EMAIL) : false;
      toast(ok ? '사전 신청·문의 이메일 ' + INQUIRY_EMAIL + ' 을 복사했습니다 ✓' : '사전 신청·문의: ' + INQUIRY_EMAIL, 3400);
    });

    var accBody = $('accountBody');
    if (accBody) accBody.addEventListener('click', function (e) {
      if (e.target.closest('#btnCancelSub')) { confirmCancel(); return; }
      if (e.target.closest('#btnAccountRetry')) { loadAccount(); return; }
    });

    renderStatus();
    fetchConfig(false).catch(function () {});

    /* 저장된 서버 세션 검증 → 헤더 상태 동기화 */
    if (isServerLoggedIn()) {
      validateSession().then(function (user) {
        if (window.SM_AUTH && window.SM_AUTH.syncServerUser) window.SM_AUTH.syncServerUser(user || null);
      }).catch(function () {});
    }

    /* PortOne 리디렉트 복귀 처리 */
    handleReturn();
  }

  window.SM_BILLING = {
    init: init,
    startPlan: startPlan,
    startAddon: startAddon,
    openAccount: openAccount,
    getSession: getSession,
    isServerLoggedIn: isServerLoggedIn,
    clearSessionLocal: clearSessionLocal,
    serverSignup: serverSignup,
    serverLogin: serverLogin,
    serverLogout: serverLogout,
    validateSession: validateSession,
    getConfig: getConfig,
    fetchConfig: fetchConfig
  };
  S.billing = window.SM_BILLING;
})();
