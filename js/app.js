/* 쇼피메이트 AI v1.5.0 — 앱 로직 (탭, 마진 계산기, CSV·XLSX, 실시간 환율, 현지화, 크리에이터, 설정, 모달, 대량 소싱, 운영·트렌드 연동) */
(function () {
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let settings = null;
  let gemini = { key: '', model: 'gemini-3.5-flash-lite' };
  let current = null;          // { product, rows, best }
  let batch = null;            // { fileName, products, errors }
  let locResults = {};         // code → result
  let toastTimer = null;
  let billing = 'yearly';      // 'monthly' | 'yearly' (기본: 연간 15% 할인)
  let fxInfo = null;           // S.fx.info() — 실시간 환율 상태
  let currentReverse = null;   // v1.5.0 — 목표 순이익률 역산 결과 { product, target, rows, best }
  let lastLocInput = null;     // v1.5.0 — 원본 vs AI 비교 · 과장 표현 검출용 마지막 현지화 입력

  function loadBilling() {
    try { const v = localStorage.getItem(S.BILLING_KEY); if (v === 'monthly' || v === 'yearly') return v; } catch (e) { /* ignore */ }
    return 'yearly';
  }
  function saveBilling() {
    try { localStorage.setItem(S.BILLING_KEY, billing); } catch (e) { /* ignore */ }
  }

  /* ───────── 설정 로드/저장 ───────── */
  function defaultSettings() {
    const countries = {};
    S.COUNTRIES.forEach(c => {
      countries[c.code] = { rate: c.rate, commission: c.commission, transaction: c.transaction, service: c.service, fixedLocal: c.fixedLocal, shipOverride: 0 };
    });
    return { withdraw: S.DEFAULT_WITHDRAW, countries, fxManual: {} };
  }
  function loadSettings() {
    const def = defaultSettings();
    try {
      const raw = localStorage.getItem(S.SETTINGS_KEY);
      if (!raw) return def;
      const saved = JSON.parse(raw);
      const out = defaultSettings();
      if (isFinite(Number(saved.withdraw))) out.withdraw = Number(saved.withdraw);
      S.COUNTRIES.forEach(c => {
        const s = saved.countries && saved.countries[c.code];
        if (s) Object.keys(out.countries[c.code]).forEach(k => { if (isFinite(Number(s[k]))) out.countries[c.code][k] = Number(s[k]); });
      });
      if (saved.fxManual && typeof saved.fxManual === 'object') {
        S.COUNTRIES.forEach(c => { if (saved.fxManual[c.code]) out.fxManual[c.code] = true; });
      }
      return out;
    } catch (e) { return def; }
  }
  function saveSettings() {
    try { localStorage.setItem(S.SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
  }

  /* ───────── 실시간 환율 (v1.3.0) ───────── */
  function manualCount() {
    return S.COUNTRIES.reduce((n, c) => n + ((settings.fxManual && settings.fxManual[c.code]) ? 1 : 0), 0);
  }
  /* 실시간 환율을 설정에 반영. opts.clearManual=true 면 수동 조정 표시를 지우고 전부 환율로 덮어쓴다 */
  function applyFxRates(rates, opts) {
    if (!rates) return 0;
    const clear = !!(opts && opts.clearManual);
    let n = 0;
    S.COUNTRIES.forEach(c => {
      const v = Number(rates[c.code]);
      if (!(v > 0)) return;
      if (!clear && settings.fxManual && settings.fxManual[c.code]) return;
      if (clear && settings.fxManual) delete settings.fxManual[c.code];
      if (settings.countries[c.code].rate !== v) { settings.countries[c.code].rate = v; n++; }
    });
    if (n || clear) saveSettings();
    if (n) renderMargin();
    return n;
  }
  function renderFxUI() {
    const info = fxInfo || (S.fx ? S.fx.info() : null);
    const status = info ? info.status : 'idle';
    const mc = settings ? manualCount() : 0;
    const text = (info ? info.text : '환율 확인 중…') + (mc ? ' · 수동 조정 ' + mc + '개국' : '');
    const t1 = $('fxStatusText'), t2 = $('fxStatusText2');
    if (t1) t1.textContent = text;
    if (t2) t2.textContent = text;
    [$('fxDot'), $('fxDot2')].forEach(d => {
      if (!d) return;
      d.classList.toggle('is-live', status === 'live' || status === 'cached');
      d.classList.toggle('is-warn', status === 'stale' || status === 'fallback');
      d.classList.toggle('is-loading', status === 'loading');
    });
    const rnt = $('rateNoteText');
    if (rnt && S.fx) rnt.textContent = S.fx.baseText() + (mc ? ' · 수동 조정 ' + mc + '개국' : '');
  }
  function setFxBusy(busy) {
    ['btnFxRefresh', 'btnFxRefresh2'].forEach(id => {
      const b = $(id); if (!b) return;
      if (busy) { b.dataset.label = b.textContent; b.disabled = true; b.textContent = '갱신 중…'; }
      else { b.disabled = false; if (b.dataset.label) b.textContent = b.dataset.label; }
    });
  }
  async function refreshFx() {
    if (!S.fx) { toast('환율 모듈을 불러오지 못했습니다'); return; }
    setFxBusy(true);
    try {
      const res = await S.fx.refresh(true);
      fxInfo = res;
      if (res.status === 'live' && res.cache) {
        applyFxRates(res.cache.rates, { clearManual: true });
        $$('#settingsTbody tr').forEach(tr => {
          const code = tr.getAttribute('data-code');
          const inp = tr.querySelector('input[data-field="rate"]');
          if (inp && res.cache.rates[code]) inp.value = res.cache.rates[code];
        });
        renderFxUI();
        toast('실시간 환율로 8개국 환율을 갱신했습니다 (' + S.fx.fmtKst(res.cache.fetchedAt) + ' · open.er-api.com)', 3200);
      } else {
        renderFxUI();
        toast('환율 갱신 실패 — 기존 환율을 유지합니다 (' + (res.error || '네트워크 오류') + ')', 3800);
      }
    } catch (e) {
      renderFxUI();
      toast('환율 갱신 중 오류가 발생했습니다 — 기존 환율을 유지합니다', 3400);
    } finally {
      setFxBusy(false);
    }
  }
  function onFxChange(e) {
    fxInfo = e.detail || (S.fx ? S.fx.info() : null);
    if (fxInfo && fxInfo.cache && (fxInfo.status === 'live' || fxInfo.status === 'cached' || fxInfo.status === 'stale')) {
      applyFxRates(fxInfo.cache.rates, { clearManual: false });
    }
    renderFxUI();
    if (S.dashboard && typeof S.dashboard.refresh === 'function') S.dashboard.refresh();
  }
  function loadGemini() {
    try {
      const raw = localStorage.getItem(S.GEMINI_KEY);
      if (raw) { const g = JSON.parse(raw); return { key: String(g.key || ''), model: String(g.model || 'gemini-3.5-flash-lite') }; }
    } catch (e) { /* ignore */ }
    return { key: '', model: 'gemini-3.5-flash-lite' };
  }
  function saveGemini() {
    try {
      if (gemini.key) localStorage.setItem(S.GEMINI_KEY, JSON.stringify({ key: gemini.key, model: gemini.model }));
      else localStorage.removeItem(S.GEMINI_KEY);
    } catch (e) { /* ignore */ }
  }

  /* ───────── 토스트 ───────── */
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-show'), ms || 2600);
  }

  /* ───────── 클립보드 ───────── */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ───────── 모달 ───────── */
  function openModal(id) {
    const m = $(id); if (!m) return;
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add('is-open'));
    document.body.classList.add('modal-open');
  }
  function closeModal(id) {
    const m = $(id); if (!m) return;
    m.classList.remove('is-open');
    setTimeout(() => {
      m.hidden = true;
      if (!document.querySelector('.modal.is-open')) document.body.classList.remove('modal-open');
    }, 170);
  }
  function bindModal() {
    document.addEventListener('click', (e) => {
      const closer = e.target.closest('[data-close]');
      if (closer) { closeModal(closer.getAttribute('data-close')); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const open = document.querySelector('.modal.is-open');
        if (open) closeModal(open.id);
      }
    });
  }

  /* ───────── v1.6.0 — 전체화면 분할 뷰 전환 (대시보드 · 작업 도구 · 요금제 · 약관) ───────── */
  const VIEW_META = {
    dashboard: { title: '대시보드', sub: 'Shopee 8개국 셀러 작업 통합 현황' },
    pricing: { title: '요금제·구독', sub: '플랜 비교 · 결제·제공·환불 안내' },
    faq: { title: '이용약관·FAQ', sub: '이용약관 · 개인정보처리방침 · 환불규정 · 자주 묻는 질문' }
  };
  const TAB_META = {
    oneclick: { title: '원클릭 전체 실행', sub: '소싱 → 8개국 마진 → 옵션 → 검수 → AI 카피 → 썸네일 → 10초 영상 → 대량 엑셀' },
    margin: { title: '마진·판매가 계산', sub: '8개국 마진·판매가·실시간 환율·목표 순이익률 역산' },
    localize: { title: 'AI 카피·썸네일', sub: '8개국 현지화 카피 · 과장 표현 검출 · 원본 비교' },
    creative: { title: '썸네일·숏폼·10초 영상', sub: '1:1 · 9:16 PNG · 내 사진 합성 3종 · 가상 모델 컷 4종 · 10초 모션 영상' },
    bulk: { title: '원클릭 대량 소싱', sub: '텍스트·CSV → 쇼피 대량등록용 .xlsx · URL 수집 · 수익성 필터' },
    tools: { title: '자동화 도구', sub: '옵션 자동 변환 · 위험 키워드 검수 · 가격·품절 변동 비교' },
    ops: { title: '운영·트렌드', sub: '통합 대시보드 · 매입가 · 캠페인 · 부스팅 · 플래시딜 · 트렌드' }
  };
  let currentView = 'dashboard';
  let currentTab = 'margin';
  let pendingTab = null;

  function viewEl(name) { return name === 'dashboard' ? $('view-dashboard') : $(name); }
  function setTopbarTitle(meta) {
    if (!meta) return;
    if ($('topbarTitle')) $('topbarTitle').textContent = meta.title;
    if ($('topbarSub')) $('topbarSub').textContent = meta.sub;
  }
  function updateSideActive(view, tab) {
    $$('.side-item, .side-sub').forEach(b => {
      const v = b.getAttribute('data-view-link');
      const t = b.getAttribute('data-tab-link');
      let on = v === view;
      if (on && view === 'workspace') on = t === tab;
      b.classList.toggle('is-active', !!on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  function closeDrawer() {
    const mn = $('mobileNav'), mb = $('btnNavMenu'), sc = $('sideScrim');
    if (mn) mn.hidden = true;
    if (mb) { mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-label', '메뉴 열기'); mb.textContent = '≡'; }
    if (sc) sc.hidden = true;
    document.body.classList.remove('sidebar-open');
  }
  function showView(name, opts) {
    if (!['dashboard', 'workspace', 'pricing', 'faq'].includes(name)) name = 'dashboard';
    currentView = name;
    ['dashboard', 'workspace', 'pricing', 'faq'].forEach(n => {
      const el = viewEl(n); if (el) el.classList.toggle('is-active', n === name);
    });
    const tab = (name === 'workspace') ? ((opts && opts.tab) ? opts.tab : currentTab) : null;
    updateSideActive(name, tab);
    if (name === 'dashboard') setTopbarTitle(VIEW_META.dashboard);
    else if (name === 'workspace') setTopbarTitle(TAB_META[tab] || TAB_META.margin);
    else setTopbarTitle(VIEW_META[name]);
    if (window.innerWidth <= 980) closeDrawer();
    if (!(opts && opts.keepScroll)) { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
    if (name === 'dashboard' && S.dashboard && typeof S.dashboard.refresh === 'function') S.dashboard.refresh();
  }

  /* ───────── 탭 ───────── */
  function switchTab(name) {
    const tabs = $$('.tab-btn');
    if (!tabs.some(t => t.dataset.tab === name)) return;
    /* v1.6.0 — 작업 도구 뷰를 먼저 보여 준 뒤 잠금 확인 (잠겨 있으면 작업 공간 잠금 카드 표시) */
    showView('workspace', { tab: name });
    /* v1.5.0g — 작업 공간 잠금 게이트: 잠긴 상태에서는 탭 전환 대신 잠금 카드로 안내 */
    if (window.SM_GATE && !window.SM_GATE.isUnlocked()) { pendingTab = name; window.SM_GATE.blocked(); return; }
    pendingTab = null;
    currentTab = name;
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      const panel = $('panel-' + t.dataset.tab);
      if (panel) { panel.hidden = !on; panel.classList.toggle('is-active', on); }
    });
    setTopbarTitle(TAB_META[name] || TAB_META.margin);
    updateSideActive('workspace', name);
    if (name === 'creative') renderCreative();
    if (name === 'bulk' && S.bulk) S.bulk.onShow();
    if (name === 'ops' && S.ops) S.ops.onShow();
  }
  function bindTabs() {
    $$('.tab-btn').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
    $$('[data-tab-link]').forEach(a => a.addEventListener('click', (e) => {
      if (e && e.preventDefault) e.preventDefault();
      switchTab(a.getAttribute('data-tab-link'));
    }));
    $$('[data-view-link]').forEach(a => a.addEventListener('click', (e) => {
      if (e && e.preventDefault) e.preventDefault();
      if (a.hasAttribute('data-tab-link')) return; /* switchTab 핸들러가 처리 */
      showView(a.getAttribute('data-view-link'));
    }));
  }
  /* 잠금 해제(class 변경) 직후: 잠겨 있을 때 눌렀던 탭으로 이동 + 대시보드 갱신 */
  function watchGate() {
    if (!window.MutationObserver) return;
    const mo = new MutationObserver(() => {
      if (window.SM_GATE && window.SM_GATE.isUnlocked() && pendingTab) {
        const t = pendingTab; pendingTab = null;
        switchTab(t);
      }
      if (S.dashboard && typeof S.dashboard.refresh === 'function') S.dashboard.refresh();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  /* ───────── 자동화 도구 서브탭 (v1.5.0 · 옵션 변환기 / 등록 전 검수 / 가격·품절 변동 비교) ───────── */
  function switchSubtab(name) {
    const btns = $$('.subtab-btn');
    if (!btns.some(b => b.dataset.subtab === name)) return;
    btns.forEach(b => {
      const on = b.dataset.subtab === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      const panel = $('subpanel-' + b.dataset.subtab);
      if (panel) { panel.hidden = !on; panel.classList.toggle('is-active', on); }
    });
  }
  function bindSubtabs() {
    $$('.subtab-btn').forEach(b => b.addEventListener('click', () => switchSubtab(b.dataset.subtab)));
  }

  /* ───────── 마진 계산기 ───────── */
  const PRODUCT_FIELDS = [
    ['inName', 'name', 'text'], ['inCost', 'costKrw', 'num'], ['inWeight', 'weightG', 'num'],
    ['inDomestic', 'domesticKrw', 'num'], ['inPacking', 'packingKrw', 'num'],
    ['inMargin', 'targetMarginPct', 'num'], ['inDiscount', 'discountPct', 'num'],
    ['inReturnRate', 'returnRatePct', 'num'], ['inAdCost', 'adCostKrw', 'num'] /* v1.5.0 — 반품·손실률 · 주문당 광고비 */
  ];
  function readProduct() {
    const p = {
      name: $('inName').value.trim(),
      costKrw: num($('inCost').value), weightG: num($('inWeight').value),
      domesticKrw: num($('inDomestic').value), packingKrw: num($('inPacking').value),
      targetMarginPct: num($('inMargin').value), discountPct: num($('inDiscount').value),
      returnRatePct: Math.min(Math.max(num($('inReturnRate') ? $('inReturnRate').value : 0), 0), 80),
      adCostKrw: Math.max(0, num($('inAdCost') ? $('inAdCost').value : 0))
    };
    return p;
  }
  function setProduct(p) {
    $('inName').value = p.name; $('inCost').value = p.costKrw; $('inWeight').value = p.weightG;
    $('inDomestic').value = p.domesticKrw; $('inPacking').value = p.packingKrw;
    $('inMargin').value = p.targetMarginPct; $('inDiscount').value = p.discountPct;
    /* v1.5.0 — 반품·손실률·광고비는 값이 전달된 경우에만 바꾼다 (다른 탭에서 보낸 상품에는 없음 → 현재 값 유지) */
    if ($('inReturnRate') && p.returnRatePct !== undefined && p.returnRatePct !== null) $('inReturnRate').value = p.returnRatePct;
    if ($('inAdCost') && p.adCostKrw !== undefined && p.adCostKrw !== null) $('inAdCost').value = p.adCostKrw;
  }
  function saveInputs() {
    try { localStorage.setItem(S.INPUTS_KEY, JSON.stringify(Object.assign(readProduct(), { netTargetPct: num($('inNetTarget') ? $('inNetTarget').value : 0) }))); } catch (e) { /* ignore */ }
  }
  function restoreInputs() {
    try {
      const raw = localStorage.getItem(S.INPUTS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p.name === 'string' && isFinite(Number(p.costKrw))) setProduct({
        name: p.name, costKrw: Number(p.costKrw) || 0, weightG: Number(p.weightG) || 1,
        domesticKrw: Number(p.domesticKrw) || 0, packingKrw: Number(p.packingKrw) || 0,
        targetMarginPct: Number(p.targetMarginPct) || 0, discountPct: Number(p.discountPct) || 0,
        returnRatePct: Number(p.returnRatePct) || 0, adCostKrw: Number(p.adCostKrw) || 0
      });
      if ($('inNetTarget') && p.netTargetPct !== undefined && p.netTargetPct !== null && isFinite(Number(p.netTargetPct))) $('inNetTarget').value = Number(p.netTargetPct);
    } catch (e) { /* ignore */ }
  }

  function marginRowHtml(r, best) {
    const c = r.country;
    const isBest = best && best.code === r.code;
    const neg = r.profitKrw < 0;
    const retTxt = r.returnRate > 0 ? ' · 반품·손실률 ' + (r.returnRate * 100).toFixed(1) + '% (예상 손실 -' + C.fmtKRW(r.returnLossKrw) + ')' : '';
    const adTxt = r.adKrw > 0 ? ' · 광고비 ' + C.fmtKRW(r.adKrw) : '';
    const tip = 'SLS 배송비 ' + C.fmtKRW(r.shipKrw) + ' · 고정비 ' + C.fmtKRW(r.fixedKrw) + ' · 수수료율 ' + (r.feeRate * 100).toFixed(2) + '% (인출 ' + (r.withdraw * 100).toFixed(1) + '% 별도) · 적용 환율 ' + C.fmtNum(r.rate, r.rate < 1 ? 5 : 2) + '원' + adTxt + retTxt;
    return '<tr class="' + (isBest ? 'best' : '') + (r.feasible ? '' : ' infeasible') + '" data-code="' + r.code + '" title="' + esc(tip) + '">' +
      '<td><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong> <span class="ccy">' + c.currency + '</span>' +
      (isBest ? ' <span class="row-badge">🏆 최고 마진</span>' : '') + '</td>' +
      (r.feasible
        ? '<td class="num strong">' + C.fmtLocal(r.listLocal, c) + '</td>' +
          '<td class="num">' + C.fmtLocal(r.discLocal, c) + '</td>' +
          '<td class="num">' + C.fmtKRW(r.listKrw) + '</td>' +
          '<td class="num">' + C.fmtKRW(r.feeShipTotal) + '</td>' +
          '<td class="num strong' + (neg ? ' neg' : '') + '">' + C.fmtKRW(r.profitKrw) + '</td>' +
          '<td class="num' + (r.marginPct < 0 ? ' neg' : '') + '"><span class="margin-chip' + (isBest ? ' is-best' : '') + '">' + C.fmtPct(r.marginPct) + '</span></td>'
        : '<td colspan="6" class="muted">계산 불가 — ' + esc(r.reason) + '</td>') +
      '</tr>';
  }
  function marginCardHtml(r, best) {
    const c = r.country;
    const isBest = best && best.code === r.code;
    if (!r.feasible) {
      return '<div class="ccard' + (isBest ? ' is-best' : '') + '" data-code="' + r.code + '"><div class="ccard-top"><span class="flag">' + c.flag + '</span><strong>' + c.name + '</strong></div><p class="muted">계산 불가 — ' + esc(r.reason) + '</p></div>';
    }
    return '<div class="ccard' + (isBest ? ' is-best' : '') + '" data-code="' + r.code + '">' +
      '<div class="ccard-top"><span class="flag">' + c.flag + '</span><strong>' + c.name + '</strong><span class="ccy">' + c.currency + '</span>' +
      (isBest ? '<span class="row-badge">🏆 최고 마진</span>' : '') + '</div>' +
      '<div class="ccard-price"><strong>' + C.fmtLocal(r.listLocal, c) + '</strong><span>할인가 ' + C.fmtLocal(r.discLocal, c) + ' · ' + C.fmtKRW(r.listKrw) + '</span></div>' +
      '<div class="ccard-grid">' +
        '<div><small>수수료·배송 합계</small><b>' + C.fmtKRW(r.feeShipTotal) + '</b></div>' +
        '<div><small>예상 순수익</small><b class="' + (r.profitKrw < 0 ? 'neg' : '') + '">' + C.fmtKRW(r.profitKrw) + '</b></div>' +
        '<div><small>실마진율</small><b class="' + (r.marginPct < 0 ? 'neg' : '') + '">' + C.fmtPct(r.marginPct) + '</b></div>' +
      '</div></div>';
  }

  /* 입력값 검증 (음수·빈 값·범위 초과) — 계산은 보정값으로 계속하고 입력란에 경고를 보여준다 */
  function validateMargin(p) {
    const warn = $('marginWarn');
    const issues = [];
    const checks = [
      ['inCost', !(p.costKrw >= 0), '원가는 0원 이상이어야 합니다'],
      ['inWeight', !(p.weightG > 0), '무게는 1g 이상이어야 합니다'],
      ['inDomestic', !(p.domesticKrw >= 0), '국내택배비는 0원 이상이어야 합니다'],
      ['inPacking', !(p.packingKrw >= 0), '포장/기타비는 0원 이상이어야 합니다'],
      ['inMargin', !(p.targetMarginPct >= 0 && p.targetMarginPct <= 90), '목표 마진율은 0~90% 범위여야 합니다'],
      ['inDiscount', !(p.discountPct >= 0 && p.discountPct <= 90), '할인율은 0~90% 범위여야 합니다'],
      ['inReturnRate', !(p.returnRatePct >= 0 && p.returnRatePct <= 80), '예상 반품·손실률은 0~80% 범위여야 합니다'],
      ['inAdCost', !(p.adCostKrw >= 0), '주문당 광고비는 0원 이상이어야 합니다']
    ];
    checks.forEach(([id, bad, msg]) => {
      const el = $(id); if (!el) return;
      el.classList.toggle('is-invalid', bad);
      if (bad) { el.setAttribute('aria-invalid', 'true'); if (!issues.includes(msg)) issues.push(msg); }
      else el.removeAttribute('aria-invalid');
    });
    const nameEl = $('inName');
    if (nameEl) {
      const bad = !p.name;
      nameEl.classList.toggle('is-invalid', bad);
      if (bad) issues.push('상품명을 입력하세요'); else nameEl.removeAttribute('aria-invalid');
    }
    if (warn) {
      warn.hidden = !issues.length;
      warn.textContent = issues.length ? '⚠ ' + issues.join(' · ') : '';
    }
    return issues;
  }

  function renderMargin() {
    const p = readProduct();
    if (current && current.product && p.weightG <= 0) p.weightG = 1;
    validateMargin(p);
    const { rows, best } = C.calcAll(settings, p);
    current = { product: p, rows, best };
    $('marginTbody').innerHTML = rows.map(r => marginRowHtml(r, best)).join('');
    $('countryCards').innerHTML = rows.map(r => marginCardHtml(r, best)).join('');
    if (best) {
      $('bestBadge').textContent = '🏆 ' + best.country.name + ' ' + C.fmtPct(best.marginPct) + ' · 순수익 ' + C.fmtKRW(best.profitKrw);
    } else {
      $('bestBadge').textContent = '목표 마진 달성 불가';
    }
    $('resultSub').textContent = (p.name || '상품') + ' · 원가 ' + C.fmtKRW(p.costKrw) + ' · 무게 ' + C.fmtNum(p.weightG) + 'g · 목표 마진 ' + C.fmtNum(p.targetMarginPct, 1) + '% · 할인 ' + C.fmtNum(p.discountPct, 1) + '%' +
      (p.returnRatePct ? ' · 반품·손실 ' + C.fmtNum(p.returnRatePct, 1) + '%' : '') + (p.adCostKrw ? ' · 광고비 ' + C.fmtKRW(p.adCostKrw) : '');
    saveInputs();
    if (batch) renderBatch();
    renderReverse();
  }

  /* v1.5.0 — 목표 순이익률(%) → 적정 쇼피 판매가 자동 역산 (실시간 + 버튼) */
  function reverseRowHtml(r, best) {
    const c = r.country;
    const isBest = best && best.code === r.code;
    if (!r.feasible) {
      return '<tr class="infeasible" data-code="' + r.code + '"><td><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong> <span class="ccy">' + c.currency + '</span></td>' +
        '<td colspan="5" class="muted">역산 불가 — ' + esc(r.reason) + '</td></tr>';
    }
    return '<tr class="' + (isBest ? 'best' : '') + '" data-code="' + r.code + '">' +
      '<td><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong> <span class="ccy">' + c.currency + '</span>' +
      (isBest ? ' <span class="row-badge">🎯 최고 달성</span>' : '') + '</td>' +
      '<td class="num strong">' + C.fmtLocal(r.listLocal, c) + '</td>' +
      '<td class="num">' + C.fmtLocal(r.discLocal, c) + '</td>' +
      '<td class="num">' + C.fmtKRW(r.listKrw) + '</td>' +
      '<td class="num strong' + (r.profitKrw < 0 ? ' neg' : '') + '">' + C.fmtKRW(r.profitKrw) + '</td>' +
      '<td class="num"><span class="margin-chip' + (isBest ? ' is-best' : '') + '">' + C.fmtPct(r.marginPct) + '</span> <small class="rev-gap">목표 ' + C.fmtPct(r.targetMarginPct, 1) + ' 대비 ' + (r.gapPct >= 0 ? '+' : '') + r.gapPct.toFixed(1) + '%p</small></td>' +
      '</tr>';
  }
  function renderReverse() {
    if (!$('reverseTbody')) return;
    const p = readProduct();
    const targetEl = $('inNetTarget');
    const raw = targetEl ? num(targetEl.value, 0) : 0;
    if (targetEl) {
      const bad = raw < 0 || raw > 90;
      targetEl.classList.toggle('is-invalid', bad);
      if (bad) targetEl.setAttribute('aria-invalid', 'true'); else targetEl.removeAttribute('aria-invalid');
    }
    const tgt = Math.min(Math.max(raw, 0), 90);
    const { rows, best } = C.calcAllReverse(settings, p, tgt);
    currentReverse = { product: p, target: tgt, rows, best };
    $('reverseTbody').innerHTML = rows.map(r => reverseRowHtml(r, best)).join('');
    const okN = rows.filter(r => r.feasible).length;
    const sub = $('reverseSub');
    if (sub) {
      if (!(tgt > 0)) {
        sub.textContent = (p.name || '상품') + ' · 목표 순이익률을 입력하면 8개국 적정 판매가를 실시간으로 역산합니다 (0% = 손익분기 판매가).';
      } else {
        sub.textContent = (p.name || '상품') + ' · 목표 순이익률 ' + C.fmtNum(tgt, 1) + '% · 반품·손실률 ' + C.fmtNum(p.returnRatePct || 0, 1) + '% · 광고비 ' + C.fmtKRW(p.adCostKrw || 0) + ' 반영 · ' +
          rows.length + '개국 중 ' + okN + '개국 역산 가능' + (best ? ' · 최고 ' + best.country.name + ' ' + C.fmtPct(best.marginPct) + ' (예상 순수익 ' + C.fmtKRW(best.profitKrw) + ')' : ' · 목표 순이익률이 너무 높습니다');
      }
    }
  }

  function bindMargin() {
    PRODUCT_FIELDS.forEach(([id]) => {
      const el = $(id); if (!el) return;
      el.addEventListener('input', renderMargin);
      el.addEventListener('change', renderMargin);
    });
    $('btnLoadDefault').addEventListener('click', () => { setProduct(S.DEFAULT_PRODUCT); renderMargin(); toast('예시 상품을 불러왔습니다'); });
    /* v1.5.0 — 목표 순이익률 실시간 역산 + 「적정 판매가 역산」 버튼 */
    if ($('inNetTarget')) {
      $('inNetTarget').addEventListener('input', renderReverse);
      $('inNetTarget').addEventListener('change', renderReverse);
    }
    if ($('btnReverseCalc')) $('btnReverseCalc').addEventListener('click', () => {
      renderReverse();
      const rr = currentReverse;
      if (!rr) return;
      const okN = rr.rows.filter(r => r.feasible).length;
      if (!okN) { toast('목표 순이익률로 역산할 수 있는 국가가 없습니다 — 수수료·반품률 대비 목표가 너무 높습니다', 3600); return; }
      toast('목표 순이익률 ' + C.fmtNum(rr.target, 1) + '% 기준 8개국 중 ' + okN + '개국 적정 판매가를 역산했습니다' + (rr.best ? ' · 최고 ' + rr.best.country.name + ' ' + C.fmtPct(rr.best.marginPct) : ''), 3600);
      const card = $('reverseCard');
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  /* ───────── CSV ───────── */
  function updateCsvStatus(extra) {
    const el = $('csvStatus');
    let msg;
    if (batch && batch.products.length) {
      msg = '업로드 파일: ' + batch.fileName + ' · 상품 ' + batch.products.length + '건 · 내보내기 대상: 일괄 상품 ' + batch.products.length + '건';
    } else {
      msg = '업로드된 파일 없음 · 내보내기 대상: 현재 상품 1건';
    }
    if (batch && batch.errors && batch.errors.length) msg += ' · 건너뜀 ' + batch.errors.length + '행(' + batch.errors[0] + ')';
    if (extra) msg += ' · ' + extra;
    el.textContent = msg;
  }
  function renderBatch() {
    const wrap = $('batchWrap');
    if (!batch || !batch.products.length) { wrap.hidden = true; updateCsvStatus(); return; }
    wrap.hidden = false;
    $('batchThead').innerHTML = '<tr><th>상품명</th><th>원가</th><th>무게</th>' +
      S.COUNTRIES.map(c => '<th title="' + c.name + '">' + c.flag + ' ' + c.code + '</th>').join('') + '</tr>';
    $('batchTbody').innerHTML = batch.products.map(p => {
      const cal = C.calcAll(settings, p);
      const bestCode = cal.best ? cal.best.code : null;
      return '<tr><td class="b-name"><strong>' + esc(p.name) + '</strong><small>' + C.fmtKRW(p.costKrw) + ' · ' + C.fmtNum(p.weightG) + 'g · 목표 ' + C.fmtNum(p.targetMarginPct, 1) + '%</small></td>' +
        '<td class="num">' + C.fmtKRW(p.costKrw) + '</td><td class="num">' + C.fmtNum(p.weightG) + 'g</td>' +
        cal.rows.map(r => '<td class="num b-cell' + (r.code === bestCode ? ' is-best' : '') + '">' +
          '<span class="b-margin">' + (r.feasible ? C.fmtPct(r.marginPct) : '—') + '</span>' +
          '<small>' + (r.feasible ? C.fmtKRW(r.profitKrw) : '') + '</small></td>').join('') + '</tr>';
    }).join('');
    $('csvStatus').textContent = '업로드 파일: ' + batch.fileName + ' · 상품 ' + batch.products.length + '건 · 셀 강조 = 국가별 최고 마진' +
      (batch.errors && batch.errors.length ? ' · 건너뜀 ' + batch.errors.length + '행(' + batch.errors[0] + ')' : '');
  }
  function bindCsv() {
    $('btnSampleCsv').addEventListener('click', () => {
      C.downloadText('shopeemate-sample-products.csv', C.sampleCsv(), 'text/csv');
      toast('샘플 CSV를 다운로드했습니다 (예시 상품 3개 · UTF-8 BOM)');
    });
    $('csvFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      S.xlsx.readFileAsCsv(file).then((text) => {
        const parsed = C.productsFromCsv(text);
        if (!parsed.products.length) {
          batch = null; renderBatch();
          toast('파일에서 유효한 상품을 찾지 못했습니다: ' + (parsed.errors[0] || ''), 3400);
          return;
        }
        batch = { fileName: file.name, products: parsed.products, errors: parsed.errors };
        renderBatch();
        toast(file.name + ' — ' + parsed.products.length + '개 상품을 일괄 계산했습니다' + (parsed.errors.length ? ' (건너뜀 ' + parsed.errors.length + '행)' : ''));
      }).catch((err) => {
        toast('파일을 읽지 못했습니다: ' + (err && err.message ? err.message : err) + ' — CSV(UTF-8)로 다시 시도해 주세요', 4000);
      });
      e.target.value = '';
    });
    const productsForExport = () => ((batch && batch.products.length) ? batch.products : [readProduct()]);
    $('btnExportCsv').addEventListener('click', () => {
      const products = productsForExport();
      const rows = C.exportRows(products, settings);
      C.downloadText('shopeemate-shopee-reference-v' + S.VERSION + '.csv', C.toCsv(rows), 'text/csv');
      toast('쇼피 참고용 CSV를 내보냈습니다 (' + products.length + '개 상품 × 8개국)');
    });
    const xlsxBtn = $('btnExportXlsx');
    if (xlsxBtn) {
      xlsxBtn.addEventListener('click', async () => {
        const products = productsForExport();
        const old = xlsxBtn.textContent;
        xlsxBtn.disabled = true; xlsxBtn.textContent = '엑셀 생성 중…';
        try {
          const res = await S.xlsx.exportMargin(products, settings);
          toast('쇼피 참고용 엑셀(.xlsx)을 내보냈습니다 — ' + res.products + '개 상품 × 8개국 = ' + res.rows + '행 · 시트: ' + res.sheets.join(', '), 3600);
        } catch (err) {
          const rows = C.exportRows(products, settings);
          C.downloadText('shopeemate-shopee-reference-v' + S.VERSION + '.csv', C.toCsv(rows), 'text/csv');
          toast('엑셀 파일 생성에 실패해 CSV로 대신 저장했습니다 — ' + (err && err.message ? err.message : err), 4400);
        } finally {
          xlsxBtn.disabled = false; xlsxBtn.textContent = old;
        }
      });
    }
    updateCsvStatus();
  }

  /* ───────── AI 현지화 ───────── */
  function populateLocForm() {
    const sel = $('locCategory');
    sel.innerHTML = Object.keys(S.L10N.CATEGORIES).map(k => '<option value="' + k + '">' + S.L10N.CATEGORIES[k].ko + '</option>').join('');
    sel.value = 'food';
    const wrap = $('locCountries');
    wrap.innerHTML = S.COUNTRIES.map(c =>
      '<label class="chip"><input type="checkbox" value="' + c.code + '"' + (['SG', 'VN', 'TH', 'TW'].includes(c.code) ? ' checked' : '') + '><span>' + c.flag + ' ' + c.name + '</span></label>'
    ).join('');
  }
  function selectedCountries() {
    return $$('#locCountries input[type=checkbox]:checked').map(i => i.value);
  }
  function applyLocSample(idx) {
    const s = S.L10N.SAMPLES[idx]; if (!s) return;
    $('locName').value = s.name; $('locCategory').value = s.category; $('locFeatures').value = s.features;
  }
  function updateModeUI() {
    const dot = $('modeDot'), txt = $('modeText'), badge = $('locModeBadge');
    const qTxt = (S.ai && S.ai.quotaText) ? S.ai.quotaText() : '';
    const hasKey = !!gemini.key;
    if (dot) dot.classList.toggle('is-gemini', true);
    if (hasKey) {
      txt.textContent = 'AI 생성 모드: 내 Gemini API 키(BYO) 우선 · 모델 ' + gemini.model + ' · 실패 시 내장 AI → 템플릿 자동 대체';
      if (badge) badge.textContent = '내 Gemini 키 모드 (BYO)';
    } else {
      txt.textContent = 'AI 생성 모드: 내장 AI (키리스 · 별도 API 키 불필요)' + (qTxt ? ' · ' + qTxt : ' · 하루 30회');
      if (badge) badge.textContent = '내장 AI (키리스)';
    }
    const ks = $('keyState');
    if (ks) ks.textContent = hasKey ? ('저장된 키 있음 · ' + gemini.key.slice(0, 4) + '••••' + gemini.key.slice(-4)) : '저장된 키 없음 (내장 AI 사용) · 선택 입력';
    const bdot = $('bulkModeDot'), btxt = $('bulkModeText');
    if (bdot && btxt) {
      bdot.classList.toggle('is-gemini', true);
      if (hasKey) {
        btxt.textContent = 'AI 생성 모드: 내 Gemini API 키(BYO) 우선 · 모델 ' + gemini.model + ' · 실패 시 내장 AI → 템플릿 자동 대체';
      } else {
        btxt.textContent = 'AI 생성 모드: 내장 AI (키리스 · 별도 API 키 불필요)' + (qTxt ? ' · ' + qTxt : ' · 하루 30회') + ' · 실패 시 템플릿 자동 대체';
      }
    }
  }

  function renderLocResults(results, mode, input) {
    const wrap = $('locResults');
    locResults = {};
    if (input) lastLocInput = input;
    if (!results.length) {
      wrap.innerHTML = '<div class="empty"><strong>선택한 국가가 없습니다.</strong><p>타깃 국가를 1개 이상 선택하세요.</p></div>';
      if (S.copyguard && S.copyguard.clearCompare) S.copyguard.clearCompare();
      return;
    }
    const guard = (S.copyguard && S.copyguard.scan) ? S.copyguard : null;
    let totalWarn = 0;
    wrap.innerHTML = results.map(r => {
      locResults[r.code] = r;
      /* v1.5.0 — 과장·허위 효능 표현 자동 검출 (원본에 없던 표현만 경고) */
      const warn = guard ? guard.scan(lastLocInput || {}, r) : [];
      r.warnings = warn;
      totalWarn += warn.length;
      const srcPill = r.source === 'gemini'
        ? '<span class="pill pill-blue">내 Gemini 키 생성' + (r.model ? ' · ' + esc(r.model) : '') + '</span>'
        : (r.source === 'proxy'
          ? '<span class="pill pill-blue">내장 AI 생성' + (r.model ? ' · ' + esc(r.model) : '') + '</span>'
          : '<span class="pill pill-gray">템플릿 즉시 생성</span>');
      const warnPill = warn.length
        ? '<span class="pill pill-warn" title="원본(한국어 입력)에 없던 과장·허위 효능 표현이 감지되었습니다">⚠ 주의 표현 ' + warn.length + '</span>'
        : '';
      const warnBlock = warn.length
        ? '<div class="hype-box"><strong>⚠ 과장·허위 효능 주의 표현 (' + warn.length + ')</strong><div class="hype-list">' +
            warn.map(w => '<span class="hype-chip" title="' + esc(w.reason) + '">' + esc(w.label) + ' · ' + esc(w.reason) + ' <em>' + esc(w.matched) + '</em></span>').join('') +
          '</div><p class="hype-note">원본(한국어 입력)에는 없는데 AI 생성문에 새로 들어간 표현입니다 — ' + esc(warn.map(w => w.where.join('/')).join(', ')) + '. 게시 전에 사실과 맞는지 확인하고 필요하면 빼 주세요.</p></div>'
        : '';
      const stat = r.source === 'template' && r.stats
        ? '<p class="loc-note">템플릿 매칭: 소구점 ' + r.stats.matchedLines + '/' + r.stats.totalLines + '줄' + (r.stats.matchedNoun ? ' · 상품명 사전 매칭' : ' · 상품명은 카테고리 기본 명칭 사용') +
          (r.stats.matchedLines < r.stats.totalLines ? ' — 사전에 없는 문장은 내장 AI·Gemini 모드에서 정확히 번역됩니다.' : ' (키워드 사전 기준)') + '</p>'
        : (r.source === 'gemini'
          ? '<p class="loc-note">내 Gemini API 키(BYO)로 생성 · 브라우저에서 Google Gemini API 직접 호출</p>'
          : (r.source === 'proxy' ? '<p class="loc-note">내장 AI(키리스)로 생성 · Cloudflare Workers 중계를 거쳐 Google Gemini API 호출 · 별도 API 키 불필요</p>' : ''));
      return '<article class="loc-card" data-code="' + r.code + '">' +
        '<header class="loc-head"><div class="loc-title"><span class="flag">' + r.flag + '</span><strong>' + r.name + '</strong><span class="loc-lang">' + esc(r.langLabel) + '</span></div>' +
        '<div class="loc-tools">' + srcPill + warnPill + '<button class="btn btn-outline btn-xs" data-copy-all="' + r.code + '" type="button">📋 전체 복사</button></div></header>' +
        warnBlock +
        '<div class="loc-block"><div class="loc-label"><span>SEO 상품명</span><button class="copy-btn" data-copy="' + r.code + '|seo" type="button">📋 복사</button></div><p class="loc-seo">' + esc(r.seoTitle) + '</p></div>' +
        '<div class="loc-block"><div class="loc-label"><span>핵심 포인트 5줄</span><button class="copy-btn" data-copy="' + r.code + '|points" type="button">📋 복사</button></div><ul class="loc-points">' + r.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul></div>' +
        '<div class="loc-block"><div class="loc-label"><span>상세 설명</span><button class="copy-btn" data-copy="' + r.code + '|desc" type="button">📋 복사</button></div><p class="loc-desc">' + esc(r.description) + '</p></div>' +
        '<div class="loc-block"><div class="loc-label"><span>해시태그</span><button class="copy-btn" data-copy="' + r.code + '|tags" type="button">📋 복사</button></div><div class="loc-tags">' + r.hashtags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div></div>' +
        stat + '</article>';
    }).join('');
    /* v1.5.0 — 원본 vs AI 생성 비교 패널 + 주의 표현 요약 */
    if (guard && guard.renderCompare) guard.renderCompare(lastLocInput || {}, results, totalWarn);
  }

  function locTextFor(code, field) {
    const r = locResults[code]; if (!r) return '';
    if (field === 'seo') return r.seoTitle;
    if (field === 'points') return r.points.map((p, i) => (i + 1) + '. ' + p).join('\n');
    if (field === 'desc') return r.description;
    if (field === 'tags') return r.hashtags.join(' ');
    if (field === 'all') return '[SEO 상품명]\n' + r.seoTitle + '\n\n[핵심 포인트]\n' + r.points.map((p, i) => (i + 1) + '. ' + p).join('\n') + '\n\n[상세 설명]\n' + r.description + '\n\n[해시태그]\n' + r.hashtags.join(' ');
    return '';
  }

  async function runLocalize() {
    const codes = selectedCountries();
    const errBox = $('locError');
    errBox.hidden = true; errBox.textContent = ''; errBox.className = 'error-box';
    if (!codes.length) { toast('타깃 국가를 1개 이상 선택하세요'); return; }
    const input = { name: $('locName').value.trim(), category: $('locCategory').value, features: $('locFeatures').value };
    if (!input.name) { toast('한국어 상품명을 입력하세요'); $('locName').focus(); return; }
    const btn = $('btnLocalize');
    const oldLabel = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> AI가 카피를 생성 중…';
    $('locSub').textContent = codes.length + '개국 현지화 카피를 생성하고 있어요…';
    try {
      const out = await S.ai.generate(input, codes);
      renderLocResults(out.results, out.engine, input);
      updateModeUI();
      const labels = { byo: '내 Gemini 키(BYO) 생성', proxy: '내장 AI 생성', template: '템플릿 생성' };
      const model = out.model ? ' · ' + out.model : '';
      const tplN = out.results.filter(r => r.source === 'template').length;
      const msg = ((out.byoError ? '내 Gemini 키 오류: ' + out.byoError + '\n' : '') + (out.note || '')).trim();
      if (out.engine === 'template') {
        errBox.hidden = false;
        errBox.innerHTML = '<strong>내장 AI를 잠시 사용할 수 없어 템플릿으로 대체했습니다</strong><pre>' + esc(out.note || '') + '</pre><span>템플릿 결과도 복사해 바로 사용할 수 있습니다. 잠시 후 다시 시도하거나 ⚙ 설정 → 고급 설정에서 내 Gemini API 키를 연결해 주세요.</span>';
        $('locSub').textContent = codes.length + '개국 · 내장 AI 실패 → 템플릿 결과로 대체';
        $('locModeBadge').textContent = '템플릿 즉시 생성 (대체)';
        toast(codes.length + '개국 현지화 카피를 템플릿으로 생성했습니다', 3200);
      } else {
        if (msg) {
          errBox.hidden = false;
          errBox.className = 'error-box is-soft';
          errBox.innerHTML = '<strong>일부 알림 — 결과는 정상 생성했습니다</strong><pre>' + esc(msg) + '</pre><span>카피는 ' + esc(S.ai.engineLabel(out.engine)) + ' 결과를 표시합니다.</span>';
        }
        $('locSub').textContent = codes.length + '개국 · ' + labels[out.engine] + model + ' 완료' + (tplN ? ' · 템플릿 ' + tplN + '개국' : '');
        $('locModeBadge').textContent = out.engine === 'byo' ? '내 Gemini 키 모드 (BYO)' : '내장 AI (키리스)';
        toast(codes.length + '개국 현지화 카피를 생성했습니다 (' + S.ai.engineLabel(out.engine) + ')');
      }
    } catch (err) {
      const results = S.localize.generateTemplates(input, codes);
      renderLocResults(results, 'template', input);
      errBox.hidden = false;
      errBox.innerHTML = '<strong>현지화 생성 중 오류</strong><pre>' + esc(err && err.message ? err.message : String(err)) + '</pre><span>템플릿 결과로 대체했습니다.</span>';
      $('locSub').textContent = codes.length + '개국 · 오류 → 템플릿 결과로 대체';
      $('locModeBadge').textContent = '템플릿 즉시 생성 (대체)';
    } finally {
      btn.disabled = false; btn.innerHTML = oldLabel;
    }
  }

  function bindLocalize() {
    populateLocForm();
    $('btnLocalize').addEventListener('click', runLocalize);
    $$('[data-loc-sample]').forEach(b => b.addEventListener('click', () => { applyLocSample(Number(b.getAttribute('data-loc-sample'))); toast('예시 입력을 채웠습니다'); }));
    $('btnSelectAllCountries').addEventListener('click', () => { $$('#locCountries input').forEach(i => { i.checked = true; }); });
    $('btnSelectMainCountries').addEventListener('click', () => { $$('#locCountries input').forEach(i => { i.checked = ['SG', 'VN', 'TH', 'TW'].includes(i.value); }); });
    $('btnGeminiSettings').addEventListener('click', () => openSettingsModal({ advanced: true }));

    $('locResults').addEventListener('click', async (e) => {
      const allBtn = e.target.closest('[data-copy-all]');
      const oneBtn = e.target.closest('[data-copy]');
      if (allBtn) {
        const code = allBtn.getAttribute('data-copy-all');
        const ok = await copyText(locTextFor(code, 'all'));
        toast(ok ? '전체 카피를 복사했습니다 ✓' : '복사에 실패했습니다 — 직접 선택해 복사하세요');
        return;
      }
      if (oneBtn) {
        const [code, field] = oneBtn.getAttribute('data-copy').split('|');
        const ok = await copyText(locTextFor(code, field));
        const label = oneBtn.textContent;
        oneBtn.textContent = ok ? '✓ 복사됨' : '복사 실패';
        setTimeout(() => { oneBtn.textContent = label; }, 1400);
        toast(ok ? '복사되었습니다 ✓' : '복사에 실패했습니다');
      }
    });
  }

  /* ───────── 숏폼·썸네일 ───────── */
  function creativeData() {
    return {
      headline: $('crHeadline').value, sub: $('crSub').value,
      price: $('crPrice').value, badge: $('crBadge').value
    };
  }
  function renderCreative() {
    if (!S.creative || !S.creative.state.sampleImgs) return;
    const data = creativeData();
    S.creative.renderAll(data);
    const mc = $('cvMotion');
    if (mc && S.creative.drawMotionFrame) {
      const durLabel = (Number($('crDuration') ? $('crDuration').value : 10) === 5) ? '5초' : '10초';
      S.creative.drawMotionFrame(mc, 0.92, Object.assign({ durationLabel: durLabel }, data));
    }
  }
  function bindCreative() {
    const rerender = () => renderCreative();
    ['crHeadline', 'crPrice', 'crBadge', 'crSub'].forEach(id => {
      const el = $(id); if (el) { el.addEventListener('input', rerender); el.addEventListener('change', rerender); }
    });
    if ($('crDuration')) $('crDuration').addEventListener('change', () => {
      const dur = Number($('crDuration').value) === 5 ? 5 : 10;
      const b = $('btnRenderVideo'); if (b) b.textContent = '🎬 ' + dur + '초 모션 영상 미리보기/저장 (.webm)';
      renderCreative();
    });
    $$('.sample-img-btn').forEach(b => b.addEventListener('click', () => {
      $$('.sample-img-btn').forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      const idx = Number(b.getAttribute('data-sample-img'));
      S.creative.setSample(idx);
      $('creativeFileName').textContent = '샘플 그래픽: ' + S.creative.SAMPLES[idx].label;
      /* v1.4.1 — 같은 사진 상태를 반자동 3종 변형 생성기와 공유 */
      if (S.bulk && S.bulk.adoptSampleFromCreative) S.bulk.adoptSampleFromCreative(idx);
      renderCreative();
    }));
    $('creativeFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      S.creative.setImageFromFile(file).then((im) => {
        $$('.sample-img-btn').forEach(x => x.classList.remove('is-active'));
        $('creativeFileName').textContent = '업로드: ' + file.name;
        /* v1.4.1 — 숏폼·썸네일 탭에서 올린 사진도 3종 변형 생성기와 공유 */
        if (S.bulk && S.bulk.adoptPhotoFromCreative && im) {
          const kb = file.size >= 1024 * 1024 ? (file.size / 1024 / 1024).toFixed(1) + 'MB' : Math.max(1, Math.round(file.size / 1024)) + 'KB';
          S.bulk.adoptPhotoFromCreative(im, {
            fileName: file.name,
            fileMetaBase: (im.naturalWidth || im.width) + ' × ' + (im.naturalHeight || im.height) + 'px · ' + kb,
            fit: S.creative.state.fit
          });
        }
        renderCreative(); toast('업로드한 사진으로 카드를 그렸습니다');
      }).catch(err => toast(err.message || '이미지를 읽지 못했습니다'));
      e.target.value = '';
    });
    $('btnRenderCreative').addEventListener('click', () => { renderCreative(); toast('미리보기를 다시 그렸습니다'); });
    $('btnDlSquare').addEventListener('click', async () => { await S.creative.downloadPng($('cvSquare'), 'shopeemate-thumbnail-1x1-v' + S.VERSION + '.png'); toast('1:1 썸네일 PNG를 저장했습니다'); });
    $('btnDlTall').addEventListener('click', async () => { await S.creative.downloadPng($('cvTall'), 'shopeemate-shortcard-9x16-v' + S.VERSION + '.png'); toast('9:16 숏폼 카드 PNG를 저장했습니다'); });

    /* 10초 모션 영상 미리보기/저장 (.webm · Canvas + MediaRecorder) */
    let motionBlob = null, motionUrl = null;
    const btnVideo = $('btnRenderVideo');
    if (btnVideo) {
      btnVideo.addEventListener('click', async () => {
        const status = $('motionStatus');
        if (!S.creative.isMotionSupported()) {
          if (status) { status.hidden = false; status.textContent = '⚠️ 이 브라우저에서는 MediaRecorder 영상 녹화를 지원하지 않아 .webm 저장을 사용할 수 없습니다. 최신 Chrome/Edge에서 다시 시도해 주세요. (1:1 · 9:16 PNG 저장은 정상 동작)'; }
          toast('이 브라우저는 MediaRecorder(.webm)를 지원하지 않습니다 — PNG 저장은 정상 사용할 수 있습니다', 3200);
          return;
        }
        const dur = Number($('crDuration') ? $('crDuration').value : 10) === 5 ? 5 : 10;
        const canvas = $('cvMotion');
        if (!canvas) return;
        const oldLabel = btnVideo.textContent;
        btnVideo.disabled = true;
        if ($('btnDlWebm')) $('btnDlWebm').disabled = true;
        if ($('motionPreview')) $('motionPreview').hidden = true;
        if (status) { status.hidden = false; status.textContent = '🎬 ' + dur + '초 모션 영상을 브라우저에서 녹화 중…'; }
        try {
          const res = await S.creative.recordMotionVideo(canvas, creativeData(), dur, (t) => {
            if (status) status.textContent = '🎬 모션 영상 녹화 중… ' + Math.round(t * 100) + '% (' + dur + '초 중 ' + (t * dur).toFixed(1) + '초)';
          });
          if (motionUrl) { try { URL.revokeObjectURL(motionUrl); } catch (e) { /* ignore */ } }
          motionBlob = res.blob;
          motionUrl = URL.createObjectURL(res.blob);
          const v = $('motionPreview');
          if (v) { v.src = motionUrl; v.hidden = false; v.muted = true; v.loop = true; try { const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* ignore */ } }
          if ($('btnDlWebm')) $('btnDlWebm').disabled = false;
          btnVideo.dataset.lastDuration = String(dur);
          if (status) status.textContent = '✅ ' + dur + '초 모션 영상(.webm)이 생성되었습니다 (' + Math.round(res.blob.size / 1024) + 'KB) — 위 영상에서 미리보기 재생, 아래 「.webm 저장」 버튼으로 다운로드하세요. (Canvas + MediaRecorder · API 비용 0원)';
          toast(dur + '초 모션 영상(.webm)을 생성했습니다');
        } catch (err) {
          if (status) status.textContent = '⚠️ 영상 생성 중 오류가 발생했습니다: ' + (err && err.message ? err.message : String(err)) + ' — 1:1 · 9:16 PNG 저장은 정상 동작합니다.';
          toast('영상 생성에 실패했습니다 — PNG 저장은 정상 동작합니다', 3000);
        } finally {
          btnVideo.disabled = false;
          btnVideo.textContent = oldLabel;
        }
      });
    }
    if ($('btnDlWebm')) {
      $('btnDlWebm').addEventListener('click', () => {
        if (!motionBlob) { toast('먼저 모션 영상을 생성하세요'); return; }
        const dur = btnVideo && btnVideo.dataset.lastDuration ? btnVideo.dataset.lastDuration : '10';
        const url = motionUrl || URL.createObjectURL(motionBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'shopeemate-promo-' + dur + 's-v' + S.VERSION + '.webm';
        document.body.appendChild(a); a.click();
        setTimeout(() => a.remove(), 1500);
        toast('.webm 모션 영상을 저장했습니다 (' + dur + '초)');
      });
    }

    S.creative.initSamples().then(renderCreative).catch(() => {});
  }

  /* ───────── 요금제 (v1.2.1 — 월간/연간 토글 + BUSINESS) ───────── */
  let rocketGradSeq = 0; /* v1.2.1 — 요금제 섹션·모달 중복 렌더 시 SVG gradient id 고유화 */
  function rocketSvg() {
    const gid = 'bizRocketG' + (++rocketGradSeq);
    return '<svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">' +
    '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDBA74"/><stop offset="1" stop-color="#EA580C"/></linearGradient></defs>' +
    '<rect width="64" height="64" rx="18" fill="url(#' + gid + ')"/>' +
    '<path d="M32 10c7.6 4.8 11.2 11.6 11.2 20L39 35.2H25L20.8 30C20.8 21.6 24.4 14.8 32 10z" fill="#fff"/>' +
    '<circle cx="32" cy="23.5" r="4.3" fill="#EA580C"/>' +
    '<path d="M20.8 30 13 33.8l5.8 2.4L20.8 30zM43.2 30 51 33.8l-5.8 2.4L43.2 30z" fill="#FFEDD5"/>' +
    '<path d="M27.5 35.2h9l-1.8 5.6h-5.4l-1.8-5.6z" fill="#FED7AA"/>' +
    '<path d="M32 44.5c2.2 3.1 5.8 4.2 8.4 4.2-1.1 4.2-5 6.3-8.4 6.3s-7.3-2.1-8.4-6.3c2.6 0 6.2-.4 8.4-4.2z" fill="#fbbf24"/>' +
    '</svg>';
  }
  function wonComma(n) { return '₩' + Number(n).toLocaleString('en-US'); }
  function planPriceHtml(p, bill) {
    if (!p.monthly) {
      return '<div class="plan-price">0원</div><div class="plan-period">' + p.period + '</div>';
    }
    const yearly = bill === 'yearly';
    const shown = yearly ? p.yearly : p.monthly;
    const strike = yearly ? '<div class="plan-strike">' + wonComma(p.monthly) + '</div>' : '';
    const save = yearly ? '<span class="plan-save">15% 할인 적용!</span>' : '';
    const period = yearly ? '/ 월 (연간 결제 · VAT 별도)' : '/ 월 (월간 결제 · VAT 별도)';
    return strike +
      '<div class="plan-price">' + wonComma(shown) + '</div>' +
      '<div class="plan-period">' + period + '</div>' +
      save;
  }
  function planHtml(p, bill) {
    const cls = 'plan' + (p.id === 'starter' ? ' is-featured' : '') + (p.id === 'business' ? ' is-business' : '');
    const btnCls = (p.id === 'starter' || p.id === 'business') ? 'btn-primary' : 'btn-outline';
    const icon = p.icon === 'rocket'
      ? '<div class="plan-ico ico-svg">' + rocketSvg() + '</div>'
      : '<div class="plan-ico" aria-hidden="true">' + p.icon + '</div>';
    const specs = p.specs
      ? '<div class="plan-specs">' + p.specs.map(([k, v]) => '<div><span>' + k + '</span><strong>' + v + '</strong></div>').join('') + '</div>'
      : '';
    const featTitle = p.featTitle ? '<p class="plan-feat-title">' + p.featTitle + '</p>' : '';
    return '<article class="' + cls + '" data-plan-card="' + p.id + '">' +
      (p.badge ? '<span class="plan-badge">' + p.badge + '</span>' : '') +
      icon +
      '<h3>' + p.name + '</h3>' +
      '<p class="plan-desc">' + p.desc + '</p>' +
      '<div class="plan-price-wrap">' + planPriceHtml(p, bill) + '</div>' +
      specs +
      featTitle +
      '<ul>' + p.features.map(f => '<li>' + f + '</li>').join('') + '</ul>' +
      ((p.soon && p.soon.length)
        ? '<p class="plan-soon-title">2단계 예정</p><ul class="plan-soon-list">' + p.soon.map(f => '<li>' + f + '</li>').join('') + '</ul>'
        : '') +
      '<button class="btn ' + btnCls + ' btn-block" type="button" data-plan="' + p.id + '">' + p.cta + '</button>' +
      '</article>';
  }
  function renderFeatureMatrix() {
    const el = $('featureMatrix');
    if (!el || !S.FEATURE_MATRIX) return;
    const tag = (t) => {
      if (/^지금/.test(t)) return '<span class="mtag mtag-now">' + esc(t) + '</span>';
      if (/2단계/.test(t)) return '<span class="mtag mtag-soon">' + esc(t) + '</span>';
      if (/준비/.test(t)) return '<span class="mtag mtag-prep">' + esc(t) + '</span>';
      return esc(t);
    };
    el.innerHTML = '<div class="matrix-head"><h3>기능 제공 범위 <span>v' + esc(S.VERSION) + ' 기준</span></h3>' +
      '<p>지금 바로 쓸 수 있는 기능과 2단계 예정 기능을 정직하게 구분해 표시합니다.</p></div>' +
      '<div class="table-wrap"><table class="feature-table"><thead><tr><th>기능</th><th>지금 제공</th><th>2단계 예정 · 비고</th></tr></thead><tbody>' +
      S.FEATURE_MATRIX.map(r => '<tr><td><strong>' + esc(r[0]) + '</strong></td><td>' + tag(r[1]) + '</td><td>' + (r[2] ? (/^지금|2단계|준비/.test(r[2]) ? tag(r[2]) : '<span class="mtag mtag-soon">2단계 예정</span> <span class="mtext">' + esc(r[2]) + '</span>') : '<span class="muted">—</span>') + '</td></tr>').join('') +
      '</tbody></table></div>';
  }
  function renderPlans() {
    /* v1.2.1 — 섹션과 모달은 서로 다른 DOM이므로 각각 새 HTML을 생성해 SVG gradient id가 겹치지 않게 함 */
    $('pricingSectionPlans').innerHTML = S.PLANS.map(p => planHtml(p, billing)).join('');
    $('pricingModalPlans').innerHTML = S.PLANS.map(p => planHtml(p, billing)).join('');
    $$('.billing-btn').forEach(b => {
      const on = b.getAttribute('data-billing') === billing;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function bindPricing() {
    $('btnHeroPricing').addEventListener('click', () => openModal('modalPricing'));
    $('btnFooterPricing').addEventListener('click', () => openModal('modalPricing'));
    const inquiry = async () => {
      const ok = await copyText('uuyt556@gmail.com');
      toast(ok ? '도입 문의 이메일 uuyt556@gmail.com 을 복사했습니다 ✓' : '도입 문의: uuyt556@gmail.com', 3200);
    };
    $('btnInquiry').addEventListener('click', inquiry);
    $('btnInquiryModal').addEventListener('click', inquiry);
    /* 월간/연간 토글 + 플랜 버튼 (섹션·모달 공용 이벤트 위임) */
    document.addEventListener('click', (e) => {
      const billBtn = e.target.closest('.billing-btn');
      if (billBtn) {
        const next = billBtn.getAttribute('data-billing') === 'monthly' ? 'monthly' : 'yearly';
        if (next !== billing) {
          billing = next; saveBilling(); renderPlans();
          toast(billing === 'yearly' ? '연간 결제 선택 — 15% 할인 적용 월 요금으로 표시합니다' : '월간 결제 선택 — 월간 정가로 표시합니다');
        }
        return;
      }
      const planBtn = e.target.closest('[data-plan]');
      if (planBtn) {
        const id = planBtn.getAttribute('data-plan');
        if (id === 'free') {
          closeModal('modalPricing'); switchTab('margin');
          const el = $('workspace'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth' });
          toast('FREE 플랜 — 지금 바로 무료로 체험할 수 있습니다');
        } else if (S.billing && S.billing.startPlan) {
          /* v1.4.0 — 유료 플랜: 서버 회원 로그인 확인 → PG 키 설정 시 결제창 / 미설정 시 안내 모달 */
          S.billing.startPlan(id);
        } else {
          toast(planBtn.textContent.trim() + ' — 현재는 결제 없이 모든 기능을 무료로 사용할 수 있습니다 (결제 연동 준비 중 · 도입 문의: uuyt556@gmail.com)', 3200);
        }
      }
    });
  }

  /* ───────── 운영·트렌드 → 마진 탭 연동 ───────── */
  function sendToMargin(product) {
    if (!product) return;
    setProduct({
      name: product.name || '', costKrw: num(product.costKrw), weightG: Math.max(1, num(product.weightG, 1)),
      domesticKrw: num(product.domesticKrw, 3000), packingKrw: num(product.packingKrw, 500),
      targetMarginPct: num(product.targetMarginPct, 20), discountPct: num(product.discountPct, 15)
    });
    switchTab('margin');
    renderMargin();
    const el = $('workspace'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth' });
    toast('마진 계산기로 보냈습니다: ' + (product.name || '상품'));
  }

  /* ───────── 설정 모달 ───────── */
  function buildSettingsTable() {
    $('settingsTbody').innerHTML = S.COUNTRIES.map(c => {
      const st = settings.countries[c.code];
      const manual = settings.fxManual && settings.fxManual[c.code];
      return '<tr data-code="' + c.code + '">' +
        '<td class="set-country"><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong><small>' + c.currency + (manual ? ' · <span class="manual-tag">수동 조정</span>' : '') + '</small></td>' +
        '<td><input type="number" data-field="rate" step="any" min="0" value="' + st.rate + '" aria-label="' + c.name + ' 환율"></td>' +
        '<td><input type="number" data-field="commission" step="0.01" min="0" value="' + st.commission + '" aria-label="' + c.name + ' 판매수수료"></td>' +
        '<td><input type="number" data-field="transaction" step="0.01" min="0" value="' + st.transaction + '" aria-label="' + c.name + ' 거래수수료"></td>' +
        '<td><input type="number" data-field="service" step="0.01" min="0" value="' + st.service + '" aria-label="' + c.name + ' 서비스수수료"></td>' +
        '<td><input type="number" data-field="fixedLocal" step="any" min="0" value="' + st.fixedLocal + '" aria-label="' + c.name + ' 고정비"></td>' +
        '<td><input type="number" data-field="shipOverride" step="any" min="0" value="' + st.shipOverride + '" aria-label="' + c.name + ' 배송비 직접입력"></td>' +
        '</tr>';
    }).join('');
    $('setWithdraw').value = settings.withdraw;
    $('setGeminiKey').value = gemini.key;
    $('setGeminiModel').value = gemini.model;
    updateModeUI();
  }
  function openSettingsModal(opts) {
    buildSettingsTable();
    renderFxUI();
    const adv = $('advancedKeySection');
    if (adv && opts && opts.advanced) adv.open = true;
    openModal('modalSettings');
    if (opts && opts.backup) {
      setTimeout(() => {
        const sec = $('backupSection');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'center' });
      }, 220);
    }
  }
  function fillSettingsDefaults() {
    const def = defaultSettings();
    $$('#settingsTbody tr').forEach(tr => {
      const code = tr.getAttribute('data-code');
      $$('input', tr).forEach(inp => { inp.value = def.countries[code][inp.getAttribute('data-field')]; });
    });
    $('setWithdraw').value = def.withdraw;
  }
  function readSettingsForm() {
    const next = defaultSettings();
    next.withdraw = Math.max(0, num($('setWithdraw').value, S.DEFAULT_WITHDRAW));
    const auto = (S.fx && S.fx.cachedRates) ? (S.fx.cachedRates() || {}) : {};
    $$('#settingsTbody tr').forEach(tr => {
      const code = tr.getAttribute('data-code');
      $$('input', tr).forEach(inp => {
        const f = inp.getAttribute('data-field');
        const v = Number(inp.value);
        next.countries[code][f] = isFinite(v) && v >= 0 ? v : next.countries[code][f];
      });
      if (!(next.countries[code].rate > 0)) next.countries[code].rate = defaultSettings().countries[code].rate;
      /* 실시간 환율과 다른 값으로 직접 고쳤으면 그 국가는 수동 조정으로 표시 → 자동 갱신에서 건너뜀 */
      if (auto[code] && Math.abs(next.countries[code].rate - auto[code]) > 1e-9) next.fxManual[code] = true;
    });
    return next;
  }
  function bindSettings() {
    ['btnSettingsNav', 'btnOpenSettings1', 'btnOpenSettings2', 'btnFooterSettings'].forEach(id => {
      const el = $(id); if (el) el.addEventListener('click', () => openSettingsModal());
    });
    const btnFxManual = $('btnFxManual');
    if (btnFxManual) btnFxManual.addEventListener('click', () => {
      openSettingsModal();
      setTimeout(() => { const inp = document.querySelector('#settingsTbody input[data-field="rate"]'); if (inp) inp.focus(); }, 220);
    });
    const btnFooterBackup = $('btnFooterBackup');
    if (btnFooterBackup) btnFooterBackup.addEventListener('click', () => openSettingsModal({ backup: true }));
    ['btnFxRefresh', 'btnFxRefresh2'].forEach(id => {
      const el = $(id); if (el) el.addEventListener('click', refreshFx);
    });
    $('btnSaveSettings').addEventListener('click', () => {
      settings = readSettingsForm();
      saveSettings();
      const keyVal = $('setGeminiKey').value.trim();
      gemini.key = keyVal;
      gemini.model = ($('setGeminiModel').value.trim() || 'gemini-3.5-flash-lite');
      saveGemini();
      updateModeUI();
      renderMargin();
      renderFxUI();
      closeModal('modalSettings');
      const mc = manualCount();
      toast('설정이 저장되었습니다 (이 브라우저에만 보관)' + (mc ? ' · 수동 조정 ' + mc + '개국' : ''));
    });
    $('btnResetDefault').addEventListener('click', () => { fillSettingsDefaults(); toast('기본값을 입력칸에 불러왔습니다. 저장을 누르면 적용됩니다'); });
    $('btnClearKey').addEventListener('click', () => {
      $('setGeminiKey').value = '';
      gemini.key = ''; saveGemini(); updateModeUI();
      toast('Gemini API 키를 삭제했습니다');
    });
    $('sourcesList').innerHTML = S.SOURCES.map(s => '<li>' + esc(s) + '</li>').join('');
  }

  /* ───────── 로고 클릭 → 맨 위로 (v1.2.1) ───────── */
  /* #top이 sticky 헤더 자신이라 기본 앵커 이동으로는 스크롤되지 않으므로 직접 scrollTo */
  function bindBrandTop() {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a.brand[href="#top"]');
      if (!a) return;
      e.preventDefault();
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      try { if (history.replaceState) history.replaceState(null, '', location.pathname + location.search); } catch (err) { /* ignore */ }
    });
  }

  /* ───────── 모바일 내비 메뉴 (v1.2.1, ≤960px) ───────── */
  function bindMobileNav() {
    const btn = $('btnNavMenu');
    const nav = $('mobileNav');
    if (!btn || !nav) return;
    const scrim = $('sideScrim');
    const sideClose = $('btnSideClose');
    const setOpen = (open) => {
      nav.hidden = !open;
      document.body.classList.toggle('sidebar-open', open);
      if (scrim) scrim.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      btn.textContent = open ? '✕' : '≡';
    };
    const close = () => { if (!nav.hidden) setOpen(false); };
    btn.addEventListener('click', () => setOpen(nav.hidden));
    if (scrim) scrim.addEventListener('click', close);
    if (sideClose) sideClose.addEventListener('click', close);
    nav.addEventListener('click', (e) => {
      if (e.target.closest('#btnNavSettings')) { close(); openSettingsModal(); return; }
      if (e.target.closest('button')) close();
    });
    document.addEventListener('click', (e) => {
      if (nav.hidden) return;
      if (e.target.closest('#mobileNav') || e.target.closest('#btnNavMenu')) return;
      close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !nav.hidden) { close(); btn.focus(); }
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 980) close(); });
  }

  /* ───────── 초기화 ───────── */
  function init() {
    settings = loadSettings();
    gemini = loadGemini();
    billing = loadBilling();
    restoreInputs();
    bindTabs(); bindSubtabs(); bindModal(); bindMargin(); bindCsv(); bindLocalize(); bindCreative(); bindPricing(); bindSettings(); bindBrandTop(); bindMobileNav();
    if (S.bulk) S.bulk.init();
    if (S.sourcing) S.sourcing.init();   /* v1.5.0 — URL 목록 · 통합 빠른 검색 · 수익성 필터 */
    if (S.copyguard) S.copyguard.init();  /* v1.5.0 — 원본 vs AI 비교 · 과장 표현 검출 · 설명 템플릿 */
    if (S.options) S.options.init();      /* v1.5.0 — 상품 옵션 자동 변환기 */
    if (S.preflight) S.preflight.init();  /* v1.5.0 — 등록 전 자동 검수 */
    if (S.diffcheck) S.diffcheck.init();  /* v1.5.0 — 가격·품절 변동 비교 */
    renderPlans();
    renderFeatureMatrix();
    renderMargin();
    updateModeUI();
    if (S.ops) S.ops.init();
    if (S.billing) S.billing.init(); /* v1.4.0 — 서버 회원 세션·결제 설정(config)·결제 모달 바인딩 */
    /* 실시간 환율 (v1.3.0): 캐시 즉시 반영 → 오래됐으면 백그라운드 갱신 → 실패 시 기존/기본 환율 유지 */
    if (S.fx) {
      window.addEventListener('sm:fxchange', onFxChange);
      const cached = S.fx.cachedRates();
      if (cached) applyFxRates(cached, { clearManual: false });
      fxInfo = S.fx.info();
      renderFxUI();
      S.fx.init().then(info => { if (info) { fxInfo = info; renderFxUI(); } }).catch(() => {});
    }
    /* v1.6.0 — 첫 화면은 전체화면 분할 대시보드 (공개) */
    showView('dashboard', { keepScroll: true });
    watchGate();
  }

  S.app = {
    switchTab, switchSubtab, showView, renderMargin, renderCreative, openModal, closeModal, toast, copyText, sendToMargin,
    renderLocResults, renderReverse,
    getState: () => ({ settings, gemini, current, batch, billing, reverse: currentReverse, lastLocInput }),
    getView: () => ({ view: currentView, tab: currentTab }),
    openSettings: openSettingsModal,
    updateModeUI, renderFxUI, refreshFx, applyFxRates,
    getFxInfo: () => fxInfo
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
