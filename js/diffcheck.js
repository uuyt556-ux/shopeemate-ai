/* 쇼피메이트 AI v1.5.0 — 가격·품절 변동 비교(Diff) 도구 (자동화 도구 탭 ③)
 *  · 이전 기준표 CSV·엑셀 vs 최신 CSV·엑셀 → 가격 상승/하락 · 품절(재고 0)/품절 해제 · 신규/삭제 상품 즉시 비교
 *  · 요약 카운트 + 표 + 변동 내역 CSV 다운로드 · 「변동 있는 항목만 보기」 토글 · 샘플 비교 버튼
 *  · 파일은 브라우저에서만 처리됩니다 (서버 전송 없음). 쇼피 Open API 실시간 재고·가격 동기화는 2단계 예정.
 */
(function () {
  'use strict';
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };

  function toNum(v) {
    const n = Number(String(v === null || v === undefined ? '' : v).replace(/[,\s₩원%]/g, ''));
    return isFinite(n) ? n : NaN;
  }

  const SAMPLE_PREV = [
    ['상품ID', '상품명', '가격', '재고'],
    ['A001', '제주 조각 감귤 1kg', '12900', '50'],
    ['A002', '수분 마스크팩 10매', '8900', '120'],
    ['A003', '접이식 캠핑 랜턴', '15900', '30'],
    ['A004', '미니 보조배터리 10000mAh', '19900', '0'],
    ['A005', '반려견 배변패드 50매', '11900', '80'],
    ['A006', '스테인리스 텀블러 500ml', '14500', '25']
  ];
  const SAMPLE_CURR = [
    ['상품ID', '상품명', '가격', '재고'],
    ['A001', '제주 조각 감귤 1kg', '13900', '40'],
    ['A002', '수분 마스크팩 10매', '7900', '120'],
    ['A003', '접이식 캠핑 랜턴', '15900', '0'],
    ['A004', '미니 보조배터리 10000mAh', '19900', '15'],
    ['A006', '스테인리스 텀블러 500ml', '14500', '25'],
    ['A007', '휴대용 목선풍기', '9900', '60']
  ];

  /* ───────── CSV·엑셀 표 파싱 (컬럼 유연 인식) ───────── */
  function parseTable(text) {
    const rows = C.parseCsv(text);
    if (!rows.length) return { error: '빈 파일입니다.' };
    const header = rows[0].map(h => String(h || '').replace(/\s+/g, '').toLowerCase());
    const find = (tests) => header.findIndex(h => tests.some(t => h.includes(t)));
    const idx = {
      id: find(['상품id', '상품번호', '상품코드', 'sku', 'productid', 'product_id', '품번', '코드']),
      name: find(['상품명', 'name', '제목', 'title', '품명']),
      price: find(['판매가', '가격', 'price', '단가', '공급가', '매입가', '정가', '할인가', '원가', '금액']),
      stock: find(['재고', 'stock', '수량', 'qty', 'quantity', 'inventory']),
      option: find(['옵션', 'option'])
    };
    if (idx.id < 0 && idx.name < 0) return { error: '헤더에서 「상품ID/상품명」 열을 찾지 못했습니다.' };
    if (idx.price < 0 && idx.stock < 0) return { error: '헤더에서 「가격」 또는 「재고」 열을 찾지 못했습니다.' };
    const items = [], seen = {};
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const get = (k) => idx[k] >= 0 ? String(r[idx[k]] || '').trim() : '';
      const name = get('name');
      let baseKey = get('id') || name;
      const opt = get('option');
      if (opt) baseKey += ' / ' + opt;
      if (!baseKey) continue;
      const n = (seen[baseKey] || 0) + 1;
      seen[baseKey] = n;
      const key = n === 1 ? baseKey : baseKey + ' #' + n;
      const priceRaw = get('price'), stockRaw = get('stock');
      let price = priceRaw === '' ? null : toNum(priceRaw);
      if (!isFinite(price)) price = null;
      let stock = null;
      if (idx.stock >= 0) {
        if (stockRaw === '') stock = 0; /* 빈칸 = 재고 없음(품절)으로 간주 */
        else { const sv = toNum(stockRaw); stock = isFinite(sv) ? sv : 0; }
      } else if (stockRaw !== '') {
        const sv = toNum(stockRaw); stock = isFinite(sv) ? sv : null;
      }
      items.push({ key, name: name || key, price, stock });
    }
    if (!items.length) return { error: '유효한 상품 행이 없습니다.' };
    return { items, hasPrice: idx.price >= 0, hasStock: idx.stock >= 0, header };
  }

  /* ───────── 비교 ───────── */
  const KIND_PRIORITY = { up: 0, down: 1, out: 2, restock: 3, added: 4, removed: 5, stock: 6 };
  function compare(prevItems, currItems) {
    const prevMap = new Map(prevItems.map(it => [it.key, it]));
    const currMap = new Map(currItems.map(it => [it.key, it]));
    const keys = Array.from(new Set(prevItems.map(i => i.key).concat(currItems.map(i => i.key))));
    const counts = { total: keys.length, priceUp: 0, priceDown: 0, out: 0, restock: 0, added: 0, removed: 0, stockChange: 0, unchanged: 0 };
    const rows = keys.map((key, order) => {
      const p = prevMap.get(key) || null, c = currMap.get(key) || null;
      const states = [];
      const pricePrev = p ? p.price : null, priceCurr = c ? c.price : null;
      const stockPrev = p ? p.stock : null, stockCurr = c ? c.stock : null;
      if (!p) { states.push({ k: 'added', label: '신규' }); counts.added++; }
      else if (!c) { states.push({ k: 'removed', label: '삭제' }); counts.removed++; }
      else {
        if (pricePrev !== null && priceCurr !== null && Math.abs(priceCurr - pricePrev) > 1e-9) {
          if (priceCurr > pricePrev) { states.push({ k: 'up', label: '가격 ↑' }); counts.priceUp++; }
          else { states.push({ k: 'down', label: '가격 ↓' }); counts.priceDown++; }
        }
        const wasOut = stockPrev !== null && stockPrev <= 0;
        const isOut = stockCurr !== null && stockCurr <= 0;
        if (!wasOut && isOut) { states.push({ k: 'out', label: '품절' }); counts.out++; }
        else if (wasOut && !isOut) { states.push({ k: 'restock', label: '품절 해제' }); counts.restock++; }
        else if (stockPrev !== null && stockCurr !== null && stockPrev !== stockCurr) { states.push({ k: 'stock', label: '재고 변동' }); counts.stockChange++; }
      }
      const changed = states.length > 0;
      if (!changed) counts.unchanged++;
      const delta = (pricePrev !== null && priceCurr !== null) ? priceCurr - pricePrev : null;
      const pct = (delta !== null && pricePrev) ? (delta / pricePrev) * 100 : null;
      return { key, name: (c && c.name) || (p && p.name) || key, pricePrev, priceCurr, delta, pct, stockPrev, stockCurr, states, changed, order };
    });
    rows.sort((a, b) => {
      const pa = a.changed ? Math.min.apply(null, a.states.map(s => KIND_PRIORITY[s.k] === undefined ? 9 : KIND_PRIORITY[s.k])) : 9;
      const pb = b.changed ? Math.min.apply(null, b.states.map(s => KIND_PRIORITY[s.k] === undefined ? 9 : KIND_PRIORITY[s.k])) : 9;
      return pa - pb || a.order - b.order;
    });
    return { rows, counts };
  }

  /* ───────── 렌더 ───────── */
  const state = { prev: null, curr: null, prevName: '', currName: '', result: null };

  function fmtPrice(v) { return (v === null || v === undefined) ? '—' : C.fmtNum(v); }
  function fmtStock(v) { return (v === null || v === undefined) ? '—' : C.fmtNum(v); }

  function statHtml(counts) {
    const items = [
      ['priceUp', '가격 인상', 'up'], ['priceDown', '가격 인하', 'down'], ['out', '품절', 'out'], ['restock', '품절 해제', 'restock'],
      ['added', '신규 추가', 'added'], ['removed', '삭제', 'removed'], ['stockChange', '재고 변동', 'stock'], ['unchanged', '변동 없음', 'same']
    ];
    return items.map(([k, label, cls]) => '<span class="diff-stat is-' + cls + (counts[k] ? ' has' : '') + '"><small>' + label + '</small><b>' + counts[k] + '</b></span>').join('');
  }

  function renderResult() {
    const res = state.result;
    const tbody = $('diffTbody');
    const sumEl = $('diffSummary');
    const csvBtn = $('btnDiffCsv');
    if (!tbody) return;
    if (!res) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted">아직 비교 결과가 없습니다 — 파일 2개를 올리거나 「🧪 샘플 비교」를 눌러 보세요.</td></tr>';
      if (sumEl) { sumEl.hidden = true; sumEl.innerHTML = ''; }
      if (csvBtn) csvBtn.disabled = true;
      return;
    }
    const onlyChanged = !!($('diffOnlyChanged') && $('diffOnlyChanged').checked);
    const rows = res.rows.filter(r => !onlyChanged || r.changed);
    if (sumEl) {
      sumEl.hidden = false;
      sumEl.innerHTML = statHtml(res.counts) +
        '<p class="diff-source">' + esc(state.prevName || '이전 기준표') + ' (' + state.prev.items.length + '개) ↔ ' + esc(state.currName || '최신') + ' (' + state.curr.items.length + '개) · 키 ' + res.counts.total + '개 비교' + (onlyChanged ? ' · 변동 있는 ' + rows.length + '개만 표시' : '') + '</p>';
    }
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted">' + (onlyChanged ? '변동된 항목이 없습니다 — 두 파일의 가격·재고가 같습니다' : '비교할 항목이 없습니다') + '</td></tr>';
    } else {
      tbody.innerHTML = rows.map(r => {
        const badges = r.changed ? r.states.map(s => '<span class="diff-badge is-' + s.k + '">' + s.label + '</span>').join('') : '<span class="diff-badge is-same">변동 없음</span>';
        const mainCls = r.changed ? r.states[0].k : 'same';
        const deltaTxt = r.delta === null ? '—' : ((r.delta > 0 ? '+' : '') + C.fmtNum(r.delta) + (r.pct !== null ? ' (' + (r.pct > 0 ? '+' : '') + r.pct.toFixed(1) + '%)' : ''));
        const deltaCls = r.delta === null ? '' : (r.delta > 0 ? 'diff-up' : (r.delta < 0 ? 'diff-down' : ''));
        return '<tr class="diff-row is-' + mainCls + '" data-diff-key="' + esc(r.key) + '">' +
          '<td>' + badges + '</td>' +
          '<td><code>' + esc(r.key) + '</code></td>' +
          '<td><strong>' + esc(r.name) + '</strong></td>' +
          '<td class="num">' + fmtPrice(r.pricePrev) + '</td>' +
          '<td class="num">' + fmtPrice(r.priceCurr) + '</td>' +
          '<td class="num ' + deltaCls + '">' + deltaTxt + '</td>' +
          '<td class="num ' + deltaCls + '">' + (r.pct === null ? '—' : ((r.pct > 0 ? '+' : '') + r.pct.toFixed(1) + '%')) + '</td>' +
          '<td class="num">' + fmtStock(r.stockPrev) + '</td>' +
          '<td class="num' + (r.stockCurr !== null && r.stockCurr <= 0 ? ' neg' : '') + '">' + fmtStock(r.stockCurr) + '</td>' +
          '</tr>';
      }).join('');
    }
    if (csvBtn) csvBtn.disabled = !res.rows.some(r => r.changed);
    const badge = $('diffBadge');
    if (badge) {
      const changedN = res.rows.filter(r => r.changed).length;
      badge.className = 'pill ' + (changedN ? 'pill-orange' : 'pill-blue');
      badge.textContent = changedN ? '변동 ' + changedN + '건' : '변동 없음';
    }
  }

  function runCompare(showToast) {
    if (!state.prev || !state.curr) {
      if (showToast) toast('이전 기준표와 최신 파일을 모두 올려 주세요 (또는 「🧪 샘플 비교」)');
      return null;
    }
    state.result = compare(state.prev.items, state.curr.items);
    if ($('diffOnlyChanged')) $('diffOnlyChanged').checked = false;
    renderResult();
    const c = state.result.counts;
    const changedN = state.result.rows.filter(r => r.changed).length;
    if (showToast) toast('비교 완료 — 키 ' + c.total + '개 · 변동 ' + changedN + '건 (가격↑ ' + c.priceUp + ' · 가격↓ ' + c.priceDown + ' · 품절 ' + c.out + ' · 품절 해제 ' + c.restock + ' · 신규 ' + c.added + ' · 삭제 ' + c.removed + ')', 4200);
    return state.result;
  }

  function loadText(which, text, name) {
    const parsed = parseTable(text);
    if (parsed.error) { toast(name + ' — ' + parsed.error, 3600); return false; }
    if (which === 'prev') { state.prev = parsed; state.prevName = name; if ($('diffPrevName')) $('diffPrevName').textContent = name + ' · ' + parsed.items.length + '개 상품'; }
    else { state.curr = parsed; state.currName = name; if ($('diffCurrName')) $('diffCurrName').textContent = name + ' · ' + parsed.items.length + '개 상품'; }
    return true;
  }

  function runSample() {
    const prevCsv = SAMPLE_PREV.map(r => r.join(',')).join('\n');
    const currCsv = SAMPLE_CURR.map(r => r.join(',')).join('\n');
    loadText('prev', prevCsv, '샘플_이전기준표.csv');
    loadText('curr', currCsv, '샘플_최신표.csv');
    return runCompare(true);
  }

  function changedCsvRows() {
    if (!state.result) return [];
    const out = [['상태', '상품키', '상품명', '이전 가격', '최신 가격', '가격 변동(Δ)', '변동률(%)', '이전 재고', '최신 재고']];
    state.result.rows.filter(r => r.changed).forEach(r => {
      out.push([
        r.states.map(s => s.label).join(' / '), r.key, r.name,
        r.pricePrev === null ? '' : r.pricePrev, r.priceCurr === null ? '' : r.priceCurr,
        r.delta === null ? '' : r.delta, r.pct === null ? '' : r.pct.toFixed(1),
        r.stockPrev === null ? '' : r.stockPrev, r.stockCurr === null ? '' : r.stockCurr
      ]);
    });
    return out;
  }

  function exportCsv() {
    const rows = changedCsvRows();
    if (rows.length <= 1) { toast('변동 내역이 없습니다 — 먼저 두 파일을 비교하세요'); return; }
    const name = 'shopeemate-diff-changes-v' + S.VERSION + '.csv';
    C.downloadText(name, C.toCsv(rows), 'text/csv');
    toast(name + ' — 변동 내역 ' + (rows.length - 1) + '건 CSV를 내보냈습니다');
  }

  function bindFile(inputId, which, nameId) {
    const el = $(inputId);
    if (!el) return;
    el.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      S.xlsx.readFileAsCsv(file).then(text => {
        const ok = loadText(which, text, file.name);
        if (ok) {
          toast(file.name + ' — ' + (which === 'prev' ? '이전 기준표' : '최신 표') + ' ' + state[which].items.length + '개 상품을 불러왔습니다');
          if (state.prev && state.curr) runCompare(false);
        }
        e.target.value = '';
      }).catch(err => {
        toast('파일을 읽지 못했습니다: ' + (err && err.message ? err.message : err), 3800);
        e.target.value = '';
      });
    });
  }

  function bind() {
    bindFile('diffPrevFile', 'prev');
    bindFile('diffCurrFile', 'curr');
    if ($('btnDiffRun')) $('btnDiffRun').addEventListener('click', () => runCompare(true));
    if ($('btnDiffSample')) $('btnDiffSample').addEventListener('click', runSample);
    if ($('btnDiffCsv')) $('btnDiffCsv').addEventListener('click', exportCsv);
    if ($('diffOnlyChanged')) $('diffOnlyChanged').addEventListener('change', renderResult);
    if ($('btnDiffClear')) $('btnDiffClear').addEventListener('click', () => {
      state.prev = null; state.curr = null; state.result = null; state.prevName = ''; state.currName = '';
      if ($('diffPrevName')) $('diffPrevName').textContent = '선택 안 됨';
      if ($('diffCurrName')) $('diffCurrName').textContent = '선택 안 됨';
      if ($('diffPrevFile')) $('diffPrevFile').value = '';
      if ($('diffCurrFile')) $('diffCurrFile').value = '';
      if ($('diffOnlyChanged')) $('diffOnlyChanged').checked = false;
      const badge = $('diffBadge'); if (badge) { badge.className = 'pill pill-blue'; badge.textContent = '대기'; }
      renderResult();
      toast('변동 비교를 초기화했습니다');
    });
    renderResult();
  }

  let inited = false;
  function init() {
    if (inited) return; inited = true;
    if (!$('panel-tools')) return;
    bind();
  }

  S.diffcheck = {
    init, parseTable, compare, runCompare, runSample, exportCsv, changedCsvRows,
    SAMPLE: { prev: SAMPLE_PREV, curr: SAMPLE_CURR },
    getState: () => state
  };
})();
