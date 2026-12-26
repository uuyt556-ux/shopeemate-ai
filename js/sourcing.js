/* 쇼피메이트 AI v1.5.0 — 소싱 수집 · 필터 (탭 4 · 원클릭 대량 소싱)
 *  ① 통합 빠른 검색 링크 — 검색어 입력 → 쿠팡 · 네이버쇼핑 · 1688 · 알리익스프레스 검색 결과를 새 탭으로 열기 (CORS 크롤링 없음 · 합법 · 즉시 사용)
 *  ② URL 목록 직접 붙여넣기 — 상품 URL을 줄바꿈으로 붙여넣어 출처별로 정리하고 대량 소싱 상품 목록으로 추가
 *  ③ 수익성 필터 — 입력·업로드된 상품 목록을 8개국(선택 국가) 마진으로 자동 분석해
 *     최소 마진율(%) · 최대 매입가(원) · 수익성 낮은 상품 숨기기(최고 실마진율 10% 미만 · 적자) 필터 + 결과 CSV/.xlsx 내보내기
 *  ※ 쿠팡·네이버 실시간 자동 크롤링, 쇼피 Open API 주문·재고 자동 동기화는 공식 API 승인·백엔드 서버 연동 후 2단계 지원 예정 (UI 에 명시)
 */
(function () {
  'use strict';
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };
  const num = (v) => { const n = Number(String(v === null || v === undefined ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : NaN; };

  /* ───────── ① 통합 빠른 검색 링크 ───────── */
  const QUICK = {
    coupang: { label: '쿠팡', url: () => 'https://www.coupang.com/np/search?q=' },
    naver: { label: '네이버쇼핑', url: () => 'https://search.shopping.naver.com/search/all?query=' },
    '1688': { label: '1688', url: () => 'https://s.1688.com/selloffer/offer_search.htm?charset=utf8&keywords=' },
    aliexpress: { label: '알리익스프레스', url: () => 'https://ko.aliexpress.com/w/wholesale-' }
  };
  function quickUrl(kind, term) {
    const q = String(term || '').trim();
    if (!q || !QUICK[kind]) return '';
    if (kind === 'aliexpress') return QUICK[kind].url() + encodeURIComponent(q).replace(/%20/g, '-') + '.html';
    return QUICK[kind].url() + encodeURIComponent(q);
  }
  function defaultPreviewText() { return '검색어를 입력하고 버튼을 누르면 새 탭에서 검색 결과가 열립니다.'; }
  function updateQuickPreview() {
    const el = $('quickSearchPreview');
    const inp = $('quickSearchInput');
    if (!el || !inp) return;
    const q = inp.value.trim();
    el.innerHTML = q ? '검색어 <strong>' + esc(q) + '</strong> — 쿠팡 · 네이버쇼핑 · 1688 · 알리익스프레스 4곳 검색 링크가 준비되었습니다.' : defaultPreviewText();
  }
  function openQuick(kind) {
    const inp = $('quickSearchInput');
    const q = inp ? inp.value.trim() : '';
    if (!q) { toast('검색어를 먼저 입력하세요 (예: 제주 감귤)'); if (inp) inp.focus(); return ''; }
    const url = quickUrl(kind, q);
    if (!url) return '';
    let opened = null;
    try { opened = window.open(url, '_blank', 'noopener'); } catch (e) { opened = null; }
    const el = $('quickSearchPreview');
    if (el) el.innerHTML = '새 탭에서 열기: <a class="quick-open-link" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(QUICK[kind].label) + ' 검색 · ' + esc(url) + '</a>';
    toast(QUICK[kind].label + ' 검색을 새 탭에서 열었습니다: “' + q + '”');
    return url;
  }

  /* ───────── ② URL 목록 ───────── */
  const SOURCES = [
    ['coupang', '쿠팡', /coupang\.com$/i],
    ['naver', '네이버', /naver\.com$/i],
    ['1688', '1688', /1688\.com$/i],
    ['aliexpress', '알리익스프레스', /aliexpress\.com$/i],
    ['taobao', '타오바오', /taobao\.com$/i],
    ['tmall', '티몰', /tmall\.com$/i],
    ['other', '기타', /.*/]
  ];
  function sourceOf(url) {
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch (e) { host = ''; }
    for (const [id, label, re] of SOURCES) { if (re.test(host)) return { id, label }; }
    return { id: 'other', label: '기타' };
  }
  function parseUrls(text) {
    const lines = String(text || '').split(/\r?\n/);
    const items = [], invalid = [];
    const seen = {};
    lines.forEach((line, i) => {
      const raw = line.trim();
      if (!raw) return;
      const m = raw.match(/https?:\/\/[^\s<>"']+/i);
      if (!m) { invalid.push({ line: i + 1, raw: raw.slice(0, 60) }); return; }
      const url = m[0].replace(/[),.;]+$/, '');
      if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(url)) { invalid.push({ line: i + 1, raw: raw.slice(0, 60) }); return; }
      if (seen[url]) return;
      seen[url] = true;
      const src = sourceOf(url);
      items.push({ url, source: src.id, sourceLabel: src.label, line: i + 1 });
    });
    return { items, invalid };
  }
  const state = { parsed: null, added: {}, filter: { lastInput: null, products: [], rows: [], filtered: [], summary: '' } };

  function renderParsed(res) {
    const box = $('bulkUrlParsed');
    if (!box) return;
    if (!res || (!res.items.length && !res.invalid.length)) {
      box.innerHTML = '<p class="muted sourcing-empty">붙여넣은 URL을 분석하면 출처(쿠팡·네이버·1688·알리익스프레스)별로 정리됩니다.</p>';
      return;
    }
    const counts = {};
    res.items.forEach(it => { counts[it.sourceLabel] = (counts[it.sourceLabel] || 0) + 1; });
    const countTxt = Object.keys(counts).map(k => k + ' ' + counts[k] + '개').join(' · ');
    let html = '<div class="url-parsed-head"><strong>URL ' + res.items.length + '개 인식</strong>' + (countTxt ? '<span>' + esc(countTxt) + '</span>' : '') + '</div>';
    if (res.items.length) {
      html += '<ul class="url-list">' + res.items.map((it, i) =>
        '<li><span class="url-src url-src-' + it.source + '">' + esc(it.sourceLabel) + '</span>' +
        '<a href="' + esc(it.url) + '" target="_blank" rel="noopener" title="' + esc(it.url) + '">' + esc(it.url.replace(/^https?:\/\//, '').slice(0, 58)) + (it.url.length > 66 ? '…' : '') + '</a>' +
        (state.added[it.url] ? '<span class="url-added">✓ 추가됨</span>' : '') + '</li>').join('') + '</ul>';
    }
    if (res.invalid.length) {
      html += '<p class="url-invalid">⚠ URL이 아닌 줄 ' + res.invalid.length + '개는 건너뜁니다 (예: ' + res.invalid.length + '번째 줄 “' + esc(res.invalid[0].raw) + '”)</p>';
    }
    box.innerHTML = html;
    const addBtn = $('btnBulkUrlAdd');
    if (addBtn) addBtn.disabled = !res.items.length;
  }

  function runUrlParse(showToast) {
    const ta = $('bulkUrlInput');
    const res = parseUrls(ta ? ta.value : '');
    state.parsed = res;
    renderParsed(res);
    const addBtn = $('btnBulkUrlAdd');
    if (addBtn) addBtn.disabled = !res.items.length;
    if (showToast) {
      toast(res.items.length ? 'URL ' + res.items.length + '개를 분석했습니다' + (res.invalid.length ? ' (URL 아님 ' + res.invalid.length + '줄 건너뜀)' : '') : '붙여넣은 목록에서 URL을 찾지 못했습니다', 3200);
    }
    return res;
  }

  function addUrlsToBulk() {
    const res = state.parsed || runUrlParse(false);
    const items = (res.items || []).filter(it => !state.added[it.url]);
    if (!items.length) { toast(res.items && res.items.length ? '이미 상품 목록에 추가한 URL입니다' : '먼저 URL 목록을 붙여넣고 「URL 분석」을 눌러 주세요'); return 0; }
    const bulkInput = $('bulkInput');
    if (!bulkInput) return 0;
    const base = bulkInput.value.trim();
    const lines = items.map((it, i) => {
      state.added[it.url] = true;
      return '[' + it.sourceLabel + '] 상품명 입력 #' + (i + 1) + ', 0, 500, 기타, URL: ' + it.url;
    });
    bulkInput.value = (base ? base + '\n' : '') + lines.join('\n');
    renderParsed(res);
    refreshFilter(true);
    toast('URL ' + items.length + '개를 상품 목록에 추가했습니다 — 상품명·원가를 채운 뒤 「⚡ 원클릭 AI 대량 소싱 실행」을 누르세요', 3800);
    return items.length;
  }

  /* ───────── ③ 수익성 필터 ───────── */
  function selectedCountries() {
    if (S.bulk && S.bulk.selectedBulkCountries) {
      const codes = S.bulk.selectedBulkCountries();
      if (codes.length) return codes;
    }
    return ['SG', 'PH', 'VN', 'TH'];
  }
  function readFilter() {
    const minEl = $('fltMinMargin'), maxEl = $('fltMaxCost'), lowEl = $('fltHideLow');
    const minV = minEl ? num(minEl.value) : NaN;
    const maxV = maxEl ? num(maxEl.value) : NaN;
    return {
      minMargin: isFinite(minV) && minV > 0 ? minV : null,
      maxCost: isFinite(maxV) && maxV > 0 ? maxV : null,
      hideLow: !!(lowEl && lowEl.checked)
    };
  }

  function refreshFilter(force) {
    const inp = $('bulkInput');
    if (!inp || !$('bulkFilterCard')) return state.filter;
    const text = inp.value;
    const f = readFilter();
    const key = text + '|' + f.minMargin + '|' + f.maxCost + '|' + f.hideLow + '|' + selectedCountries().join(',');
    if (!force && key === state.filter.lastInput) return state.filter;
    state.filter.lastInput = key;

    const settings = S.app.getState().settings;
    const parsed = (S.bulk && S.bulk.parseBulkText) ? S.bulk.parseBulkText(text) : { products: [], errors: [] };
    const products = parsed.products || [];
    const codes = selectedCountries();
    const rows = products.map((p, i) => {
      const cal = C.calcAll(settings, p);
      const picked = cal.rows.filter(r => codes.includes(r.code));
      let best = null;
      picked.forEach(r => {
        if (r.feasible && (!best || r.marginPct > best.marginPct + 1e-9 || (Math.abs(r.marginPct - best.marginPct) < 1e-9 && r.profitKrw > best.profitKrw))) best = r;
      });
      const margin = best ? best.marginPct : null;
      const profit = best ? best.profitKrw : null;
      const reasons = [];
      if (f.minMargin !== null && (margin === null || margin < f.minMargin)) reasons.push('최소 마진율 미달');
      if (f.maxCost !== null && p.costKrw > f.maxCost) reasons.push('최대 매입가 초과');
      if (f.hideLow && (margin === null || margin < 10 || profit === null || profit <= 0 || profit < 1500)) reasons.push('수익성 낮음');
      return { idx: i, product: p, best, margin, profit, reasons, visible: reasons.length === 0 };
    });
    const visible = rows.filter(r => r.visible);
    const excluded = rows.filter(r => !r.visible);
    const cMargin = rows.filter(r => r.reasons[0] === '최소 마진율 미달').length;
    const cCost = rows.filter(r => r.reasons[0] === '최대 매입가 초과').length;
    const cLow = rows.filter(r => r.reasons[0] === '수익성 낮음').length;

    state.filter.products = products;
    state.filter.rows = rows;
    state.filter.filtered = visible.map(r => r.product);
    state.filter.summary = { total: rows.length, shown: visible.length, excluded: excluded.length, cMargin, cCost, cLow };

    const tbody = $('filterTbody');
    if (tbody) {
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="muted">' + (parsed.errors && parsed.errors.length ? esc(parsed.errors[0]) : '아직 상품이 없습니다 — 위 「① 상품 목록」에 입력하거나 불러오면 자동으로 분석됩니다.') + '</td></tr>';
      } else if (!visible.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="muted">필터를 통과한 상품이 없습니다 (전체 ' + rows.length + '개 모두 제외) — 필터 기준을 낮춰 보세요.</td></tr>';
      } else {
        tbody.innerHTML = visible.map(r => {
          const c = r.best ? r.best.country : null;
          return '<tr data-flt-row="' + r.idx + '">' +
            '<td class="num">' + (r.idx + 1) + '</td>' +
            '<td><strong>' + esc(r.product.name) + '</strong><small class="flt-sub">' + esc(S.bulk.catKo(r.product.category || 'other')) + ' · 무게 ' + C.fmtNum(r.product.weightG) + 'g · 목표 마진 ' + C.fmtNum(r.product.targetMarginPct, 1) + '% · 할인 ' + C.fmtNum(r.product.discountPct, 1) + '%</small></td>' +
            '<td class="num">' + C.fmtKRW(r.product.costKrw) + '</td>' +
            '<td class="num">' + C.fmtNum(r.product.weightG) + 'g</td>' +
            '<td>' + (c ? '<span class="flag">' + c.flag + '</span> ' + c.name : '<span class="muted">—</span>') + '</td>' +
            '<td class="num"><span class="margin-chip">' + (r.margin === null ? '—' : C.fmtPct(r.margin)) + '</span></td>' +
            '<td class="num ' + (r.profit !== null && r.profit < 0 ? 'neg' : '') + '">' + (r.profit === null ? '—' : C.fmtKRW(r.profit)) + '</td>' +
            '<td><span class="flt-badge is-pass">✓ 표시</span></td></tr>';
        }).join('');
      }
    }
    const sumEl = $('filterSummary');
    if (sumEl) {
      sumEl.textContent = rows.length
        ? '전체 ' + rows.length + '개 → 표시 ' + visible.length + '개 · 제외 ' + excluded.length + '개 (최소 마진율 미달 ' + cMargin + ' · 최대 매입가 초과 ' + cCost + ' · 수익성 낮음 ' + cLow + ')'
        : '상품 목록을 입력하거나 CSV·엑셀을 업로드하면 자동으로 분석됩니다.';
    }
    const badge = $('bulkFilterBadge');
    if (badge) badge.textContent = rows.length ? ('표시 ' + visible.length + ' / 전체 ' + rows.length + '개') : '상품 0개';
    const csvBtn = $('btnFltExportCsv'), xlsxBtn = $('btnFltExportXlsx');
    if (csvBtn) csvBtn.disabled = !visible.length;
    if (xlsxBtn) xlsxBtn.disabled = !visible.length;
    return state.filter;
  }

  function exportFilterCsv() {
    const filtered = state.filter.filtered || [];
    if (!filtered.length) { toast('먼저 상품 목록을 입력하고 필터를 통과한 상품을 만드세요'); return; }
    const settings = S.app.getState().settings;
    const rows = C.exportRows(filtered, settings);
    const name = 'shopeemate-filtered-products-v' + S.VERSION + '.csv';
    C.downloadText(name, C.toCsv(rows), 'text/csv');
    toast(name + ' — 필터 통과 상품 ' + filtered.length + '개 × 8개국 CSV를 내보냈습니다');
  }
  async function exportFilterXlsx() {
    const filtered = state.filter.filtered || [];
    if (!filtered.length) { toast('먼저 상품 목록을 입력하고 필터를 통과한 상품을 만드세요'); return; }
    const btn = $('btnFltExportXlsx');
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '엑셀 생성 중…'; }
    const settings = S.app.getState().settings;
    const name = 'shopeemate-filtered-products-v' + S.VERSION + '.xlsx';
    try {
      const res = await S.xlsx.exportMargin(filtered, settings, { filename: name });
      toast(name + ' — 필터 통과 상품 ' + res.products + '개 × 8개국 = ' + res.rows + '행 엑셀을 내보냈습니다', 3600);
    } catch (err) {
      C.downloadText('shopeemate-filtered-products-v' + S.VERSION + '.csv', C.toCsv(C.exportRows(filtered, settings)), 'text/csv');
      toast('엑셀 생성에 실패해 CSV로 대신 저장했습니다 — ' + (err && err.message ? err.message : err), 4200);
    } finally {
      if (btn) { btn.textContent = old; btn.disabled = !(state.filter.filtered || []).length; }
    }
  }

  function resetFilter() {
    if ($('fltMinMargin')) $('fltMinMargin').value = '';
    if ($('fltMaxCost')) $('fltMaxCost').value = '';
    if ($('fltHideLow')) $('fltHideLow').checked = false;
    refreshFilter(true);
    toast('수익성 필터를 초기화했습니다');
  }

  /* ───────── 이벤트 바인딩 ───────── */
  function bind() {
    const qInput = $('quickSearchInput');
    if (qInput) qInput.addEventListener('input', updateQuickPreview);
    if (qInput) qInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); openQuick('coupang'); } });
    document.querySelectorAll('.quick-btn[data-quick]').forEach(btn => {
      btn.addEventListener('click', () => openQuick(btn.getAttribute('data-quick')));
    });
    if ($('btnBulkUrlParse')) $('btnBulkUrlParse').addEventListener('click', () => runUrlParse(true));
    if ($('btnBulkUrlAdd')) $('btnBulkUrlAdd').addEventListener('click', addUrlsToBulk);
    if ($('btnBulkUrlClear')) $('btnBulkUrlClear').addEventListener('click', () => {
      if ($('bulkUrlInput')) $('bulkUrlInput').value = '';
      state.parsed = null;
      renderParsed(null);
      const addBtn = $('btnBulkUrlAdd'); if (addBtn) addBtn.disabled = true;
    });
    const urlTa = $('bulkUrlInput');
    if (urlTa) urlTa.addEventListener('input', () => { if (urlTa.value.trim() === '') { state.parsed = null; renderParsed(null); } });

    /* 필터 */
    const bulkInput = $('bulkInput');
    if (bulkInput) bulkInput.addEventListener('input', () => refreshFilter(true));
    ['fltMinMargin', 'fltMaxCost'].forEach(id => {
      const el = $(id);
      if (el) { el.addEventListener('input', () => refreshFilter(true)); el.addEventListener('change', () => refreshFilter(true)); }
    });
    if ($('fltHideLow')) $('fltHideLow').addEventListener('change', () => refreshFilter(true));
    if ($('btnFltReset')) $('btnFltReset').addEventListener('click', resetFilter);
    if ($('btnFltExportCsv')) $('btnFltExportCsv').addEventListener('click', exportFilterCsv);
    if ($('btnFltExportXlsx')) $('btnFltExportXlsx').addEventListener('click', exportFilterXlsx);
    const countries = $('bulkCountries');
    if (countries) countries.addEventListener('change', () => refreshFilter(true));
    /* 샘플 불러오기 · CSV 업로드 · 마진 탭 가져오기 · 지우기 등 다른 경로로 bulkInput 이 바뀌는 경우를 짧은 주기로 감지 */
    setInterval(() => { if ($('panel-bulk') && !$('panel-bulk').hidden) refreshFilter(false); }, 600);
    refreshFilter(true);
  }

  let inited = false;
  function init() {
    if (inited) return; inited = true;
    if (!$('panel-bulk')) return;
    bind();
  }

  S.sourcing = {
    init, quickUrl, parseUrls, openQuick, runUrlParse, addUrlsToBulk,
    refreshFilter, exportFilterCsv, exportFilterXlsx, resetFilter,
    getState: () => state
  };
})();
