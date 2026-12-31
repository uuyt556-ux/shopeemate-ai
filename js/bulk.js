/* 쇼피메이트 AI v1.5.0 — 원클릭 AI 대량 소싱 파이프라인 + 반자동 소싱 AI 이미지 3종 변형 + 가상 모델 컷 공유 + 부가 서비스 카드
 * - 입력: 줄바꿈 텍스트 / CSV 업로드 / 기존 마진 탭 상품 가져오기
 * - 실행: 1/4 상품 분석 → 2/4 8개국(선택 국가) 마진·판매가 → 3/4 현지화 카피 → 4/4 1:1 썸네일 Canvas
 * - 출력: 상품별 카드(마진 표·현지화 카피·썸네일 PNG) + 쇼피 대량등록용 CSV (UTF-8 BOM)
 * ※ 실제 쇼피 오픈플랫폼 API 등록·서버 기반 AI 실사 이미지 생성·결제는 2단계 연동 예정입니다.
 */
(function () {
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };
  const FONT = "'Pretendard','Noto Sans KR','Liberation Sans','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

  /* ───────── 카테고리 매핑 ───────── */
  const CAT_ALIAS = [
    ['food', ['식품', '농수산', '농산', '수산', 'food', 'foods', 'snack', 'grocery']],
    ['beauty', ['뷰티', '스킨케어', '스킨', '화장품', 'beauty', 'cosmetic', 'skincare']],
    ['fashion', ['패션', '잡화', '의류', 'fashion', 'apparel', 'clothing']],
    ['living', ['생활', '주방', '리빙', '홈', 'living', 'home', 'kitchen']],
    ['digital', ['디지털', '가전', '전자', 'digital', 'tech', 'gadget', 'electronics']],
    ['kids', ['키즈', '유아', '아동', 'kids', 'baby', 'child']],
    ['pet', ['반려동물', '반려', '펫', 'pet', 'pets']],
    ['other', ['기타', 'other', 'etc']]
  ];
  function catKey(label) {
    const s = String(label || '').trim().toLowerCase();
    if (!s) return 'other';
    if (S.L10N.CATEGORIES[s]) return s;
    for (const [key, alias] of CAT_ALIAS) {
      if (alias.some(a => s === a || s.includes(a))) return key;
    }
    return 'other';
  }
  function catKo(key) {
    const c = S.L10N.CATEGORIES[key] || S.L10N.CATEGORIES.other;
    return c.ko;
  }
  function normalizeFeatures(f) {
    return String(f || '').split(/[\/|·\n]+/).map(s => s.trim()).filter(Boolean).join('\n');
  }
  function parseNum(v) {
    const n = Number(String(v === null || v === undefined ? '' : v).replace(/[,\s₩원%]/g, ''));
    return isFinite(n) ? n : NaN;
  }

  /* ───────── 입력 파싱 ───────── */
  function parseBulkLine(line) {
    const raw = String(line || '').trim();
    if (!raw) return null;
    if (raw.startsWith('#')) return { skip: true };
    const parts = (raw.indexOf('\t') >= 0 && raw.indexOf(',') < 0 ? raw.split('\t') : raw.split(',')).map(s => s.trim());
    const name = parts[0];
    if (!name) return null;
    if (/^(상품명|name)$/i.test(name)) return { skip: true };
    const cost = parseNum(parts[1]);
    if (!isFinite(cost) || cost < 0) return { error: raw.slice(0, 40) + ' — 원가 숫자 오류' };
    const w = parseNum(parts[2]);
    const weight = isFinite(w) && w > 0 ? w : S.BULK_DEFAULTS.weightG;
    const category = catKey(parts[3] || '');
    let features = parts.slice(4).join(',').trim();
    /* v1.5.0 — 특징 칸 안의 「마진:12%」「할인:10%」 토큰을 상품별 목표 마진율·할인율로 분리 (수익성 필터·정밀 마진용) */
    let margin, discount;
    const mM = features.match(/(?:목표\s*)?마진\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?/);
    if (mM) {
      margin = Number(mM[1]);
      features = features.replace(mM[0], '').replace(/\s*\/\s*(?=(\/|,|$))/g, '').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*\,\s*/g, ' / ');
    }
    const dM = features.match(/할인(?:율)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?/);
    if (dM) {
      discount = Number(dM[1]);
      features = features.replace(dM[0], '').replace(/\s*\/\s*(?=(\/|,|$))/g, '').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*\,\s*/g, ' / ');
    }
    const out = { name, costKrw: cost, weightG: weight, category, features };
    if (margin !== undefined && isFinite(margin)) out.targetMarginPct = Math.min(Math.max(margin, 0), 90);
    if (discount !== undefined && isFinite(discount)) out.discountPct = Math.min(Math.max(discount, 0), 90);
    return out;
  }

  function toProduct(it) {
    const d = S.BULK_DEFAULTS;
    return {
      name: it.name, costKrw: it.costKrw, weightG: it.weightG,
      domesticKrw: (it.domesticKrw !== undefined ? it.domesticKrw : d.domesticKrw),
      packingKrw: (it.packingKrw !== undefined ? it.packingKrw : d.packingKrw),
      targetMarginPct: (it.targetMarginPct !== undefined ? it.targetMarginPct : d.targetMarginPct),
      discountPct: (it.discountPct !== undefined ? it.discountPct : d.discountPct),
      category: it.category || 'other', features: it.features || ''
    };
  }

  function parseBulkText(text) {
    const lines = String(text || '').split(/\r?\n/);
    const products = [], errors = [];
    lines.forEach((ln, i) => {
      const r = parseBulkLine(ln);
      if (!r || r.skip) return;
      if (r.error) { errors.push((i + 1) + '행: ' + r.error); return; }
      products.push(toProduct(r));
    });
    if (!products.length && !errors.length) errors.push('상품 목록이 비어 있습니다. 「예시 5상품 불러오기」를 눌러 보세요.');
    return { products, errors };
  }

  function productsFromBulkCsv(text) {
    const rows = C.parseCsv(text);
    if (!rows.length) return { products: [], errors: ['빈 CSV 파일입니다.'] };
    const header = rows[0].map(h => String(h || '').replace(/\s+/g, '').toLowerCase());
    const find = (tests) => header.findIndex(h => tests.some(t => h.includes(t)));
    const idx = {
      name: find(['상품명', 'name']),
      cost: find(['원가', 'cost']),
      weight: find(['무게', 'weight']),
      category: find(['카테고리', 'category', '분류']),
      features: find(['특징', '소구점', 'feature', '특징/']),
      domestic: find(['국내', 'domestic']),
      packing: find(['포장', 'packing']),
      margin: find(['마진', 'margin']),
      discount: find(['할인', 'discount'])
    };
    if (idx.name < 0 || idx.cost < 0) {
      return { products: [], errors: ['헤더에서 「상품명」「원가」 열을 찾지 못했습니다. (예: 상품명,원가,무게,카테고리,특징)'] };
    }
    const products = [], errors = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const name = String(r[idx.name] || '').trim();
      const cost = parseNum(r[idx.cost]);
      if (!name && !isFinite(cost)) continue;
      if (!name) { errors.push((i + 1) + '행: 상품명 없음 — 건너뜀'); continue; }
      if (!isFinite(cost) || cost < 0) { errors.push((i + 1) + '행(' + name + '): 원가 오류 — 건너뜀'); continue; }
      const w = idx.weight >= 0 ? parseNum(r[idx.weight]) : NaN;
      const it = {
        name, costKrw: cost,
        weightG: isFinite(w) && w > 0 ? w : S.BULK_DEFAULTS.weightG,
        category: catKey(idx.category >= 0 ? r[idx.category] : ''),
        features: idx.features >= 0 ? String(r[idx.features] || '').replace(/,/g, ' / ').trim() : ''
      };
      const dm = idx.domestic >= 0 ? parseNum(r[idx.domestic]) : NaN;
      const pk = idx.packing >= 0 ? parseNum(r[idx.packing]) : NaN;
      const mg = idx.margin >= 0 ? parseNum(r[idx.margin]) : NaN;
      const ds = idx.discount >= 0 ? parseNum(r[idx.discount]) : NaN;
      if (isFinite(dm)) it.domesticKrw = dm;
      if (isFinite(pk)) it.packingKrw = pk;
      if (isFinite(mg)) it.targetMarginPct = mg;
      if (isFinite(ds)) it.discountPct = ds;
      products.push(toProduct(it));
    }
    if (!products.length && !errors.length) errors.push('유효한 상품 행이 없습니다.');
    return { products, errors };
  }

  function productToLine(p) {
    let features = String(p.features || '').replace(/\n/g, ' / ').trim();
    const d = S.BULK_DEFAULTS;
    const extra = [];
    if (p.targetMarginPct !== undefined && p.targetMarginPct !== null && Number(p.targetMarginPct) !== d.targetMarginPct) extra.push('마진:' + Number(p.targetMarginPct) + '%');
    if (p.discountPct !== undefined && p.discountPct !== null && Number(p.discountPct) !== d.discountPct) extra.push('할인:' + Number(p.discountPct) + '%');
    if (extra.length) features = (features ? features + ' / ' : '') + extra.join(' / ');
    return [p.name, Math.round(p.costKrw), Math.round(p.weightG), catKo(p.category || 'other'), features].join(', ');
  }

  /* ───────── 상태 ───────── */
  const state = {
    running: false,
    results: [],
    codes: ['SG', 'PH', 'VN', 'TH'],
    trace: [],
    geminiUsed: false,
    geminiError: '',
    addonQuota: 100,
    semi: { sampleIdx: 0, img: null, imgIsUpload: false, rendered: false, busy: false, fit: 'cover', previewSrc: '', fileName: '', fileMetaBase: '' }
  };

  function selectedBulkCountries() {
    return $$('#bulkCountries input[type=checkbox]:checked').map(i => i.value);
  }
  function thumbFileName(i) { return 'sm-bulk-' + String(i + 1).padStart(2, '0') + '-thumb.png'; }

  /* ───────── 결과 카드 HTML ───────── */
  function bulkCardSkeleton(p, i) {
    const idx = String(i + 1).padStart(2, '0');
    return '<article class="bulk-card" data-idx="' + i + '">' +
      '<header class="bulk-card-head">' +
        '<div class="bulk-card-title"><span class="bulk-num">' + idx + '</span><div>' +
          '<strong class="bulk-name">' + esc(p.name) + '</strong>' +
          '<small>' + esc(catKo(p.category)) + ' · 원가 ' + C.fmtKRW(p.costKrw) + ' · ' + C.fmtNum(p.weightG) + 'g · 목표 마진 ' + C.fmtNum(p.targetMarginPct, 1) + '% · 할인 ' + C.fmtNum(p.discountPct, 1) + '%</small>' +
        '</div></div>' +
        '<span class="pill pill-blue bulk-head-badge" data-slot="head-badge">분석 대기</span>' +
      '</header>' +
      '<p class="bulk-analyze" data-slot="analyze">① 상품 정보 분석 대기…</p>' +
      '<div class="bulk-card-body">' +
        '<div class="bulk-thumb-wrap">' +
          '<div class="bulk-thumb-frame"><canvas class="bulk-thumb" width="1080" height="1080" aria-label="' + esc(p.name) + ' 1:1 썸네일"></canvas></div>' +
          '<button class="btn btn-outline btn-xs" data-bulk-dl="' + i + '" type="button">⬇ 1:1 PNG 저장</button>' +
          '<span class="bulk-thumb-name" data-slot="thumb-state">' + thumbFileName(i) + ' · 생성 대기</span>' +
        '</div>' +
        '<div class="bulk-info">' +
          '<div class="bulk-section" data-slot="margin"><p class="bulk-placeholder">② 8개국 마진·판매가 계산 대기…</p></div>' +
          '<div class="bulk-section" data-slot="copy"><p class="bulk-placeholder">③ 현지화 제목·상세 카피 대기…</p></div>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function marginTableHtml(res) {
    const bestCode = res.best ? res.best.code : null;
    return '<h4>국가별 마진·판매가 <span class="bulk-faint">(선택 ' + res.codes.length + '개국)</span></h4>' +
      '<div class="table-wrap"><table class="data-table bulk-table"><thead><tr>' +
        '<th>국가</th><th class="num">권장 정가</th><th class="num">할인가</th><th class="num">순수익</th><th class="num">실마진율</th>' +
      '</tr></thead><tbody>' +
      res.calcRows.map(r => {
        const c = r.country; const isBest = r.code === bestCode;
        if (!r.feasible) {
          return '<tr class="' + (isBest ? 'best' : '') + '"><td><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong></td><td colspan="4" class="muted">계산 불가 — ' + esc(r.reason) + '</td></tr>';
        }
        return '<tr class="' + (isBest ? 'best' : '') + '" data-code="' + r.code + '">' +
          '<td><span class="flag">' + c.flag + '</span> <strong>' + c.name + '</strong> <span class="ccy">' + c.currency + '</span>' + (isBest ? ' <span class="row-badge">🏆 최고</span>' : '') + '</td>' +
          '<td class="num strong">' + C.fmtLocal(r.listLocal, c) + '</td>' +
          '<td class="num">' + C.fmtLocal(r.discLocal, c) + '</td>' +
          '<td class="num strong' + (r.profitKrw < 0 ? ' neg' : '') + '">' + C.fmtKRW(r.profitKrw) + '</td>' +
          '<td class="num"><span class="margin-chip' + (isBest ? ' is-best' : '') + '">' + C.fmtPct(r.marginPct) + '</span></td>' +
        '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function locCopyHtml(res, i) {
    const bl = res.bestLoc;
    const srcPill = bl && bl.source === 'gemini'
      ? '<span class="pill pill-blue">내 Gemini 키 생성' + (bl.model ? ' · ' + esc(bl.model) : '') + '</span>'
      : (bl && bl.source === 'proxy'
        ? '<span class="pill pill-blue">내장 AI 생성' + (bl.model ? ' · ' + esc(bl.model) : '') + '</span>'
        : '<span class="pill pill-gray">템플릿 즉시 생성</span>');
    return '<h4>현지화 카피 <span class="bulk-faint">(' + res.codes.length + '개국 · SEO 상품명·핵심 포인트·상세)</span> ' + srcPill + '</h4>' +
      '<div class="bulk-loc-list">' +
      res.codes.map(code => {
        const r = res.localized[code]; if (!r) return '';
        const isBest = res.best && res.best.code === code;
        return '<details class="bulk-loc" data-code="' + code + '"' + (isBest ? ' open' : '') + '>' +
          '<summary><span class="flag">' + r.flag + '</span> <strong>' + r.name + '</strong> <span class="loc-lang">' + esc(r.langLabel) + '</span>' + (isBest ? '<span class="row-badge">🏆 최고 마진 국가</span>' : '') + '</summary>' +
          '<div class="bulk-loc-body">' +
            '<div class="loc-block"><div class="loc-label"><span>SEO 상품명</span><button class="copy-btn" data-bulk-copy="' + i + '|' + code + '|seo" type="button">📋 복사</button></div><p class="loc-seo">' + esc(r.seoTitle) + '</p></div>' +
            '<div class="loc-block"><div class="loc-label"><span>핵심 포인트 ' + r.points.length + '줄</span><button class="copy-btn" data-bulk-copy="' + i + '|' + code + '|points" type="button">📋 복사</button></div><ul class="loc-points">' + r.points.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul></div>' +
            '<div class="loc-block"><div class="loc-label"><span>상세 카피</span><button class="copy-btn" data-bulk-copy="' + i + '|' + code + '|desc" type="button">📋 복사</button></div><p class="loc-desc">' + esc(r.description) + '</p></div>' +
            '<div class="loc-block"><div class="loc-label"><span>해시태그</span><button class="copy-btn" data-bulk-copy="' + i + '|' + code + '|tags" type="button">📋 복사</button></div><div class="loc-tags">' + r.hashtags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div></div>' +
          '</div>' +
        '</details>';
      }).join('') + '</div>';
  }

  /* ───────── 진행 표시 ───────── */
  function setBar(pct) {
    const bar = $('bulkBarFill');
    if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    const pb = $('bulkBar');
    if (pb) pb.setAttribute('aria-valuenow', String(Math.round(pct)));
  }
  function setStage(step, pct, text) {
    $$('#bulkSteps .bulk-step').forEach(el => {
      const s = Number(el.dataset.step);
      el.classList.toggle('is-active', s === step);
      el.classList.toggle('is-done', s < step);
    });
    setBar(pct);
    $('bulkProgressText').textContent = text;
  }
  function markDone(step) {
    const el = document.querySelector('#bulkSteps .bulk-step[data-step="' + step + '"]');
    if (el) { el.classList.remove('is-active'); el.classList.add('is-done'); }
  }
  function setAllDone(pct, text) {
    $$('#bulkSteps .bulk-step').forEach(el => { el.classList.remove('is-active'); el.classList.add('is-done'); });
    setBar(pct);
    $('bulkProgressText').textContent = text;
  }

  /* ───────── 파이프라인 실행 ───────── */
  async function runPipeline(opts) {
    opts = opts || {};
    if (state.running) return;
    const parsed = parseBulkText($('bulkInput').value);
    if (!parsed.products.length) {
      toast(parsed.errors[0] || '상품 목록을 입력하세요 (예: 상품명, 원가, 무게g, 카테고리, 특징)');
      return;
    }
    const codes = selectedBulkCountries();
    if (!codes.length) { toast('타깃 국가를 1개 이상 선택하세요'); return; }
    const appState = S.app.getState();
    const settings = appState.settings;
    const gemini = appState.gemini || { key: '', model: '' };

    state.running = true;
    state.results = [];
    state.codes = codes.slice();
    state.trace = [];
    state.geminiUsed = false;
    state.geminiError = '';

    const runBtn = $('btnBulkRun');
    const oldLabel = runBtn.textContent;
    runBtn.disabled = true;
    runBtn.textContent = '⚡ 원클릭 대량 소싱 실행 중…';
    $('btnBulkExportCsv').disabled = true;
    if ($('btnBulkExportXlsx')) $('btnBulkExportXlsx').disabled = true;
    $('btnBulkDlAllPng').disabled = true;
    $('bulkProgress').hidden = false;
    $('bulkBadge').className = 'pill pill-blue';
    $('bulkBadge').textContent = '실행 중';
    $('bulkSub').textContent = parsed.products.length + '개 상품 · ' + codes.length + '개국 대량 소싱 파이프라인 실행 중…';
    $('bulkResults').innerHTML = parsed.products.map((p, i) => bulkCardSkeleton(p, i)).join('');
    const cards = $$('#bulkResults .bulk-card');

    try {
      /* 1/4 상품 정보 분석 */
      setStage(1, 8, '1/4 상품 정보 분석 — ' + parsed.products.length + '개 상품의 카테고리·특징을 정리하는 중…');
      state.trace.push('1/4 상품 정보 분석');
      await sleep(opts.fast ? 120 : 420);
      parsed.products.forEach((p, i) => {
        const res = { product: p, calcRows: [], best: null, localized: {}, bestLoc: null, thumbName: thumbFileName(i), thumbReady: false, codes: codes.slice() };
        state.results.push(res);
        const nFeat = normalizeFeatures(p.features).split('\n').filter(Boolean).length;
        const el = cards[i].querySelector('[data-slot="analyze"]');
        if (el) el.textContent = '✓ ' + catKo(p.category) + ' · 특징 ' + nFeat + '개 · ' + C.fmtNum(p.weightG) + 'g · 원가 ' + C.fmtKRW(p.costKrw);
        const hb = cards[i].querySelector('[data-slot="head-badge"]');
        if (hb) hb.textContent = '1/4 분석 완료';
      });
      markDone(1);

      /* 2/4 8개국 마진·판매가 계산 */
      setStage(2, 30, '2/4 8개국 마진·판매가 계산 — ' + codes.join(' · ') + ' 기준 권장 정가·순수익·실마진율 계산 중…');
      state.trace.push('2/4 8개국 마진·판매가 계산');
      for (let i = 0; i < state.results.length; i++) {
        const res = state.results[i];
        const cal = C.calcAll(settings, res.product);
        res.calcRows = codes.map(code => cal.rows.find(r => r.code === code)).filter(Boolean);
        let best = null;
        res.calcRows.forEach(r => {
          if (r.feasible && (!best || r.marginPct > best.marginPct + 1e-9 || (Math.abs(r.marginPct - best.marginPct) < 1e-9 && r.profitKrw > best.profitKrw))) best = r;
        });
        res.best = best || res.calcRows.find(r => r.feasible) || res.calcRows[0] || null;
        const slot = cards[i].querySelector('[data-slot="margin"]');
        if (slot) slot.innerHTML = marginTableHtml(res);
        const hb = cards[i].querySelector('[data-slot="head-badge"]');
        if (hb) {
          if (res.best && res.best.feasible) { hb.className = 'pill pill-orange bulk-head-badge'; hb.textContent = '🏆 ' + res.best.country.name + ' ' + C.fmtPct(res.best.marginPct); }
          else { hb.textContent = '2/4 마진 계산 완료'; }
        }
        await sleep(opts.fast ? 30 : 90);
      }
      markDone(2);

      /* 3/4 현지화 제목·상세 카피 작성 — BYO 키 우선 → 내장 AI(키리스) → 템플릿 자동 대체 */
      const aiModeMsg = gemini.key ? '내 Gemini API 키(BYO) 우선' : '내장 AI(키리스 · 하루 30회)';
      setStage(3, 55, '3/4 현지화 제목·상세 카피 작성 — ' + aiModeMsg + '로 ' + codes.length + '개국 카피 생성 중…');
      state.trace.push('3/4 현지화 제목·상세 카피 작성');
      state.aiUsed = false;
      state.aiError = '';
      state.geminiUsed = false;
      state.geminiError = '';
      for (let i = 0; i < state.results.length; i++) {
        const res = state.results[i];
        const input = { name: res.product.name, category: res.product.category, features: normalizeFeatures(res.product.features) };
        setStage(3, 55 + Math.round(((i) / state.results.length) * 24), '3/4 현지화 카피 작성 — ' + (i + 1) + '/' + state.results.length + ' ' + res.product.name + ' · ' + aiModeMsg);
        let list = null;
        try {
          const out = await S.ai.generate(input, codes);
          list = out.results;
          if (out.engine === 'byo') { state.geminiUsed = true; state.aiUsed = true; }
          else if (out.engine === 'proxy') { state.aiUsed = true; }
          if (out.engine === 'template') state.aiError = out.note || '내장 AI 사용 불가';
          else if (out.note) state.aiError = out.note;
        } catch (err) {
          state.aiError = (err && err.message) ? err.message : String(err);
          list = null;
        }
        if (!list || !list.length) list = S.localize.generateTemplates(input, codes);
        list.forEach(r => { res.localized[r.code] = r; });
        res.bestLoc = res.localized[res.best ? res.best.code : codes[0]] || list[0] || null;
        const slot = cards[i].querySelector('[data-slot="copy"]');
        if (slot) slot.innerHTML = locCopyHtml(res, i);
        if (S.app && S.app.updateModeUI) S.app.updateModeUI();
        await sleep(opts.fast ? 30 : 80);
      }
      state.geminiError = state.aiError;
      markDone(3);

      /* 4/4 1:1 썸네일 이미지 생성 */
      setStage(4, 80, '4/4 1:1 썸네일 이미지 생성 — 카테고리 테마·상품명·가격·할인 배지 자동 합성 중…');
      state.trace.push('4/4 1:1 썸네일 이미지 생성');
      for (let i = 0; i < state.results.length; i++) {
        const res = state.results[i];
        const canvas = cards[i].querySelector('canvas.bulk-thumb');
        if (canvas) { renderBulkThumb(canvas, res); res.thumbReady = true; }
        const st = cards[i].querySelector('[data-slot="thumb-state"]');
        if (st) st.textContent = '✓ ' + res.thumbName + ' (1080×1080)';
        await sleep(opts.fast ? 40 : 200);
      }
      markDone(4);

      const thumbN = state.results.filter(r => r.thumbReady).length;
      setAllDone(100, '✅ 완료 — ' + state.results.length + '개 상품 × ' + codes.length + '개국 · 썸네일 ' + thumbN + '장 · 대량등록 CSV 준비 완료');
      $('bulkBadge').className = 'pill pill-orange';
      $('bulkBadge').textContent = '✅ 완료 · ' + state.results.length + '상품 × ' + codes.length + '개국';
      $('bulkSub').textContent = state.results.length + '개 상품 × ' + codes.length + '개국(' + codes.join('·') + ') · ' +
        (state.geminiUsed ? '내 Gemini 키(BYO) 현지화' : (state.aiUsed ? '내장 AI 현지화' : '템플릿 현지화')) +
        (state.aiError ? ' · 일부/전체 템플릿 대체(' + state.aiError.slice(0, 70) + ')' : '') +
        ' · 1:1 썸네일 ' + thumbN + '장 · CSV·XLSX ' + (state.results.length * codes.length) + '행';
      $('btnBulkExportCsv').disabled = false;
      if ($('btnBulkExportXlsx')) $('btnBulkExportXlsx').disabled = false;
      $('btnBulkDlAllPng').disabled = !thumbN;
      toast('원클릭 대량 소싱 완료 — ' + state.results.length + '개 상품 × ' + codes.length + '개국 (썸네일 ' + thumbN + '장)');
      return state.results;
    } catch (err) {
      $('bulkBadge').className = 'pill pill-gray';
      $('bulkBadge').textContent = '오류';
      setAllDone(0, '오류: ' + (err && err.message ? err.message : err));
      toast('대량 소싱 중 오류: ' + (err && err.message ? err.message : err));
      return null;
    } finally {
      state.running = false;
      runBtn.disabled = false;
      runBtn.textContent = oldLabel;
    }
  }

  /* ───────── 대량등록 CSV ───────── */
  function bulkExportRows(results, codes) {
    const rows = [[
      '상품번호', '상품명(한국어)', '카테고리', '원가(KRW)', '무게(g)', '국가코드', '국가', '통화',
      '현지어 상품명(SEO)', '핵심 포인트', '상세 설명', '해시태그',
      '권장 정가(현지)', '할인가(현지)', '권장 정가(KRW)', '예상 순수익(KRW)', '실마진율(%)',
      '1:1 이미지 파일명', '카피 생성방식'
    ]];
    results.forEach((res, i) => {
      codes.forEach(code => {
        const mr = res.calcRows.find(r => r.code === code);
        const lr = res.localized[code];
        if (!mr || !lr) return;
        rows.push([
          i + 1, res.product.name, catKo(res.product.category), Math.round(res.product.costKrw), Math.round(res.product.weightG),
          code, mr.country.name, mr.country.currency,
          lr.seoTitle, lr.points.join(' / '), lr.description, lr.hashtags.join(' '),
          mr.feasible ? mr.listLocal.toFixed(mr.country.decimals) : '',
          mr.feasible ? mr.discLocal.toFixed(mr.country.decimals) : '',
          mr.feasible ? Math.round(mr.listKrw) : '',
          mr.feasible ? Math.round(mr.profitKrw) : '',
          mr.feasible ? mr.marginPct.toFixed(1) : '',
          res.thumbName,
          lr.source === 'gemini' ? '내 Gemini 키(' + (lr.model || '') + ')' : (lr.source === 'proxy' ? '내장 AI(' + (lr.model || '') + ')' : '템플릿 즉시 생성')
        ]);
      });
    });
    return rows;
  }

  function exportBulkCsv() {
    if (!state.results.length) { toast('먼저 「⚡ 원클릭 AI 대량 소싱 실행」을 눌러 주세요'); return; }
    const codes = state.results[0].codes;
    const rows = bulkExportRows(state.results, codes);
    C.downloadText('shopeemate-bulk-registration-v' + S.VERSION + '.csv', C.toCsv(rows), 'text/csv');
    toast('쇼피 대량등록 CSV를 내보냈습니다 (' + state.results.length + '상품 × ' + codes.length + '개국 = ' + (rows.length - 1) + '행 · UTF-8 BOM)');
  }

  /* 쇼피 대량등록 엑셀(.xlsx) — SheetJS 로드 실패 시 CSV로 자동 대체 */
  async function exportBulkXlsx() {
    if (!state.results.length) { toast('먼저 「⚡ 원클릭 AI 대량 소싱 실행」을 눌러 주세요'); return; }
    const btn = $('btnBulkExportXlsx');
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '엑셀 생성 중…'; }
    const codes = state.results[0].codes;
    try {
      const res = await S.xlsx.exportBulk(state.results, codes);
      toast('쇼피 대량등록 엑셀(.xlsx)을 내보냈습니다 (' + res.products + '상품 × ' + codes.length + '개국 = ' + res.rows + '행 · 시트: ' + res.sheets.join(', ') + ')', 3800);
    } catch (err) {
      const rows = bulkExportRows(state.results, codes);
      C.downloadText('shopeemate-bulk-registration-v' + S.VERSION + '.csv', C.toCsv(rows), 'text/csv');
      toast('엑셀 파일 생성에 실패해 CSV로 대신 저장했습니다 — ' + (err && err.message ? err.message : err), 4400);
    } finally {
      if (btn) { btn.disabled = !state.results.length; btn.textContent = old; }
    }
  }

  /* ═════════════ 1:1 썸네일 Canvas (원클릭 대량 소싱) ═════════════ */
  const THEMES = {
    food:    { bg1: '#fff7ed', bg2: '#ffedd5', accent: '#f97316', accent2: '#fdba74', dark: '#9a3412', label: 'K-FOOD' },
    beauty:  { bg1: '#fdf2f8', bg2: '#fce7f3', accent: '#db2777', accent2: '#f9a8d4', dark: '#831843', label: 'K-BEAUTY' },
    fashion: { bg1: '#f5f3ff', bg2: '#ede9fe', accent: '#7c3aed', accent2: '#c4b5fd', dark: '#4c1d95', label: 'K-FASHION' },
    living:  { bg1: '#f0fdfa', bg2: '#ccfbf1', accent: '#0d9488', accent2: '#5eead4', dark: '#115e59', label: 'K-LIVING' },
    digital: { bg1: '#eff6ff', bg2: '#dbeafe', accent: '#2563eb', accent2: '#93c5fd', dark: '#1e3a8a', label: 'K-TECH' },
    kids:    { bg1: '#fefce8', bg2: '#fef08a', accent: '#ca8a04', accent2: '#fde047', dark: '#713f12', label: 'K-KIDS' },
    pet:     { bg1: '#ecfdf5', bg2: '#a7f3d0', accent: '#059669', accent2: '#6ee7b7', dark: '#064e3b', label: 'K-PET' },
    other:   { bg1: '#f8fafc', bg2: '#e2e8f0', accent: '#475569', accent2: '#cbd5e1', dark: '#1e293b', label: 'K-PICK' }
  };

  function hexA(hex, a) {
    const h = String(hex || '#000000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function fillRR(ctx, x, y, w, h, r, fill) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const src = String(text || '').trim();
    if (!src) return [''];
    const tokens = [];
    src.split(/\s+/).forEach(word => {
      if (ctx.measureText(word).width <= maxWidth) { tokens.push({ w: word, sp: true }); return; }
      let cur = '';
      for (const ch of word) {
        if (cur && ctx.measureText(cur + ch).width > maxWidth) { tokens.push({ w: cur, sp: false }); cur = ch; }
        else cur += ch;
      }
      if (cur) tokens.push({ w: cur, sp: false });
    });
    const lines = []; let line = '';
    tokens.forEach(t => {
      const sep = (line && t.sp && !line.endsWith(' ')) ? ' ' : '';
      const test = line + sep + t.w;
      if (ctx.measureText(test).width <= maxWidth) line = test;
      else { if (line) lines.push(line); line = t.w; }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      const cut = lines.slice(0, maxLines);
      let last = cut[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      cut[maxLines - 1] = last.trimEnd() + '…';
      return cut;
    }
    return lines;
  }

  function drawHeadline(ctx, text, x, y, maxWidth, maxLines, baseSize, lineRatio, color, weight) {
    let size = baseSize;
    let lines = [];
    for (; size >= baseSize * 0.55; size -= 4) {
      ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT;
      lines = wrapLines(ctx, text, maxWidth, maxLines);
      if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxWidth)) break;
    }
    const lh = Math.round(size * (lineRatio || 1.16));
    ctx.fillStyle = color || '#0f1e36';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return { size, lines, bottom: y + (lines.length - 1) * lh };
  }

  function drawBrandMini(ctx, x, y, s, mainColor, subColor, subText) {
    const g = ctx.createLinearGradient(x, y, x + 56 * s, y + 56 * s);
    g.addColorStop(0, '#ff8a3d'); g.addColorStop(1, '#f97316');
    fillRR(ctx, x, y, 56 * s, 56 * s, 15 * s, g);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x + 14 * s, y + 29 * s); ctx.lineTo(x + 43 * s, y + 14 * s); ctx.lineTo(x + 33 * s, y + 41 * s); ctx.lineTo(x + 27 * s, y + 32 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = mainColor || '#0f1e36';
    ctx.textBaseline = 'middle';
    ctx.font = '800 ' + Math.round(29 * s) + 'px ' + FONT;
    ctx.fillText('쇼피메이트 AI', x + 70 * s, y + 20 * s);
    ctx.fillStyle = subColor || '#64748b';
    ctx.font = '600 ' + Math.round(19 * s) + 'px ' + FONT;
    ctx.fillText(subText || '원철프로그램연구소 · 원클릭 대량 소싱', x + 71 * s, y + 44 * s);
  }

  function drawPillBadge(ctx, text, right, top, color, s) {
    const t = String(text || '').trim(); if (!t) return;
    const sc = s || 1;
    ctx.font = '800 ' + Math.round(34 * sc) + 'px ' + FONT;
    const tw = ctx.measureText(t).width;
    const w = tw + 56 * sc, h = 66 * sc, x = right - w;
    fillRR(ctx, x, top, w, h, h / 2, color);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(t, x + 28 * sc, top + h / 2 + 2 * sc);
  }

  /* 카테고리별 일러스트(벡터 도형) — 서버 AI 실사 이미지 대신 쓰는 카테고리 테마 그래픽 */
  function drawCategoryArt(ctx, cat, cx, cy, s, th) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    const A = th.accent, A2 = th.accent2, D = th.dark;
    if (cat === 'food') {
      ctx.fillStyle = hexA(A, 0.18); ctx.beginPath(); ctx.ellipse(0, 150, 240, 36, 0, 0, Math.PI * 2); ctx.fill();
      const fruit = (x, y, r) => {
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
        g.addColorStop(0, A2); g.addColorStop(1, A);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.28, r * 0.15, -0.5, 0, Math.PI * 2); ctx.fill();
      };
      fruit(-100, 50, 118); fruit(85, 70, 100); fruit(5, -72, 88);
      ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.moveTo(20, -142); ctx.quadraticCurveTo(80, -215, 165, -208); ctx.quadraticCurveTo(118, -150, 40, -126); ctx.fill();
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.moveTo(8, -140); ctx.quadraticCurveTo(-32, -184, -82, -188); ctx.quadraticCurveTo(-46, -144, -4, -122); ctx.fill();
    } else if (cat === 'beauty') {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 178, 150, 26, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(-95, 0, 95, 0); g.addColorStop(0, '#ffffff'); g.addColorStop(1, A2);
      fillRR(ctx, -95, -118, 190, 300, 46, g);
      rr(ctx, -95, -118, 190, 300, 46); ctx.lineWidth = 6; ctx.strokeStyle = A2; ctx.stroke();
      fillRR(ctx, -46, -186, 92, 76, 18, D);
      fillRR(ctx, -24, -214, 48, 36, 12, D);
      fillRR(ctx, -62, -24, 124, 138, 22, 'rgba(255,255,255,.9)');
      ctx.fillStyle = A; ctx.beginPath(); ctx.arc(0, 42, 32, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.ellipse(18, 22, 22, 12, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hexA(A, 0.35); ctx.beginPath(); ctx.arc(190, -80, 26, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(228, -20, 14, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-185, 40, 18, 0, Math.PI * 2); ctx.fill();
    } else if (cat === 'fashion') {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 180, 220, 30, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, -60, 0, 190); g.addColorStop(0, A2); g.addColorStop(1, A);
      fillRR(ctx, -150, -40, 300, 215, 40, g);
      ctx.strokeStyle = D; ctx.lineWidth = 24; ctx.beginPath(); ctx.arc(0, -40, 92, Math.PI, 0); ctx.stroke();
      fillRR(ctx, -150, -40, 300, 62, 30, D);
      fillRR(ctx, -30, -26, 60, 62, 14, '#fde68a');
      ctx.fillStyle = 'rgba(255,255,255,.3)'; fillRR(ctx, -126, 48, 40, 130, 20, 'rgba(255,255,255,.3)');
    } else if (cat === 'living') {
      const rg = ctx.createRadialGradient(0, 20, 20, 0, 20, 260);
      rg.addColorStop(0, hexA(A, 0.30)); rg.addColorStop(1, hexA(A, 0));
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 20, 260, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 198, 170, 26, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, -90, 0, 200); g.addColorStop(0, A2); g.addColorStop(1, A);
      fillRR(ctx, -100, -86, 200, 290, 44, g);
      fillRR(ctx, -46, -152, 92, 56, 14, D);
      fillRR(ctx, -72, 192, 144, 32, 12, D);
      fillRR(ctx, 58, -56, 22, 230, 11, 'rgba(255,255,255,.3)');
      ctx.fillStyle = '#fff7ed'; ctx.beginPath(); ctx.moveTo(0, -68); ctx.lineTo(20, -36); ctx.lineTo(-20, -36); ctx.closePath(); ctx.fill();
    } else if (cat === 'digital') {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 190, 180, 26, 0, 0, Math.PI * 2); ctx.fill();
      fillRR(ctx, -95, -170, 190, 350, 34, D);
      const g = ctx.createLinearGradient(-72, -150, 72, 150); g.addColorStop(0, A2); g.addColorStop(1, A);
      fillRR(ctx, -74, -148, 148, 300, 22, g);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(0, 170, 9, 0, Math.PI * 2); ctx.fill();
      // charging bolt
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(10, -70); ctx.lineTo(-28, 10); ctx.lineTo(0, 10); ctx.lineTo(-12, 74); ctx.lineTo(30, -10); ctx.lineTo(2, -10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = A; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(160, -80, 36, -0.9, 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(160, -80, 66, -0.9, 0.5); ctx.stroke();
      ctx.fillStyle = hexA(A, 0.4); ctx.beginPath(); ctx.arc(-170, 60, 22, 0, Math.PI * 2); ctx.fill();
    } else if (cat === 'kids') {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 190, 190, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = D; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-40, 30); ctx.quadraticCurveTo(-70, 120, -10, 180); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(80, 98); ctx.quadraticCurveTo(90, 150, 40, 180); ctx.stroke();
      const balloon = (x, y, r, col) => {
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, col); g.addColorStop(1, col);
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 0.86, r, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = D; ctx.beginPath(); ctx.moveTo(x - 10, y + r); ctx.lineTo(x + 10, y + r); ctx.lineTo(x, y + r + 18); ctx.closePath(); ctx.fill();
      };
      balloon(-45, -50, 120, A); balloon(95, 10, 82, A2);
      const star = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); for (let i = 0; i < 8; i++) { const ang = Math.PI * 2 * i / 8; const rad = i % 2 ? r * 0.4 : r; ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad); } ctx.closePath(); ctx.fill(); };
      star(175, -120, 28, '#f59e0b'); star(-185, -20, 20, '#f59e0b');
    } else if (cat === 'pet') {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 190, 200, 28, 0, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createLinearGradient(0, -100, 0, 160); g.addColorStop(0, A2); g.addColorStop(1, A);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 70, 130, 104, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-130, -30, 52, 62, -0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-48, -96, 52, 64, -0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(48, -96, 52, 64, 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(130, -30, 52, 62, 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hexA(D, 0.22);
      ctx.beginPath(); ctx.ellipse(0, 84, 64, 50, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.beginPath(); ctx.ellipse(-132, -36, 16, 22, -0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-50, -102, 15, 20, -0.12, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = hexA(A, 0.16); ctx.beginPath(); ctx.ellipse(0, 180, 210, 28, 0, 0, Math.PI * 2); ctx.fill();
      fillRR(ctx, -150, -70, 300, 230, 26, A2);
      fillRR(ctx, -150, -70, 300, 64, 26, A);
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(-26, -70, 52, 230);
      fillRR(ctx, 28, 78, 86, 46, 12, '#ffffff');
      ctx.fillStyle = A; ctx.font = '800 26px ' + FONT; ctx.textBaseline = 'middle'; ctx.fillText('NEW', 44, 102);
    }
    ctx.restore();
  }

  function renderBulkThumb(canvas, res) {
    const ctx = canvas.getContext('2d');
    const W = 1080, H = 1080;
    const th = THEMES[res.product.category] || THEMES.other;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, th.bg1); bg.addColorStop(0.55, '#ffffff'); bg.addColorStop(1, th.bg2);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = hexA(th.accent, 0.10); ctx.beginPath(); ctx.arc(1010, 70, 200, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hexA(th.accent, 0.08); ctx.beginPath(); ctx.arc(50, 1040, 185, 0, Math.PI * 2); ctx.fill();

    drawBrandMini(ctx, 60, 42, 1, '#0f1e36', '#64748b');

    const disc = Math.round(Number(res.product.discountPct) || 0);
    if (disc > 0) drawPillBadge(ctx, '-' + disc + '%', 1020, 40, th.accent, 1);

    /* 상품 아트 패널 */
    const px = 60, py = 132, pw = 960, ph = 500;
    ctx.save(); ctx.shadowColor = 'rgba(15,30,54,.16)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14;
    fillRR(ctx, px, py, pw, ph, 44, '#ffffff'); ctx.restore();
    const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
    pg.addColorStop(0, th.bg1); pg.addColorStop(1, th.bg2);
    fillRR(ctx, px + 10, py + 10, pw - 20, ph - 20, 36, pg);
    drawCategoryArt(ctx, res.product.category, px + pw / 2, py + ph / 2 + 8, 1, th);

    /* 카테고리 칩 */
    ctx.font = '800 24px ' + FONT;
    const chipText = th.label + ' · ' + catKo(res.product.category);
    const cw = ctx.measureText(chipText).width + 44;
    fillRR(ctx, px + 30, py + 30, cw, 46, 23, 'rgba(255,255,255,.88)');
    ctx.fillStyle = th.dark; ctx.textBaseline = 'middle';
    ctx.fillText(chipText, px + 52, py + 55);

    /* 한국어 상품명 */
    drawHeadline(ctx, res.product.name, 60, 720, 960, 2, 58, 1.16, '#0f1e36', 900);

    /* 현지어 SEO 상품명 (최고 마진 국가) */
    if (res.bestLoc) {
      ctx.font = '600 27px ' + FONT; ctx.fillStyle = '#64748b'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(wrapLines(ctx, res.bestLoc.seoTitle, 960, 1)[0], 62, 842);
    }

    const best = res.best || res.calcRows[0];
    if (best) {
      const c = best.country;
      ctx.font = '700 27px ' + FONT; ctx.fillStyle = th.dark; ctx.textBaseline = 'alphabetic';
      ctx.fillText('권장 정가 · ' + c.name + ' (' + c.currency + ')', 62, 894);
      const priceText = C.fmtLocal(best.listLocal, c);
      let fs = 86;
      ctx.font = '900 ' + fs + 'px ' + FONT;
      while (fs > 52 && ctx.measureText(priceText).width > 620) { fs -= 4; ctx.font = '900 ' + fs + 'px ' + FONT; }
      ctx.fillStyle = th.accent; ctx.textBaseline = 'alphabetic';
      ctx.fillText(priceText, 60, 986);
      ctx.font = '700 25px ' + FONT; ctx.fillStyle = '#475569';
      ctx.fillText('할인가 ' + C.fmtLocal(best.discLocal, c) + ' · 순수익 ' + C.fmtKRW(best.profitKrw) + ' · 실마진 ' + C.fmtPct(best.marginPct), 62, 1036);
    }

    /* CTA */
    ctx.font = '800 30px ' + FONT;
    const cta = 'Shop Now →';
    const cw2 = ctx.measureText(cta).width + 64;
    fillRR(ctx, 1020 - cw2, 906, cw2, 78, 39, '#0f1e36');
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(cta, 1020 - cw2 + 32, 906 + 40);
  }

  /* ═════════════ 반자동 소싱 AI 이미지 3종 변형 ═════════════
   * v1.4.1: 내 상품 사진 업로드(파일 선택·드래그&드롭) → 1080×1080 3종 변형 자동 합성.
   * 사진은 FileReader + Canvas로 브라우저(내 기기)에서만 처리 — 서버 전송 없음 · API 비용 0원. */
  const SEMI_MAX_BYTES = 10 * 1024 * 1024;
  const SEMI_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const SEMI_EXT_RE = /\.(jpe?g|png|webp)$/i;

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      im.src = src;
    });
  }
  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다. 사진 파일을 다시 선택해 주세요.'));
      fr.readAsDataURL(file);
    });
  }
  function formatBytes(n) {
    const b = Number(n) || 0;
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + 'MB';
    if (b >= 1024) return Math.round(b / 1024) + 'KB';
    return b + 'B';
  }
  function validateSemiFile(file) {
    if (!file) return '사진 파일을 선택해 주세요.';
    const type = String(file.type || '').toLowerCase();
    const name = String(file.name || '');
    const typeOk = SEMI_TYPES.indexOf(type) >= 0 || (!type && SEMI_EXT_RE.test(name));
    if (!typeOk) return '지원하지 않는 파일 형식입니다. JPG · PNG · WEBP 사진을 선택해 주세요. (GIF·HEIC·문서 파일은 지원되지 않습니다)';
    if (file.size > SEMI_MAX_BYTES) return '사진 용량이 10MB를 넘습니다(' + formatBytes(file.size) + '). 10MB 이하로 줄여 다시 올려 주세요.';
    return '';
  }
  /* 채우기(cover) / 전체보기(contain) 비율 맞춤 — 라운드 클리핑 유지 */
  function drawCover(ctx, img, x, y, w, h, r, fit, pad) {
    ctx.save();
    if (r) { rr(ctx, x, y, w, h, r); ctx.clip(); }
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (iw && ih) {
      if (fit === 'contain') {
        ctx.fillStyle = pad || '#f1f5f9'; ctx.fillRect(x, y, w, h);
        const scale = Math.min(w / iw, h / ih);
        const dw = iw * scale, dh = ih * scale;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      } else {
        const scale = Math.max(w / iw, h / ih);
        const dw = iw * scale, dh = ih * scale;
        ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      }
    }
    ctx.restore();
  }
  function semiData() {
    return {
      name: $('semiName').value.trim() || '상품명',
      price: $('semiPrice').value.trim() || '',
      badge: $('semiBadge').value.trim(),
      sub: $('semiSub').value.trim()
    };
  }
  async function ensureSemiImage() {
    if (state.semi.img) return state.semi.img;
    const imgs = S.creative && S.creative.state && S.creative.state.sampleImgs;
    if (imgs && imgs[state.semi.sampleIdx]) { state.semi.img = imgs[state.semi.sampleIdx]; return state.semi.img; }
    if (S.creative && S.creative.initSamples) {
      await S.creative.initSamples();
      const again = S.creative.state.sampleImgs;
      if (again && again[state.semi.sampleIdx]) { state.semi.img = again[state.semi.sampleIdx]; return state.semi.img; }
    }
    return null;
  }
  function setSemiSample(idx) {
    state.semi.sampleIdx = idx;
    state.semi.imgIsUpload = false;
    const imgs = S.creative && S.creative.state && S.creative.state.sampleImgs;
    state.semi.img = imgs && imgs[idx] ? imgs[idx] : null;
  }
  function setSemiImageFile(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        loadImage(String(fr.result || '')).then(im => { state.semi.img = im; state.semi.imgIsUpload = true; resolve(im); }).catch(reject);
      };
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      fr.readAsDataURL(file);
    });
  }

  /* 업로드 UI 상태 동기화 (미리보기·파일명·맞춤 토글·샘플 칩) */
  function syncSemiFromState() {
    const up = !!(state.semi.imgIsUpload && state.semi.img);
    const bar = $('semiPhotoBar');
    if (bar) bar.hidden = !up;
    if (up) {
      const th = $('semiPhotoThumb'); if (th) th.src = state.semi.previewSrc || (state.semi.img ? state.semi.img.src : '');
      if ($('semiPhotoName')) { $('semiPhotoName').textContent = state.semi.fileName || '상품 사진'; $('semiPhotoName').title = state.semi.fileName || '상품 사진'; }
      if ($('semiPhotoMeta')) { const mt = (state.semi.fileMetaBase || '') + ' · ' + ((state.semi.fit === 'contain') ? '전체보기' : '채우기'); $('semiPhotoMeta').textContent = mt; $('semiPhotoMeta').title = mt; }
      if ($('semiFileName')) $('semiFileName').textContent = '업로드: ' + (state.semi.fileName || '상품 사진');
      $$('.sample-semi-btn').forEach(x => x.classList.remove('is-active'));
    } else {
      const idx = state.semi.sampleIdx || 0;
      const smp = S.creative && S.creative.SAMPLES && S.creative.SAMPLES[idx];
      if ($('semiFileName')) $('semiFileName').textContent = '샘플 그래픽: ' + (smp ? smp.label : '');
      $$('.sample-semi-btn').forEach(x => x.classList.toggle('is-active', Number(x.getAttribute('data-semi-sample')) === idx));
    }
    $$('.semi-fit-btn').forEach(b => {
      const on = b.getAttribute('data-semi-fit') === (state.semi.fit || 'cover');
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function showSemiUploadMsg(msg) {
    const el = $('semiUploadMsg'); if (!el) return;
    el.hidden = !msg; el.textContent = msg || '';
  }
  /* 업로드한 사진을 숏폼·썸네일 탭과 공유 */
  function pushPhotoToCreative() {
    const cs = S.creative && S.creative.state;
    if (!cs) return;
    if (state.semi.imgIsUpload && state.semi.img) {
      cs.img = state.semi.img; cs.imgIsSample = false; cs.fit = state.semi.fit || 'cover';
      if ($('creativeFileName')) $('creativeFileName').textContent = '업로드: ' + (state.semi.fileName || '상품 사진');
      $$('.sample-img-btn').forEach(x => x.classList.remove('is-active'));
    } else {
      const idx = state.semi.sampleIdx || 0;
      if (S.creative.setSample) S.creative.setSample(idx);
      cs.fit = 'cover';
      const smp = S.creative.SAMPLES && S.creative.SAMPLES[idx];
      if ($('creativeFileName')) $('creativeFileName').textContent = '샘플 그래픽: ' + (smp ? smp.label : '');
      $$('.sample-img-btn').forEach(x => x.classList.toggle('is-active', Number(x.getAttribute('data-sample-img')) === idx));
    }
    const cpanel = $('panel-creative');
    if (cpanel && !cpanel.hidden && S.app && S.app.renderCreative) S.app.renderCreative();
  }
  /* 숏폼·썸네일 탭에서 업로드한 사진을 3종 변형 생성기로 가져오기 */
  function adoptPhotoFromCreative(im, info) {
    if (!im) return;
    state.semi.img = im; state.semi.imgIsUpload = true;
    state.semi.previewSrc = im.src || '';
    state.semi.fileName = (info && info.fileName) || '상품 사진';
    state.semi.fileMetaBase = (info && info.fileMetaBase) || '숏폼·썸네일 탭에서 업로드';
    state.semi.fit = (info && info.fit) || 'cover';
    showSemiUploadMsg('');
    syncSemiFromState();
    renderSemi().catch(() => {});
  }
  /* 숏폼·썸네일 탭에서 샘플을 고르면 3종 변형도 같은 샘플로 */
  function adoptSampleFromCreative(idx) {
    setSemiSample(Number(idx) || 0);
    state.semi.previewSrc = ''; state.semi.fileName = ''; state.semi.fileMetaBase = '';
    showSemiUploadMsg('');
    syncSemiFromState();
    renderSemi().catch(() => {});
  }

  /* 변형 A — 미니멀 화이트 */
  function renderSemiMinimal(canvas, data, img) {
    const ctx = canvas.getContext('2d'); const W = 1080, H = 1080;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    rr(ctx, 28, 28, W - 56, H - 56, 36); ctx.lineWidth = 2; ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 23px ' + FONT; ctx.fillStyle = '#0f1e36';
    ctx.fillText('쇼피메이트 AI', 72, 92);
    ctx.font = '600 20px ' + FONT; ctx.fillStyle = '#94a3b8';
    ctx.fillText('MINIMAL WHITE · 반자동 소싱', 250, 92);
    const ix = 74, iy = 128, iw = 932, ih = 620;
    fillRR(ctx, ix, iy, iw, ih, 34, '#f8fafc');
    drawCover(ctx, img, ix, iy, iw, ih, 34, state.semi.fit, '#f8fafc');
    rr(ctx, ix, iy, iw, ih, 34); ctx.lineWidth = 2; ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
    if (data.badge) {
      ctx.font = '800 32px ' + FONT;
      const tw = ctx.measureText(data.badge).width; const w = tw + 52, h = 60, bx = ix + iw - w - 24, by = iy + 24;
      fillRR(ctx, bx, by, w, h, 30, '#ffffff');
      rr(ctx, bx, by, w, h, 30); ctx.lineWidth = 2.5; ctx.strokeStyle = '#0f1e36'; ctx.stroke();
      ctx.fillStyle = '#0f1e36'; ctx.textBaseline = 'middle';
      ctx.fillText(data.badge, bx + 26, by + h / 2 + 1);
    }
    drawHeadline(ctx, data.name, 74, 818, 932, 2, 64, 1.16, '#0f1e36', 900);
    ctx.font = '900 86px ' + FONT; ctx.fillStyle = '#f97316'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(data.price || ''), 74, 1000);
    if (data.sub) {
      ctx.font = '500 27px ' + FONT; ctx.fillStyle = '#64748b';
      ctx.fillText(wrapLines(ctx, data.sub, 930, 1)[0], 76, 1042);
    }
  }

  /* 변형 B — 오렌지 세일 */
  function renderSemiSale(canvas, data, img) {
    const ctx = canvas.getContext('2d'); const W = 1080, H = 1080;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fb923c'); bg.addColorStop(0.55, '#f97316'); bg.addColorStop(1, '#c2410c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(880, 110, 10, 880, 110, 520);
    rg.addColorStop(0, 'rgba(255,255,255,.34)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = 0.08; ctx.strokeStyle = '#fff'; ctx.lineWidth = 26;
    for (let i = -H; i < W; i += 140) { ctx.beginPath(); ctx.moveTo(i, H); ctx.lineTo(i + H, 0); ctx.stroke(); }
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff'; ctx.font = '800 32px ' + FONT;
    ctx.fillText('쇼피메이트 AI', 70, 92);
    ctx.font = '700 22px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.fillText('MEGA SALE · 반자동 소싱', 70, 128);
    if (data.badge) {
      ctx.beginPath(); ctx.arc(930, 130, 96, 0, Math.PI * 2); ctx.fillStyle = '#fef08a'; ctx.fill();
      ctx.lineWidth = 8; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      let bs = 56; ctx.font = '900 ' + bs + 'px ' + FONT;
      while (bs > 26 && ctx.measureText(data.badge).width > 140) { bs -= 4; ctx.font = '900 ' + bs + 'px ' + FONT; }
      ctx.fillStyle = '#b45309'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(data.badge, 930, 134);
      ctx.textAlign = 'left';
    }
    const ix = 70, iy = 176, iw = 940, ih = 540;
    ctx.save(); ctx.shadowColor = 'rgba(120,53,15,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
    fillRR(ctx, ix, iy, iw, ih, 44, '#ffffff'); ctx.restore();
    drawCover(ctx, img, ix + 10, iy + 10, iw - 20, ih - 20, 36, state.semi.fit, '#ffffff');
    drawHeadline(ctx, data.name, 70, 804, 940, 2, 64, 1.15, '#ffffff', 900);
    ctx.font = '900 100px ' + FONT; ctx.fillStyle = '#fff7ed'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(data.price || ''), 70, 1000);
    if (data.sub) {
      ctx.font = '600 27px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.fillText(wrapLines(ctx, data.sub, 940, 1)[0], 72, 1042);
    }
  }

  /* 변형 C — 네이비 프리미엄 */
  function renderSemiPremium(canvas, data, img) {
    const ctx = canvas.getContext('2d'); const W = 1080, H = 1080;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b1628'); bg.addColorStop(0.5, '#14284a'); bg.addColorStop(1, '#1e3a5f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(540, 420, 40, 540, 420, 620);
    rg.addColorStop(0, 'rgba(250,204,21,.16)'); rg.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    rr(ctx, 30, 30, W - 60, H - 60, 34); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(250,204,21,.55)'; ctx.stroke();
    const star = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); for (let i = 0; i < 8; i++) { const ang = Math.PI * 2 * i / 8; const rad = i % 2 ? r * 0.38 : r; ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad); } ctx.closePath(); ctx.fill(); };
    star(922, 122, 26, 'rgba(250,204,21,.82)');
    star(972, 192, 14, 'rgba(250,204,21,.5)');
    star(120, 152, 15, 'rgba(250,204,21,.45)');
    ctx.textBaseline = 'alphabetic';
    ctx.font = '700 23px ' + FONT; ctx.fillStyle = '#fcd34d';
    ctx.fillText('P R E M I U M   P I C K', 72, 96);
    ctx.font = '600 21px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillText('쇼피메이트 AI · 반자동 소싱', 72, 130);
    if (data.badge) {
      ctx.font = '800 32px ' + FONT;
      const tw = ctx.measureText(data.badge).width; const w = tw + 58, h = 62, bx = 1010 - w, by = 70;
      const g = ctx.createLinearGradient(bx, by, bx + w, by + h); g.addColorStop(0, '#fde68a'); g.addColorStop(1, '#f59e0b');
      fillRR(ctx, bx, by, w, h, 31, g);
      ctx.fillStyle = '#1e293b'; ctx.textBaseline = 'middle';
      ctx.fillText(data.badge, bx + 29, by + h / 2 + 1);
    }
    const ix = 70, iy = 164, iw = 940, ih = 520;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
    fillRR(ctx, ix, iy, iw, ih, 44, '#ffffff'); ctx.restore();
    drawCover(ctx, img, ix + 8, iy + 8, iw - 16, ih - 16, 36, state.semi.fit, '#ffffff');
    rr(ctx, ix, iy, iw, ih, 44); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(250,204,21,.78)'; ctx.stroke();
    drawHeadline(ctx, data.name, 70, 800, 940, 2, 64, 1.15, '#ffffff', 900);
    ctx.font = '900 96px ' + FONT; ctx.fillStyle = '#fcd34d'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(data.price || ''), 70, 1002);
    if (data.sub) {
      ctx.font = '500 27px ' + FONT; ctx.fillStyle = '#cbd5e1';
      ctx.fillText(wrapLines(ctx, data.sub, 940, 1)[0], 72, 1042);
    }
  }

  async function renderSemi() {
    const img = await ensureSemiImage();
    if (!img) return;
    const data = semiData();
    const a = $('cvSemiMinimal'), b = $('cvSemiSale'), c = $('cvSemiPremium');
    if (a) renderSemiMinimal(a, data, img);
    if (b) renderSemiSale(b, data, img);
    if (c) renderSemiPremium(c, data, img);
    state.semi.rendered = true;
    /* v1.4.2 — 가상 모델 컷(초상권 0원) 합성도 같은 '내 상품 사진'(업로드 또는 내장 샘플)을 공유 */
    if (S.vmodel) S.vmodel.setProduct(img, !!state.semi.imgIsUpload);
  }

  /* ═════════════ 전용 부가 서비스 카드 ═════════════ */
  function won(n) { return '₩' + Math.round(n).toLocaleString('en-US'); }
  let addonGradSeq = 0; /* v1.2.1 — 섹션·모달 중복 렌더 시 SVG gradient id 고유화 */
  function addonCardHtml(quotaCount) {
    const A = S.BULK_ADDON;
    const q = A.quotas.find(x => x.count === quotaCount) || A.quotas[0];
    const per = Math.round(q.price / q.count);
    const gid = 'baG' + (++addonGradSeq);
    const sparkle = '<svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="17" fill="url(#' + gid + ')"/>' +
      '<path d="M31 12c1.6 10.2 4.8 14.2 16 16-11.2 1.8-14.4 5.8-16 16-1.6-10.2-4.8-14.2-16-16 11.2-1.8 14.4-5.8 16-16z" fill="#fff"/>' +
      '<path d="M47 36c.8 4.8 2.4 6.6 7.5 7.5-5.1.9-6.7 2.7-7.5 7.5-.8-4.8-2.4-6.6-7.5-7.5 5.1-.9 6.7-2.7 7.5-7.5z" fill="#dbeafe"/></svg>';
    return '<section class="bulk-addon-card" aria-label="원클릭 AI 대량 소싱 부가 서비스">' +
      '<div class="bulk-addon-glow" aria-hidden="true"></div>' +
      '<div class="bulk-addon-head">' +
        '<span class="bulk-addon-ico">' + sparkle + '</span>' +
        '<div class="bulk-addon-badges">' +
          '<span class="ba-badge ba-gold">' + A.badges[0] + '</span>' +
          '<span class="ba-badge ba-blue">' + A.badges[1] + '</span>' +
          '<span class="ba-badge ba-line">' + A.badges[2] + '</span>' +
        '</div>' +
        '<h3 class="bulk-addon-title">' + A.name + '</h3>' +
        '<p class="bulk-addon-tag">' + A.tagline + '</p>' +
        '<p class="bulk-addon-desc">' + A.desc + '</p>' +
      '</div>' +
      '<ul class="bulk-addon-feats">' + A.features.map(f => '<li>' + f + '</li>').join('') +
        (A.soon && A.soon.length ? A.soon.map(f => '<li class="is-soon">' + f + ' <span class="soon-badge">2단계 예정</span></li>').join('') : '') + '</ul>' +
      '<div class="bulk-addon-quota">' +
        '<span class="bulk-addon-quota-label">' + '월간 상품 등록권' + '</span>' +
        '<div class="bulk-quota-chips" role="group" aria-label="월간 상품 등록권 수량 선택">' +
          A.quotas.map(x => '<button class="quota-chip' + (x.count === q.count ? ' is-active' : '') + '" data-addon-quota="' + x.count + '" type="button" aria-pressed="' + (x.count === q.count) + '">' + x.count + '건</button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="bulk-addon-price">' +
        '<div class="bulk-addon-base">' + A.basePrice + ' <small>' + A.period + '</small></div>' +
        '<p class="bulk-addon-preview" data-addon-preview="bulk">선택: <strong>월간 등록권 ' + q.count + '건</strong> · 예상 월 요금 <strong>' + won(q.price) + '</strong> (VAT 별도) · 건당 ' + won(per) + ' <span class="bulk-addon-preview-note">— 결제 예정 금액 (서버 확정가 · 포트원 + KG이니시스 · 키 등록 대기)</span></p>' +
      '</div>' +
      '<button class="btn btn-primary btn-lg btn-block bulk-addon-cta" data-addon-cta type="button">✦ ' + A.cta + '</button>' +
      '<p class="bulk-addon-foot">유료 플랜(STARTER/PRO/BUSINESS) 구독자 전용 부가 서비스 · 결제: 포트원(PortOne V2) + KG이니시스 · PG 심사·키 등록 대기</p>' +
    '</section>';
  }

  function renderAddon() {
    ['bulkAddonSection', 'bulkAddonModal'].forEach(id => {
      const el = $(id);
      if (el) el.innerHTML = addonCardHtml(state.addonQuota);
    });
  }

  function bindAddon() {
    ['bulkAddonSection', 'bulkAddonModal'].forEach(id => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-addon-quota]');
        if (chip) {
          state.addonQuota = Number(chip.getAttribute('data-addon-quota')) || 100;
          renderAddon();
          const q = S.BULK_ADDON.quotas.find(x => x.count === state.addonQuota);
          toast('월간 상품 등록권 ' + state.addonQuota + '건 선택 — 예상 월 요금 ' + won(q.price) + ' (VAT 별도)');
          return;
        }
        if (e.target.closest('[data-addon-cta]')) {
          /* v1.4.0 — 부가 서비스 결제(단건): 서버 로그인 → 설정 시 결제창 / 키 등록 대기 시 안내 모달 */
          if (S.billing && S.billing.startAddon) {
            S.billing.startAddon('bulk', state.addonQuota);
            return;
          }
          const ok = await S.app.copyText('uuyt556@gmail.com');
          toast(ok ? '도입 문의 이메일 uuyt556@gmail.com 을 복사했습니다 ✓ (원클릭 AI 대량 소싱 · ' + state.addonQuota + '건)' : '도입 문의: uuyt556@gmail.com', 3200);
        }
      });
    });
    renderAddon();
  }

  /* ═════════════ 이벤트 바인딩 ═════════════ */
  function populateBulkCountries() {
    const wrap = $('bulkCountries');
    if (!wrap) return;
    wrap.innerHTML = S.COUNTRIES.map(c =>
      '<label class="chip"><input type="checkbox" value="' + c.code + '"' + (state.codes.includes(c.code) ? ' checked' : '') + '><span>' + c.flag + ' ' + c.name + '</span></label>'
    ).join('');
  }

  function bindBulk() {
    populateBulkCountries();

    $('btnBulkSample5').addEventListener('click', () => {
      $('bulkInput').value = S.BULK_SAMPLES.join('\n');
      toast('예시 5상품을 불러왔습니다 — 「⚡ 원클릭 AI 대량 소싱 실행」을 눌러 보세요');
    });

    $('btnBulkClear').addEventListener('click', () => {
      $('bulkInput').value = '';
      $('bulkResults').innerHTML = '<div class="empty"><div class="empty-ico">⚡</div><strong>대량 소싱 결과가 여기에 표시됩니다</strong><p>왼쪽에 상품을 입력하거나 「⚡ 예시 5상품 불러오기」 후 <b>원클릭 AI 대량 소싱 실행</b>을 누르세요.</p></div>';
      $('btnBulkExportCsv').disabled = true; if ($('btnBulkExportXlsx')) $('btnBulkExportXlsx').disabled = true; $('btnBulkDlAllPng').disabled = true;
      $('bulkBadge').className = 'pill pill-blue'; $('bulkBadge').textContent = '대기';
      $('bulkSub').textContent = '아직 실행 전입니다. 예시 5상품을 불러오고 실행해 보세요.';
      $('bulkProgress').hidden = true;
      state.results = [];
    });

    $('btnBulkImportMargin').addEventListener('click', () => {
      const st = S.app.getState();
      const list = [];
      const push = (p) => { if (p && p.name && !list.some(x => x.name === p.name && Number(x.costKrw) === Number(p.costKrw))) list.push(p); };
      if (st.current && st.current.product) push(st.current.product);
      if (st.batch && st.batch.products) st.batch.products.forEach(push);
      if (!list.length) { toast('마진 탭에 가져올 상품이 없습니다'); return; }
      $('bulkInput').value = list.map(p => productToLine({
        name: p.name, costKrw: Number(p.costKrw) || 0, weightG: Number(p.weightG) || 500,
        category: p.category || 'other', features: p.features || ''
      })).join('\n');
      toast('마진 탭 상품 ' + list.length + '개를 불러왔습니다' + (st.batch && st.batch.products && st.batch.products.length ? ' (현재 입력 + CSV 일괄 상품)' : ''));
    });

    $('bulkCsvFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      S.xlsx.readFileAsCsv(file).then((text) => {
        const parsed = productsFromBulkCsv(text);
        if (!parsed.products.length) { toast('파일에서 상품을 찾지 못했습니다: ' + (parsed.errors[0] || ''), 3200); return; }
        $('bulkInput').value = parsed.products.map(productToLine).join('\n');
        toast(file.name + ' — 상품 ' + parsed.products.length + '개를 불러왔습니다' + (parsed.errors.length ? ' · 건너뜀 ' + parsed.errors.length + '행' : ''));
      }).catch((err) => {
        toast('파일을 읽지 못했습니다: ' + (err && err.message ? err.message : err) + ' — CSV(UTF-8)로 다시 시도해 주세요', 4000);
      });
      e.target.value = '';
    });

    $('btnBulkAllCountries').addEventListener('click', () => { $$('#bulkCountries input').forEach(i => { i.checked = true; }); toast('전체 8개국을 선택했습니다'); });
    $('btnBulkDefaultCountries').addEventListener('click', () => { $$('#bulkCountries input').forEach(i => { i.checked = ['SG', 'PH', 'VN', 'TH'].includes(i.value); }); toast('기본 4개국(SG·PH·VN·TH)을 선택했습니다'); });

    $('btnBulkRun').addEventListener('click', () => runPipeline());
    $('btnBulkExportCsv').addEventListener('click', exportBulkCsv);
    if ($('btnBulkExportXlsx')) $('btnBulkExportXlsx').addEventListener('click', exportBulkXlsx);

    $('btnBulkDlAllPng').addEventListener('click', async () => {
      if (!state.results.length) { toast('먼저 대량 소싱을 실행하세요'); return; }
      const cards = $$('#bulkResults .bulk-card');
      let n = 0;
      for (let i = 0; i < state.results.length; i++) {
        const canvas = cards[i] && cards[i].querySelector('canvas.bulk-thumb');
        if (!canvas || !state.results[i].thumbReady) continue;
        await S.creative.downloadPng(canvas, state.results[i].thumbName);
        n++;
        await sleep(260);
      }
      toast('1:1 썸네일 ' + n + '장 PNG 저장을 시작했습니다');
    });

    $('bulkResults').addEventListener('click', async (e) => {
      const dl = e.target.closest('[data-bulk-dl]');
      if (dl) {
        const i = Number(dl.getAttribute('data-bulk-dl'));
        const res = state.results[i]; if (!res) return;
        const canvas = dl.closest('.bulk-card').querySelector('canvas.bulk-thumb');
        if (!canvas || !res.thumbReady) { toast('썸네일이 아직 생성되지 않았습니다'); return; }
        await S.creative.downloadPng(canvas, res.thumbName);
        toast(res.thumbName + ' PNG를 저장했습니다');
        return;
      }
      const cp = e.target.closest('[data-bulk-copy]');
      if (cp) {
        const [iStr, code, field] = cp.getAttribute('data-bulk-copy').split('|');
        const res = state.results[Number(iStr)]; if (!res) return;
        const r = res.localized[code]; if (!r) return;
        let text = '';
        if (field === 'seo') text = r.seoTitle;
        else if (field === 'points') text = r.points.map((p, k) => (k + 1) + '. ' + p).join('\n');
        else if (field === 'desc') text = r.description;
        else if (field === 'tags') text = r.hashtags.join(' ');
        const ok = await S.app.copyText(text);
        const label = cp.textContent;
        cp.textContent = ok ? '✓ 복사됨' : '복사 실패';
        setTimeout(() => { cp.textContent = label; }, 1400);
        toast(ok ? '복사되었습니다 ✓' : '복사에 실패했습니다');
      }
    });
  }

  function bindSemi() {
    const fileInput = $('semiFile');
    const drop = $('semiDrop');
    if (!fileInput || !drop) return;

    async function handleSemiFile(file) {
      const err = validateSemiFile(file);
      if (err) { showSemiUploadMsg(err); toast(err, 3600); return; }
      showSemiUploadMsg('');
      let dataUrl, im;
      try { dataUrl = await readAsDataURL(file); }
      catch (e) { const m = (e && e.message) || '파일을 읽지 못했습니다.'; showSemiUploadMsg(m); toast(m, 3200); return; }
      try { im = await loadImage(dataUrl); }
      catch (e) {
        const m = '이미지를 불러오지 못했습니다. 파일이 손상됐거나 지원하지 않는 형식일 수 있습니다. JPG · PNG · WEBP 사진으로 다시 시도해 주세요.';
        showSemiUploadMsg(m); toast(m, 3600); return;
      }
      state.semi.img = im; state.semi.imgIsUpload = true;
      state.semi.previewSrc = dataUrl;
      state.semi.fileName = file.name || '상품 사진';
      state.semi.fileMetaBase = (im.naturalWidth || im.width) + ' × ' + (im.naturalHeight || im.height) + 'px · ' + formatBytes(file.size);
      syncSemiFromState();
      pushPhotoToCreative();
      await renderSemi();
      toast('업로드한 사진으로 3종 변형을 합성했습니다');
    }

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleSemiFile(file);
      e.target.value = '';
    });

    /* 드래그 & 드롭 */
    const hasFiles = (e) => {
      const dt = e.dataTransfer;
      if (!dt) return false;
      const types = Array.from(dt.types || []);
      return types.indexOf('Files') >= 0 || (dt.files && dt.files.length > 0);
    };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, (e) => {
      e.preventDefault(); e.stopPropagation();
      drop.classList.add('is-drag');
      if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'copy'; } catch (err) { /* ignore */ } }
    }));
    ['dragleave', 'dragend'].forEach(ev => drop.addEventListener(ev, (e) => {
      e.preventDefault(); drop.classList.remove('is-drag');
    }));
    drop.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      drop.classList.remove('is-drag');
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) handleSemiFile(files[0]);
    });
    /* 페이지 밖으로 사진을 떨어뜨렸을 때 브라우저가 파일을 새 창으로 열지 않도록 */
    window.addEventListener('dragover', (e) => { if (hasFiles(e) && drop.closest('.is-active')) e.preventDefault(); });
    window.addEventListener('drop', (e) => { if (hasFiles(e) && drop.closest('.is-active')) e.preventDefault(); });

    /* 영역 클릭·키보드로도 파일 선택창 열기 */
    drop.addEventListener('click', (e) => { if (!e.target.closest('label')) fileInput.click(); });
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    const dropLbl = drop.querySelector('label');
    if (dropLbl) dropLbl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });

    /* 사진 제거 → 기본 일러스트로 복귀 */
    const rm = $('btnSemiRemovePhoto');
    if (rm) rm.addEventListener('click', async () => {
      state.semi.imgIsUpload = false; state.semi.img = null;
      state.semi.previewSrc = ''; state.semi.fileName = ''; state.semi.fileMetaBase = '';
      state.semi.fit = 'cover';
      showSemiUploadMsg('');
      await ensureSemiImage().catch(() => {});
      setSemiSample(state.semi.sampleIdx || 0);
      await ensureSemiImage().catch(() => {});
      syncSemiFromState();
      pushPhotoToCreative();
      await renderSemi().catch(() => {});
      toast('사진을 제거하고 기본 일러스트로 되돌렸습니다');
    });

    /* 채우기(cover) / 전체보기(contain) 토글 */
    $$('.semi-fit-btn').forEach(b => b.addEventListener('click', async () => {
      const fit = b.getAttribute('data-semi-fit') === 'contain' ? 'contain' : 'cover';
      if (state.semi.fit === fit) return;
      state.semi.fit = fit;
      syncSemiFromState();
      pushPhotoToCreative();
      if (state.semi.rendered) await renderSemi().catch(() => {});
      toast(fit === 'contain' ? '사진 전체가 보이도록 맞췄습니다 (전체보기)' : '사진이 영역을 꽉 채우도록 맞췄습니다 (채우기)');
    }));

    $$('.sample-semi-btn').forEach(b => b.addEventListener('click', async () => {
      const idx = Number(b.getAttribute('data-semi-sample'));
      setSemiSample(idx);
      state.semi.previewSrc = ''; state.semi.fileName = ''; state.semi.fileMetaBase = '';
      showSemiUploadMsg('');
      await ensureSemiImage().catch(() => {});
      syncSemiFromState();
      pushPhotoToCreative();
      await renderSemi();
      toast('샘플 그래픽으로 3종 변형을 다시 그렸습니다');
    }));

    ['semiName', 'semiPrice', 'semiBadge', 'semiSub'].forEach(id => {
      const el = $(id); if (!el) return;
      const h = () => { if (state.semi.rendered) renderSemi(); };
      el.addEventListener('input', h);
      el.addEventListener('change', h);
    });

    $('btnSemiGenerate').addEventListener('click', async () => {
      const btn = $('btnSemiGenerate'); const old = btn.textContent;
      btn.disabled = true; btn.textContent = '생성 중…';
      try {
        await renderSemi();
        toast('반자동 소싱 AI 이미지 3종 변형(미니멀 화이트 · 오렌지 세일 · 네이비 프리미엄)을 생성했습니다');
      } catch (err) {
        toast('이미지 합성에 실패했습니다. 다른 사진으로 다시 시도해 주세요', 3200);
      } finally { btn.disabled = false; btn.textContent = old; }
    });

    const files = { minimal: 'shopeemate-semi-minimal-white.png', sale: 'shopeemate-semi-orange-sale.png', premium: 'shopeemate-semi-navy-premium.png' };
    const ids = { minimal: 'cvSemiMinimal', sale: 'cvSemiSale', premium: 'cvSemiPremium' };
    $$('[data-semi-dl]').forEach(b => b.addEventListener('click', async () => {
      const k = b.getAttribute('data-semi-dl');
      const cv = $(ids[k]); if (!cv) return;
      try { await renderSemi(); } catch (e) { /* 현재 캔버스로 저장 */ }
      await S.creative.downloadPng(cv, files[k]);
      toast(files[k] + ' PNG(1080×1080)를 저장했습니다');
    }));

    syncSemiFromState();
  }

  function onShow() {
    if (!state.semi.rendered) renderSemi().catch(() => {});
  }

  function init() {
    if (!$('panel-bulk')) return;
    bindBulk();
    bindSemi();
    bindAddon();
    /* v1.4.2 — 가상 모델 컷 (초상권 0원 · AI 생성 가상 모델) 패널 */
    if (S.vmodel && S.vmodel.init) S.vmodel.init().catch(() => {});
  }

  S.bulk = {
    init, onShow, runPipeline, exportBulkCsv, exportBulkXlsx, renderSemi, renderAddon,
    adoptPhotoFromCreative, adoptSampleFromCreative, validateSemiFile,
    parseBulkText, parseBulkCsv: productsFromBulkCsv, catKey, catKo,
    bulkExportRows, renderBulkThumb,
    /* v1.5.0 — 소싱 수집(URL 목록)·수익성 필터 모듈(js/sourcing.js)에서 공유 */
    productToLine, selectedBulkCountries,
    getState: () => state,
    getAddonQuota: () => state.addonQuota
  };
})();
