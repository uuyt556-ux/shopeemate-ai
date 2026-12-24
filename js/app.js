/* 쇼피메이트 AI v1.2.4 — 앱 로직 (탭, 마진 계산기, CSV, 현지화, 크리에이터, 설정, 모달, 대량 소싱, 운영·트렌드 연동) */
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
    return { withdraw: S.DEFAULT_WITHDRAW, countries };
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
      return out;
    } catch (e) { return def; }
  }
  function saveSettings() {
    try { localStorage.setItem(S.SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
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

  /* ───────── 탭 ───────── */
  function switchTab(name) {
    const tabs = $$('.tab-btn');
    if (!tabs.some(t => t.dataset.tab === name)) return;
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      const panel = $('panel-' + t.dataset.tab);
      if (panel) { panel.hidden = !on; panel.classList.toggle('is-active', on); }
    });
    if (name === 'creative') renderCreative();
    if (name === 'bulk' && S.bulk) S.bulk.onShow();
    if (name === 'ops' && S.ops) S.ops.onShow();
  }
  function bindTabs() {
    $$('.tab-btn').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));
    $$('[data-tab-link]').forEach(a => a.addEventListener('click', () => switchTab(a.getAttribute('data-tab-link'))));
  }

  /* ───────── 마진 계산기 ───────── */
  const PRODUCT_FIELDS = [
    ['inName', 'name', 'text'], ['inCost', 'costKrw', 'num'], ['inWeight', 'weightG', 'num'],
    ['inDomestic', 'domesticKrw', 'num'], ['inPacking', 'packingKrw', 'num'],
    ['inMargin', 'targetMarginPct', 'num'], ['inDiscount', 'discountPct', 'num']
  ];
  function readProduct() {
    const p = {
      name: $('inName').value.trim(),
      costKrw: num($('inCost').value), weightG: num($('inWeight').value),
      domesticKrw: num($('inDomestic').value), packingKrw: num($('inPacking').value),
      targetMarginPct: num($('inMargin').value), discountPct: num($('inDiscount').value)
    };
    return p;
  }
  function setProduct(p) {
    $('inName').value = p.name; $('inCost').value = p.costKrw; $('inWeight').value = p.weightG;
    $('inDomestic').value = p.domesticKrw; $('inPacking').value = p.packingKrw;
    $('inMargin').value = p.targetMarginPct; $('inDiscount').value = p.discountPct;
  }
  function saveInputs() {
    try { localStorage.setItem(S.INPUTS_KEY, JSON.stringify(readProduct())); } catch (e) { /* ignore */ }
  }
  function restoreInputs() {
    try {
      const raw = localStorage.getItem(S.INPUTS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p.name === 'string' && isFinite(Number(p.costKrw))) setProduct({
        name: p.name, costKrw: Number(p.costKrw) || 0, weightG: Number(p.weightG) || 1,
        domesticKrw: Number(p.domesticKrw) || 0, packingKrw: Number(p.packingKrw) || 0,
        targetMarginPct: Number(p.targetMarginPct) || 0, discountPct: Number(p.discountPct) || 0
      });
    } catch (e) { /* ignore */ }
  }

  function marginRowHtml(r, best) {
    const c = r.country;
    const isBest = best && best.code === r.code;
    const neg = r.profitKrw < 0;
    const tip = 'SLS 배송비 ' + C.fmtKRW(r.shipKrw) + ' · 고정비 ' + C.fmtKRW(r.fixedKrw) + ' · 수수료율 ' + (r.feeRate * 100).toFixed(2) + '% (인출 ' + (r.withdraw * 100).toFixed(1) + '% 별도) · 적용 환율 ' + C.fmtNum(r.rate, r.rate < 1 ? 5 : 2) + '원';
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

  function renderMargin() {
    const p = readProduct();
    if (current && current.product && p.weightG <= 0) p.weightG = 1;
    const { rows, best } = C.calcAll(settings, p);
    current = { product: p, rows, best };
    $('marginTbody').innerHTML = rows.map(r => marginRowHtml(r, best)).join('');
    $('countryCards').innerHTML = rows.map(r => marginCardHtml(r, best)).join('');
    if (best) {
      $('bestBadge').textContent = '🏆 ' + best.country.name + ' ' + C.fmtPct(best.marginPct) + ' · 순수익 ' + C.fmtKRW(best.profitKrw);
    } else {
      $('bestBadge').textContent = '목표 마진 달성 불가';
    }
    $('resultSub').textContent = (p.name || '상품') + ' · 원가 ' + C.fmtKRW(p.costKrw) + ' · 무게 ' + C.fmtNum(p.weightG) + 'g · 목표 마진 ' + C.fmtNum(p.targetMarginPct, 1) + '% · 할인 ' + C.fmtNum(p.discountPct, 1) + '%';
    saveInputs();
    if (batch) renderBatch();
  }

  function bindMargin() {
    PRODUCT_FIELDS.forEach(([id]) => {
      const el = $(id); if (!el) return;
      el.addEventListener('input', renderMargin);
      el.addEventListener('change', renderMargin);
    });
    $('btnLoadDefault').addEventListener('click', () => { setProduct(S.DEFAULT_PRODUCT); renderMargin(); toast('예시 상품을 불러왔습니다'); });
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
      const fr = new FileReader();
      fr.onload = () => {
        const parsed = C.productsFromCsv(String(fr.result || ''));
        if (!parsed.products.length) {
          batch = null; renderBatch();
          toast('CSV에서 유효한 상품을 찾지 못했습니다: ' + (parsed.errors[0] || ''));
          return;
        }
        batch = { fileName: file.name, products: parsed.products, errors: parsed.errors };
        renderBatch();
        toast(parsed.products.length + '개 상품을 일괄 계산했습니다');
      };
      fr.readAsText(file, 'utf-8');
      e.target.value = '';
    });
    $('btnExportCsv').addEventListener('click', () => {
      const products = (batch && batch.products.length) ? batch.products : [readProduct()];
      const rows = C.exportRows(products, settings);
      C.downloadText('shopeemate-shopee-reference-v1.2.4.csv', C.toCsv(rows), 'text/csv');
      toast('쇼피 참고용 CSV를 내보냈습니다 (' + products.length + '개 상품 × 8개국)');
    });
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
    if (gemini.key) {
      dot.classList.add('is-gemini');
      txt.textContent = '생성 모드: 내 Gemini API 키 (BYO) · 모델 ' + gemini.model;
      if (badge) badge.textContent = 'Gemini 키 모드 (BYO)';
    } else {
      dot.classList.remove('is-gemini');
      txt.textContent = '생성 모드: 샘플/템플릿 즉시 생성 (API 키 없이 체험)';
      if (badge) badge.textContent = '샘플/템플릿 즉시 생성';
    }
    const ks = $('keyState');
    if (ks) ks.textContent = gemini.key ? ('저장된 키 있음 · ' + gemini.key.slice(0, 4) + '••••' + gemini.key.slice(-4)) : '저장된 키 없음';
    const bdot = $('bulkModeDot'), btxt = $('bulkModeText');
    if (bdot && btxt) {
      if (gemini.key) {
        bdot.classList.add('is-gemini');
        btxt.textContent = '생성 모드: 내 Gemini API 키 (BYO) · 모델 ' + gemini.model + ' (실패 시 템플릿으로 자동 대체)';
      } else {
        bdot.classList.remove('is-gemini');
        btxt.textContent = '생성 모드: 템플릿 즉시 생성 (BYO Gemini 키 설정 시 실제 API 호출)';
      }
    }
  }

  function renderLocResults(results, mode) {
    const wrap = $('locResults');
    locResults = {};
    if (!results.length) { wrap.innerHTML = '<div class="empty"><strong>선택한 국가가 없습니다.</strong><p>타깃 국가를 1개 이상 선택하세요.</p></div>'; return; }
    wrap.innerHTML = results.map(r => {
      locResults[r.code] = r;
      const srcPill = r.source === 'gemini'
        ? '<span class="pill pill-blue">Gemini 생성' + (r.model ? ' · ' + esc(r.model) : '') + '</span>'
        : '<span class="pill pill-gray">샘플/템플릿 즉시 생성</span>';
      const stat = r.source === 'template' && r.stats
        ? '<p class="loc-note">템플릿 매칭: 소구점 ' + r.stats.matchedLines + '/' + r.stats.totalLines + '줄' + (r.stats.matchedNoun ? ' · 상품명 사전 매칭' : ' · 상품명은 카테고리 기본 명칭 사용') +
          (r.stats.matchedLines < r.stats.totalLines ? ' — 사전에 없는 문장은 Gemini 키 모드에서 정확히 번역됩니다.' : ' (키워드 사전 기준)') + '</p>'
        : (r.source === 'gemini' ? '<p class="loc-note">내 Gemini API 키로 생성 · 브라우저에서 Google API 직접 호출</p>' : '');
      return '<article class="loc-card" data-code="' + r.code + '">' +
        '<header class="loc-head"><div class="loc-title"><span class="flag">' + r.flag + '</span><strong>' + r.name + '</strong><span class="loc-lang">' + esc(r.langLabel) + '</span></div>' +
        '<div class="loc-tools">' + srcPill + '<button class="btn btn-outline btn-xs" data-copy-all="' + r.code + '" type="button">📋 전체 복사</button></div></header>' +
        '<div class="loc-block"><div class="loc-label"><span>SEO 상품명</span><button class="copy-btn" data-copy="' + r.code + '|seo" type="button">📋 복사</button></div><p class="loc-seo">' + esc(r.seoTitle) + '</p></div>' +
        '<div class="loc-block"><div class="loc-label"><span>핵심 포인트 5줄</span><button class="copy-btn" data-copy="' + r.code + '|points" type="button">📋 복사</button></div><ul class="loc-points">' + r.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul></div>' +
        '<div class="loc-block"><div class="loc-label"><span>상세 설명</span><button class="copy-btn" data-copy="' + r.code + '|desc" type="button">📋 복사</button></div><p class="loc-desc">' + esc(r.description) + '</p></div>' +
        '<div class="loc-block"><div class="loc-label"><span>해시태그</span><button class="copy-btn" data-copy="' + r.code + '|tags" type="button">📋 복사</button></div><div class="loc-tags">' + r.hashtags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div></div>' +
        stat + '</article>';
    }).join('');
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
    errBox.hidden = true; errBox.textContent = '';
    if (!codes.length) { toast('타깃 국가를 1개 이상 선택하세요'); return; }
    const input = { name: $('locName').value.trim(), category: $('locCategory').value, features: $('locFeatures').value };
    if (!input.name) { toast('한국어 상품명을 입력하세요'); $('locName').focus(); return; }
    const btn = $('btnLocalize');
    const oldLabel = btn.textContent;
    btn.disabled = true; btn.textContent = '생성 중…';
    try {
      if (gemini.key) {
        try {
          const results = await S.localize.generateWithGemini(input, codes, gemini.key, gemini.model);
          renderLocResults(results, 'gemini');
          $('locSub').textContent = results.length + '개국 · Gemini(' + gemini.model + ') 생성 완료';
          $('locModeBadge').textContent = 'Gemini 키 모드 (BYO)';
          toast(results.length + '개국 현지화 카피를 생성했습니다 (Gemini)');
        } catch (err) {
          errBox.hidden = false;
          errBox.innerHTML = '<strong>Gemini API 오류</strong><pre>' + esc(err && err.message ? err.message : String(err)) + '</pre><span>오류 원문을 그대로 표시했습니다. 아래에는 템플릿 즉시 생성 결과를 대신 표시합니다.</span>';
          const results = S.localize.generateTemplates(input, codes);
          renderLocResults(results, 'template');
          $('locSub').textContent = results.length + '개국 · Gemini 호출 실패 → 템플릿 결과로 대체';
          $('locModeBadge').textContent = '템플릿 즉시 생성 (대체)';
        }
      } else {
        const results = S.localize.generateTemplates(input, codes);
        renderLocResults(results, 'template');
        $('locSub').textContent = results.length + '개국 · 샘플/템플릿 즉시 생성 (API 키 없음)';
        $('locModeBadge').textContent = '샘플/템플릿 즉시 생성';
        toast(results.length + '개국 현지화 카피를 생성했습니다 (템플릿)');
      }
    } finally {
      btn.disabled = false; btn.textContent = oldLabel;
    }
  }

  function bindLocalize() {
    populateLocForm();
    $('btnLocalize').addEventListener('click', runLocalize);
    $$('[data-loc-sample]').forEach(b => b.addEventListener('click', () => { applyLocSample(Number(b.getAttribute('data-loc-sample'))); toast('예시 입력을 채웠습니다'); }));
    $('btnSelectAllCountries').addEventListener('click', () => { $$('#locCountries input').forEach(i => { i.checked = true; }); });
    $('btnSelectMainCountries').addEventListener('click', () => { $$('#locCountries input').forEach(i => { i.checked = ['SG', 'VN', 'TH', 'TW'].includes(i.value); }); });
    $('btnGeminiSettings').addEventListener('click', openSettingsModal);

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
      renderCreative();
    }));
    $('creativeFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0]; if (!file) return;
      S.creative.setImageFromFile(file).then(() => {
        $$('.sample-img-btn').forEach(x => x.classList.remove('is-active'));
        $('creativeFileName').textContent = '업로드: ' + file.name;
        renderCreative(); toast('업로드한 사진으로 카드를 그렸습니다');
      }).catch(err => toast(err.message || '이미지를 읽지 못했습니다'));
      e.target.value = '';
    });
    $('btnRenderCreative').addEventListener('click', () => { renderCreative(); toast('미리보기를 다시 그렸습니다'); });
    $('btnDlSquare').addEventListener('click', async () => { await S.creative.downloadPng($('cvSquare'), 'shopeemate-thumbnail-1x1-v1.2.4.png'); toast('1:1 썸네일 PNG를 저장했습니다'); });
    $('btnDlTall').addEventListener('click', async () => { await S.creative.downloadPng($('cvTall'), 'shopeemate-shortcard-9x16-v1.2.4.png'); toast('9:16 숏폼 카드 PNG를 저장했습니다'); });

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
        a.download = 'shopeemate-promo-' + dur + 's-v1.2.4.webm';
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
    '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>' +
    '<rect width="64" height="64" rx="18" fill="url(#' + gid + ')"/>' +
    '<path d="M32 10c7.6 4.8 11.2 11.6 11.2 20L39 35.2H25L20.8 30C20.8 21.6 24.4 14.8 32 10z" fill="#fff"/>' +
    '<circle cx="32" cy="23.5" r="4.3" fill="#3b82f6"/>' +
    '<path d="M20.8 30 13 33.8l5.8 2.4L20.8 30zM43.2 30 51 33.8l-5.8 2.4L43.2 30z" fill="#dbeafe"/>' +
    '<path d="M27.5 35.2h9l-1.8 5.6h-5.4l-1.8-5.6z" fill="#bfdbfe"/>' +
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
      '<button class="btn ' + btnCls + ' btn-block" type="button" data-plan="' + p.id + '">' + p.cta + '</button>' +
      '</article>';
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
      const ok = await copyText('uuyt77@naver.com');
      toast(ok ? '도입 문의 이메일 uuyt77@naver.com 을 복사했습니다 ✓' : '도입 문의: uuyt77@naver.com', 3200);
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
        } else {
          toast(planBtn.textContent.trim() + ' — 프로토타입에서는 결제 없이 모든 기능을 무료로 체험할 수 있습니다 (도입 문의: uuyt77@naver.com)', 3200);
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
      return '<tr data-code="' + c.code + '">' +
        '<td class="set-country"><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong><small>' + c.currency + '</small></td>' +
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
  function openSettingsModal() {
    buildSettingsTable();
    openModal('modalSettings');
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
    $$('#settingsTbody tr').forEach(tr => {
      const code = tr.getAttribute('data-code');
      $$('input', tr).forEach(inp => {
        const f = inp.getAttribute('data-field');
        const v = Number(inp.value);
        next.countries[code][f] = isFinite(v) && v >= 0 ? v : next.countries[code][f];
      });
      if (!(next.countries[code].rate > 0)) next.countries[code].rate = defaultSettings().countries[code].rate;
    });
    return next;
  }
  function bindSettings() {
    ['btnSettingsNav', 'btnOpenSettings1', 'btnOpenSettings2', 'btnFooterSettings'].forEach(id => {
      const el = $(id); if (el) el.addEventListener('click', openSettingsModal);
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
      closeModal('modalSettings');
      toast('설정이 저장되었습니다 (이 브라우저에만 보관)');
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
    const setOpen = (open) => {
      nav.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      btn.textContent = open ? '✕' : '≡';
    };
    const close = () => { if (!nav.hidden) setOpen(false); };
    btn.addEventListener('click', () => setOpen(nav.hidden));
    nav.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) close();
      if (e.target.closest('#btnNavSettings')) openSettingsModal();
    });
    document.addEventListener('click', (e) => {
      if (nav.hidden) return;
      if (e.target.closest('#mobileNav') || e.target.closest('#btnNavMenu')) return;
      close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !nav.hidden) { close(); btn.focus(); }
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 960) close(); });
  }

  /* ───────── 초기화 ───────── */
  function init() {
    settings = loadSettings();
    gemini = loadGemini();
    billing = loadBilling();
    restoreInputs();
    bindTabs(); bindModal(); bindMargin(); bindCsv(); bindLocalize(); bindCreative(); bindPricing(); bindSettings(); bindBrandTop(); bindMobileNav();
    if (S.bulk) S.bulk.init();
    renderPlans();
    renderMargin();
    updateModeUI();
    if (S.ops) S.ops.init();
    const navLinks = $$('.nav-links a');
    navLinks.forEach(a => a.addEventListener('click', () => {}));
  }

  S.app = {
    switchTab, renderMargin, openModal, closeModal, toast, copyText, sendToMargin,
    getState: () => ({ settings, gemini, current, batch, billing }),
    openSettings: openSettingsModal
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
