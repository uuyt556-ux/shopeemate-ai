/* 쇼피메이트 AI v1.3.0 — 운영·트렌드 탭 (BUSINESS 7개 기능 실사용 도구) + AI 상품 비디오 생성 부가 서비스 카드
 * - 통합 대시보드 / 상품 매입가 관리(CRUD) / 대량 할인·캠페인 시뮬레이터 / 자동 부스팅 스케줄러 / 플래시딜 자동화 설정 / AI 트렌드 상품 탐색
 * - 모든 데이터는 브라우저 localStorage에만 저장됩니다. 쇼피 API 자동 실행은 2단계 쇼피 API 연동 예정 (현재 시뮬레이션·예약 큐 관리)
 */
(function () {
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d === undefined ? 0 : d); };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtWon = (n) => '₩' + Math.round(n).toLocaleString('en-US');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };
  const settings = () => S.app.getState().settings;
  const countryByCode = (code) => S.COUNTRIES.find(c => c.code === code) || S.COUNTRIES[0];

  let state = null;
  let editingId = null;
  let ticker = null;
  let videoQuota = 10;

  /* ───────── 상태 로드/저장 ───────── */
  function defaults() {
    return JSON.parse(JSON.stringify(S.OPS_SAMPLES));
  }
  function normalizePurchase(p, i) {
    return {
      id: String(p.id || ('p' + (i + 1))),
      name: String(p.name || '').trim(),
      supplier: String(p.supplier || '').trim(),
      costKrw: Math.max(0, Math.round(num(p.costKrw))),
      weightG: Math.max(1, Math.round(num(p.weightG, 1))),
      memo: String(p.memo || ''),
      domesticKrw: Math.max(0, num(p.domesticKrw, 3000)),
      packingKrw: Math.max(0, num(p.packingKrw, 500)),
      targetMarginPct: Math.max(0, num(p.targetMarginPct, 20)),
      category: String(p.category || 'other'),
      features: String(p.features || '')
    };
  }
  function loadState() {
    const def = defaults();
    try {
      const raw = localStorage.getItem(S.OPS_KEY);
      if (!raw) return def;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.purchases)) {
        def.purchases = saved.purchases.filter(p => p && String(p.name || '').trim()).map(normalizePurchase);
      }
      if (saved.boost) {
        const codes = S.COUNTRIES.map(c => c.code);
        if (codes.includes(saved.boost.country)) def.boost.country = saved.boost.country;
        if (Array.isArray(saved.boost.slots)) {
          def.boost.slots = [];
          for (let i = 0; i < S.BOOST_MAX_SLOTS; i++) {
            const sl = saved.boost.slots[i] || {};
            const pid = def.purchases.some(p => p.id === sl.productId) ? sl.productId : '';
            def.boost.slots.push({ productId: String(pid || ''), active: !!sl.active && !!pid });
          }
        }
        if (saved.boost.lastRun) def.boost.lastRun = String(saved.boost.lastRun);
      }
      if (saved.flash) {
        const f = saved.flash;
        if (S.FLASH_BANDS.includes(f.band)) def.flash.band = f.band;
        def.flash.discountPct = clamp(num(f.discountPct, def.flash.discountPct), 0, 90);
        def.flash.stockQuota = Math.max(1, Math.round(num(f.stockQuota, def.flash.stockQuota)));
        def.flash.minMarginPct = clamp(num(f.minMarginPct, def.flash.minMarginPct), 0, 90);
      }
      if (saved.sim) {
        def.sim.discountPct = clamp(num(saved.sim.discountPct, def.sim.discountPct), 0, 90);
        def.sim.minMarginPct = clamp(num(saved.sim.minMarginPct, def.sim.minMarginPct), 0, 90);
      }
      return def;
    } catch (e) { return def; }
  }
  function saveState() {
    try { localStorage.setItem(S.OPS_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  /* ───────── 계산 헬퍼 ───────── */
  function toProduct(item, discountPct, targetMarginPct) {
    return {
      name: item.name,
      costKrw: num(item.costKrw),
      weightG: Math.max(1, num(item.weightG, 1)),
      domesticKrw: num(item.domesticKrw, 3000),
      packingKrw: num(item.packingKrw, 500),
      targetMarginPct: targetMarginPct === undefined ? num(item.targetMarginPct, 20) : targetMarginPct,
      discountPct: discountPct === undefined ? 15 : discountPct
    };
  }
  /* 기본(정가) 마진 계산 — 목표 마진율 기준 */
  function naturalCalc(item) {
    return C.calcAll(settings(), toProduct(item, 15, num(item.targetMarginPct, 20)));
  }
  /* 할인 적용 시 최고 마진 국가 계산: 정가(목표 마진 기준, 할인 0)에서 할인율만큼 깎은 판매가로 실마진율 산출 */
  function discountedBest(item, discountPct) {
    const d = clamp(num(discountPct), 0, 95) / 100;
    const base = C.calcAll(settings(), toProduct(item, 0, num(item.targetMarginPct, 20)));
    let best = null;
    base.rows.forEach(r => {
      if (!r.feasible) return;
      const c = r.country;
      const campLocal = C.roundToStep(r.listLocal * (1 - d), c.step);
      const campKrw = campLocal * r.rate;
      const platformFee = campKrw * r.feeRate;
      const withdrawFee = (campKrw - platformFee) * r.withdraw;
      const profitKrw = campKrw - platformFee - withdrawFee - r.shipKrw - r.fixedKrw - r.goodsCostKrw;
      const marginPct = campKrw > 0 ? (profitKrw / campKrw) * 100 : 0;
      const row = Object.assign({}, r, { campLocal, campKrw, platformFee, withdrawFee, profitKrw, marginPct });
      if (!best || row.marginPct > best.marginPct + 1e-9 || (Math.abs(row.marginPct - best.marginPct) < 1e-9 && row.profitKrw > best.profitKrw)) best = row;
    });
    return best;
  }
  function simStatus(marginPct, minMarginPct) {
    if (!isFinite(marginPct) || marginPct < 0) return { key: 'danger', label: '적자' };
    if (marginPct < num(minMarginPct)) return { key: 'warn', label: '주의' };
    return { key: 'safe', label: '안전' };
  }
  function statusBadge(st) {
    return '<span class="status-badge is-' + st.key + '">' + st.label + '</span>';
  }

  /* ───────── 통합 대시보드 ───────── */
  function dashboardData() {
    const agg = {};
    S.COUNTRIES.forEach(c => { agg[c.code] = { c, sum: 0, n: 0, bestCount: 0, avg: 0 }; });
    let sumBest = 0, n = 0;
    state.purchases.forEach(item => {
      const cal = naturalCalc(item);
      cal.rows.forEach(r => { if (r.feasible) { agg[r.code].sum += r.marginPct; agg[r.code].n++; } });
      if (cal.best) { sumBest += cal.best.marginPct; n++; agg[cal.best.code].bestCount++; }
    });
    let top = null;
    S.COUNTRIES.forEach(c => {
      const a = agg[c.code];
      if (a.n > 0) {
        a.avg = a.sum / a.n;
        if (!top || a.bestCount > top.bestCount || (a.bestCount === top.bestCount && a.avg > top.avg)) top = a;
      }
    });
    const avgMargin = n ? sumBest / n : 0;
    const sim = state.sim;
    let safeCount = 0, warnCount = 0, dangerCount = 0;
    state.purchases.forEach(item => {
      const best = discountedBest(item, sim.discountPct);
      const st = best ? simStatus(best.marginPct, sim.minMarginPct) : { key: 'danger' };
      if (st.key === 'safe') safeCount++;
      else if (st.key === 'warn') warnCount++;
      else dangerCount++;
    });
    return { agg, avgMargin, top, safeCount, warnCount, dangerCount, campaignCount: safeCount + warnCount };
  }
  function renderDashboard() {
    const wrap = $('opsKpis');
    if (!wrap) return;
    const d = dashboardData();
    const bc = countryByCode(state.boost.country);
    const activeSlots = state.boost.slots.filter(s => s.active && s.productId).length;
    const topTxt = d.top ? (d.top.c.flag + ' ' + d.top.c.name) : '—';
    const topSub = d.top ? ('평균 ' + C.fmtPct(d.top.avg) + ' · 최고국 ' + d.top.bestCount + '회') : '상품을 추가하세요';
    wrap.innerHTML =
      '<div class="kpi-card" data-kpi="purchases"><span class="kpi-label">등록 매입 상품 수</span><strong class="kpi-value">' + state.purchases.length + '건</strong><span class="kpi-sub">상품 매입가 관리 기준</span></div>' +
      '<div class="kpi-card" data-kpi="avgMargin"><span class="kpi-label">평균 실마진율</span><strong class="kpi-value">' + C.fmtPct(d.avgMargin) + '</strong><span class="kpi-sub">상품별 최고 마진 국가 평균</span></div>' +
      '<div class="kpi-card" data-kpi="bestCountry"><span class="kpi-label">최고 마진 국가</span><strong class="kpi-value kpi-country">' + topTxt + '</strong><span class="kpi-sub">' + topSub + '</span></div>' +
      '<div class="kpi-card" data-kpi="boostSlots"><span class="kpi-label">부스팅 예약 슬롯 수</span><strong class="kpi-value">' + activeSlots + ' / ' + S.BOOST_MAX_SLOTS + '</strong><span class="kpi-sub">활성 슬롯 · ' + bc.flag + ' ' + bc.name + ' 기준</span></div>' +
      '<div class="kpi-card" data-kpi="campaign"><span class="kpi-label">캠페인 상품 수</span><strong class="kpi-value">' + d.campaignCount + '건</strong><span class="kpi-sub">할인 ' + C.fmtNum(state.sim.discountPct, 1) + '% 기준 · 적자 ' + d.dangerCount + '건 제외</span></div>';

    const chart = $('opsChart');
    if (chart) {
      const maxAvg = Math.max(1, ...S.COUNTRIES.map(c => Math.max(0, d.agg[c.code].avg)));
      chart.innerHTML = S.COUNTRIES.map(c => {
        const a = d.agg[c.code];
        const width = a.n ? clamp(Math.max(0, a.avg) / maxAvg * 100, 0, 100) : 0;
        const isTop = d.top && d.top.c.code === c.code;
        return '<div class="bar-row' + (isTop ? ' is-top' : '') + '" data-bar="' + c.code + '">' +
          '<span class="bar-label">' + c.flag + ' ' + c.name + '</span>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + width.toFixed(1) + '%"></div></div>' +
          '<span class="bar-val' + (a.avg < 0 ? ' neg' : '') + '">' + (a.n ? C.fmtPct(a.avg) : '—') + '</span>' +
          '</div>';
      }).join('');
    }
    const sub = $('opsDashSub');
    if (sub) sub.textContent = '매입 상품 ' + state.purchases.length + '건 · ' + S.COUNTRIES.length + '개국 기준 실시간 집계 (브라우저 계산)';
  }

  /* ───────── 상품 매입가 관리 (CRUD) ───────── */
  function renderPurchases() {
    const tbody = $('purchaseTbody');
    if (!tbody) return;
    if (!state.purchases.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="ops-empty">등록된 매입 상품이 없습니다. 위 입력칸에서 상품을 추가하세요.</td></tr>';
      return;
    }
    tbody.innerHTML = state.purchases.map(item => {
      const cal = naturalCalc(item);
      const b = cal.best;
      return '<tr data-pur-row="' + esc(item.id) + '">' +
        '<td><strong>' + esc(item.name) + '</strong>' + (item.memo ? '<small class="cell-sub">' + esc(item.memo) + '</small>' : '') + '</td>' +
        '<td>' + esc(item.supplier || '—') + '</td>' +
        '<td class="num">' + C.fmtKRW(item.costKrw) + '</td>' +
        '<td class="num">' + C.fmtNum(item.weightG) + 'g</td>' +
        '<td>' + (b ? '<span class="best-mini">' + b.country.flag + ' ' + b.country.name + ' ' + C.fmtPct(b.marginPct) + '</span>' : '<span class="muted">계산 불가</span>') + '</td>' +
        '<td class="ops-actions">' +
          '<button class="btn btn-outline btn-xs" data-pur-margin="' + esc(item.id) + '" type="button">🧮 마진 탭으로 보내기</button>' +
          '<button class="btn btn-ghost btn-xs" data-pur-edit="' + esc(item.id) + '" type="button">✏ 수정</button>' +
          '<button class="btn btn-ghost btn-xs ops-del" data-pur-del="' + esc(item.id) + '" type="button">🗑 삭제</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }
  function readPurForm() {
    return {
      name: $('purName').value.trim(),
      supplier: $('purSupplier').value.trim(),
      costKrw: num($('purCost').value, NaN),
      weightG: num($('purWeight').value, NaN),
      memo: $('purMemo').value.trim()
    };
  }
  function resetPurForm() {
    editingId = null;
    ['purName', 'purSupplier', 'purCost', 'purWeight', 'purMemo'].forEach(id => { if ($(id)) $(id).value = ''; });
    const btn = $('btnPurSave'); if (btn) btn.textContent = '➕ 매입 상품 추가';
    const cancel = $('btnPurCancel'); if (cancel) cancel.hidden = true;
  }
  function savePurForm() {
    const f = readPurForm();
    if (!f.name) { toast('상품명을 입력하세요'); $('purName').focus(); return; }
    if (!isFinite(f.costKrw) || f.costKrw < 0) { toast('매입가(KRW)를 숫자로 입력하세요'); $('purCost').focus(); return; }
    if (!isFinite(f.weightG) || f.weightG <= 0) { toast('무게(g)를 숫자로 입력하세요'); $('purWeight').focus(); return; }
    if (editingId) {
      const it = state.purchases.find(p => p.id === editingId);
      if (it) Object.assign(it, { name: f.name, supplier: f.supplier, costKrw: Math.round(f.costKrw), weightG: Math.round(f.weightG), memo: f.memo });
      toast('매입 상품을 수정했습니다');
    } else {
      state.purchases.push(normalizePurchase({
        id: 'p' + Date.now(), name: f.name, supplier: f.supplier, costKrw: Math.round(f.costKrw), weightG: Math.round(f.weightG), memo: f.memo
      }, state.purchases.length));
      toast('매입 상품을 추가했습니다');
    }
    resetPurForm(); saveState(); renderAll();
  }
  function editPurchase(id) {
    const it = state.purchases.find(p => p.id === id); if (!it) return;
    editingId = id;
    $('purName').value = it.name; $('purSupplier').value = it.supplier;
    $('purCost').value = it.costKrw; $('purWeight').value = it.weightG; $('purMemo').value = it.memo;
    $('btnPurSave').textContent = '💾 수정 저장';
    $('btnPurCancel').hidden = false;
    const form = $('purchaseForm'); if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('purName').focus();
  }
  function deletePurchase(id) {
    const it = state.purchases.find(p => p.id === id); if (!it) return;
    state.purchases = state.purchases.filter(p => p.id !== id);
    state.boost.slots.forEach(sl => { if (sl.productId === id) { sl.productId = ''; sl.active = false; } });
    if (editingId === id) resetPurForm();
    saveState(); renderAll();
    toast('매입 상품을 삭제했습니다: ' + it.name);
  }

  /* ───────── 대량 할인 & 캠페인 시뮬레이터 ───────── */
  function simRows() {
    const s = state.sim;
    return state.purchases.map(item => {
      const best = discountedBest(item, s.discountPct);
      const st = best ? simStatus(best.marginPct, s.minMarginPct) : { key: 'danger', label: '적자' };
      return { item, best, status: st };
    });
  }
  function renderSim() {
    const dEl = $('simDiscount'), mEl = $('simMinMargin');
    if (dEl) dEl.value = state.sim.discountPct;
    if (mEl) mEl.value = state.sim.minMarginPct;
    const rows = simRows();
    const counts = { safe: 0, warn: 0, danger: 0 };
    rows.forEach(r => { counts[r.status.key]++; });
    const sum = $('simSummary');
    if (sum) {
      sum.innerHTML = '<span class="status-badge is-safe">안전 ' + counts.safe + '</span>' +
        '<span class="status-badge is-warn">주의 ' + counts.warn + '</span>' +
        '<span class="status-badge is-danger">적자 ' + counts.danger + '</span>' +
        '<span class="sim-sumtxt">할인율 <strong>' + C.fmtNum(state.sim.discountPct, 1) + '%</strong> 일괄 적용 · 최소 목표 마진율 <strong>' + C.fmtNum(state.sim.minMarginPct, 1) + '%</strong> 기준</span>';
    }
    const tbody = $('simTbody');
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="ops-empty">매입 상품을 먼저 등록하세요.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(({ item, best, status }) => {
      if (!best) {
        return '<tr data-sim-row="' + esc(item.id) + '"><td><strong>' + esc(item.name) + '</strong></td><td class="num">' + C.fmtKRW(item.costKrw) + '</td><td>—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td>' + statusBadge(status) + '</td></tr>';
      }
      const c = best.country;
      return '<tr data-sim-row="' + esc(item.id) + '" data-status="' + status.key + '">' +
        '<td><strong>' + esc(item.name) + '</strong>' + (item.supplier ? '<small class="cell-sub">' + esc(item.supplier) + '</small>' : '') + '</td>' +
        '<td class="num">' + C.fmtKRW(item.costKrw) + '</td>' +
        '<td>' + c.flag + ' ' + c.name + '</td>' +
        '<td class="num">' + C.fmtLocal(best.listLocal, c) + '</td>' +
        '<td class="num strong">' + C.fmtLocal(best.campLocal, c) + '</td>' +
        '<td class="num' + (best.profitKrw < 0 ? ' neg' : '') + '">' + C.fmtKRW(best.profitKrw) + '</td>' +
        '<td class="num' + (best.marginPct < 0 ? ' neg' : '') + '">' + C.fmtPct(best.marginPct) + '</td>' +
        '<td>' + statusBadge(status) + '</td>' +
      '</tr>';
    }).join('');
  }
  function readSimInputs() {
    const dEl = $('simDiscount'), mEl = $('simMinMargin');
    if (dEl && dEl.value !== '') state.sim.discountPct = clamp(num(dEl.value, state.sim.discountPct), 0, 90);
    if (mEl && mEl.value !== '') state.sim.minMarginPct = clamp(num(mEl.value, state.sim.minMarginPct), 0, 90);
    saveState();
    renderSim();
    renderDashboard();
  }
  function exportSimCsv() {
    const s = state.sim;
    const rows = [[
      '상품명', '매입처', '매입가(KRW)', '무게(g)', '적용 할인율(%)', '최소 목표 마진율(%)',
      '최고 마진 국가코드', '최고 마진 국가', '권장 정가(현지)', '캠페인 할인가(현지)', '예상 순수익(KRW)', '실마진율(%)', '상태'
    ]];
    simRows().forEach(({ item, best, status }) => {
      if (best) {
        rows.push([
          item.name, item.supplier, Math.round(item.costKrw), Math.round(item.weightG), s.discountPct, s.minMarginPct,
          best.code, best.country.name,
          best.listLocal.toFixed(best.country.decimals), best.campLocal.toFixed(best.country.decimals),
          Math.round(best.profitKrw), best.marginPct.toFixed(1), status.label
        ]);
      } else {
        rows.push([item.name, item.supplier, Math.round(item.costKrw), Math.round(item.weightG), s.discountPct, s.minMarginPct, '', '', '', '', '', '', status.label]);
      }
    });
    C.downloadText('shopeemate-campaign-simulation-v' + S.VERSION + '.csv', C.toCsv(rows), 'text/csv');
    toast('캠페인 시뮬레이션 CSV를 내보냈습니다 (' + state.purchases.length + '개 상품 · UTF-8 BOM)');
  }

  /* ───────── 자동 부스팅 스케줄러 (4시간 주기 · 상점당 최대 5슬롯) ───────── */
  function nextBoundary(now) {
    const step = S.BOOST_INTERVAL_HOURS;
    const n = new Date(now.getTime());
    const h = Math.floor(now.getHours() / step) * step;
    n.setHours(h, 0, 0, 0);
    if (n.getTime() <= now.getTime()) n.setHours(h + step, 0, 0, 0);
    return n;
  }
  function fmtClock(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function fmtRemain(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60);
  }
  function renderBoost() {
    const sel = $('boostCountry');
    if (sel) {
      sel.innerHTML = S.COUNTRIES.map(c => '<option value="' + c.code + '">' + c.flag + ' ' + c.name + ' (' + c.code + ')</option>').join('');
      sel.value = state.boost.country;
    }
    const slotsEl = $('boostSlots');
    if (!slotsEl) return;
    const opts = state.purchases.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('');
    slotsEl.innerHTML = state.boost.slots.map((sl, i) => {
      const selOpts = '<option value="">상품 선택 안 함</option>' + state.purchases.map(p =>
        '<option value="' + esc(p.id) + '"' + (sl.productId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
      return '<div class="boost-slot' + (sl.active && sl.productId ? ' is-on' : '') + '" data-boost-slot="' + i + '">' +
        '<span class="slot-num">' + (i + 1) + '</span>' +
        '<select class="slot-select" data-slot-product="' + i + '" aria-label="부스팅 슬롯 ' + (i + 1) + ' 상품">' + selOpts + '</select>' +
        '<label class="slot-toggle"><input type="checkbox" data-slot-active="' + i + '"' + (sl.active ? ' checked' : '') + (sl.productId ? '' : ' disabled') + '><span>활성</span></label>' +
        '<span class="slot-next" data-slot-next="' + i + '">—</span>' +
      '</div>';
    }).join('');
    if (!state.purchases.length && opts === '') {
      slotsEl.insertAdjacentHTML('beforeend', '<p class="hint">등록된 매입 상품이 없습니다. 「상품 매입가 관리」에서 먼저 상품을 추가하세요.</p>');
    }
    const lr = $('boostLastRun');
    if (lr) {
      if (state.boost.lastRun) {
        const d = new Date(state.boost.lastRun);
        lr.textContent = '마지막 시뮬레이션 실행: ' + fmtClock(d) + ' (브라우저 시뮬레이션 · 쇼피 API 미연동)';
      } else {
        lr.textContent = '아직 시뮬레이션 실행 전입니다.';
      }
    }
    tickBoost();
  }
  function tickBoost() {
    if (!state) return;
    const now = new Date();
    const next = nextBoundary(now);
    const remain = next.getTime() - now.getTime();
    const bc = countryByCode(state.boost.country);
    const activeCount = state.boost.slots.filter(s => s.active && s.productId).length;
    const cd = $('boostCountdown');
    if (cd) {
      cd.textContent = '다음 자동 부스팅: ' + fmtClock(next) + ' · ' + fmtRemain(remain) + ' 후 · ' + S.BOOST_INTERVAL_HOURS + '시간 주기 · ' + bc.flag + ' ' + bc.name + ' (상점당 최대 ' + S.BOOST_MAX_SLOTS + '슬롯)';
    }
    const lbl = $('boostActiveLabel');
    if (lbl) lbl.textContent = '활성 ' + activeCount + ' / ' + S.BOOST_MAX_SLOTS + ' 슬롯';
    state.boost.slots.forEach((sl, i) => {
      const cell = document.querySelector('[data-slot-next="' + i + '"]');
      if (!cell) return;
      if (sl.active && sl.productId) cell.textContent = '⏱ 다음 실행 ' + fmtClock(next) + ' (' + fmtRemain(remain) + ' 후)';
      else if (!sl.productId) cell.textContent = '상품 미지정';
      else cell.textContent = '비활성 (활성 토글 시 예약)';
      const box = document.querySelector('[data-boost-slot="' + i + '"]');
      if (box) box.classList.toggle('is-on', !!(sl.active && sl.productId));
    });
  }

  /* ───────── 플래시딜 자동화 설정 ───────── */
  function readFlashForm() {
    const band = $('flashBand');
    const f = {
      band: band && S.FLASH_BANDS.includes(band.value) ? band.value : state.flash.band,
      discountPct: clamp(num($('flashDiscount').value, state.flash.discountPct), 0, 90),
      stockQuota: Math.max(1, Math.round(num($('flashStock').value, state.flash.stockQuota))),
      minMarginPct: clamp(num($('flashMinMargin').value, state.flash.minMarginPct), 0, 90)
    };
    return f;
  }
  function renderFlashPreview(f) {
    const recap = $('flashRecap');
    const tbody = $('flashPreviewTbody');
    const rows = state.purchases.map(item => {
      const best = discountedBest(item, f.discountPct);
      const pass = !!best && best.marginPct >= f.minMarginPct;
      return { item, best, pass };
    });
    const passed = rows.filter(r => r.pass);
    const perStock = passed.length ? Math.floor(f.stockQuota / passed.length) : 0;
    if (recap) {
      recap.innerHTML = '딜 시간대 <strong>' + esc(f.band) + '</strong> · 할인율 <strong>' + C.fmtNum(f.discountPct, 1) + '%</strong> · 재고 할당량 <strong>' + f.stockQuota + '개</strong> · 최소 마진 방어선 <strong>' + C.fmtNum(f.minMarginPct, 1) + '%</strong><br>' +
        '적용 대상 <strong>' + passed.length + '건</strong> / 전체 ' + rows.length + '건 · 상품당 재고 <strong>' + perStock + '개</strong> 배정 (브라우저 시뮬레이션)';
    }
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="ops-empty">매입 상품을 먼저 등록하세요.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(({ item, best, pass }, idx) => {
      if (!best) {
        return '<tr><td><strong>' + esc(item.name) + '</strong></td><td>—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td><span class="status-badge is-danger">방어선 미달</span></td><td class="num">0개</td></tr>';
      }
      const c = best.country;
      const approxStock = pass ? (perStock + (idx < (f.stockQuota - perStock * passed.length) ? 1 : 0)) : 0;
      return '<tr data-flash-row="' + esc(item.id) + '" data-pass="' + (pass ? '1' : '0') + '">' +
        '<td><strong>' + esc(item.name) + '</strong></td>' +
        '<td>' + c.flag + ' ' + c.name + '</td>' +
        '<td class="num">' + C.fmtLocal(best.listLocal, c) + '</td>' +
        '<td class="num strong">' + C.fmtLocal(best.campLocal, c) + '</td>' +
        '<td class="num' + (best.marginPct < 0 ? ' neg' : '') + '">' + C.fmtPct(best.marginPct) + '</td>' +
        '<td>' + (pass ? '<span class="status-badge is-safe">✅ 방어선 충족</span>' : '<span class="status-badge is-warn">⚠️ 방어선 미달</span>') + '</td>' +
        '<td class="num">' + approxStock + '개</td>' +
      '</tr>';
    }).join('');
  }
  function renderFlash() {
    const f = state.flash;
    const bandSel = $('flashBand');
    if (bandSel) {
      bandSel.innerHTML = S.FLASH_BANDS.map(b => '<option value="' + esc(b) + '">' + esc(b) + '</option>').join('');
      bandSel.value = f.band;
    }
    if ($('flashDiscount')) $('flashDiscount').value = f.discountPct;
    if ($('flashStock')) $('flashStock').value = f.stockQuota;
    if ($('flashMinMargin')) $('flashMinMargin').value = f.minMarginPct;
    renderFlashPreview(f);
  }

  /* ───────── AI 트렌드 상품 탐색 (샘플 큐레이션 6종) ───────── */
  function flagList(codes) {
    return codes.map(code => { const c = countryByCode(code); return c.flag + ' ' + c.name; }).join(' · ');
  }
  function renderTrend() {
    const catSel = $('trendFilterCat'), cSel = $('trendFilterCountry'), grid = $('trendGrid');
    if (!catSel || !grid) return;
    if (!catSel.options.length) {
      const cats = [{ k: '', v: '전체 카테고리' }];
      const seen = {};
      S.TREND_SAMPLES.forEach(t => { if (!seen[t.category]) { seen[t.category] = 1; cats.push({ k: t.category, v: t.categoryKo }); } });
      catSel.innerHTML = cats.map(c => '<option value="' + esc(c.k) + '">' + esc(c.v) + '</option>').join('');
    }
    if (cSel && !cSel.options.length) {
      cSel.innerHTML = '<option value="">전체 국가</option>' + S.COUNTRIES.map(c => '<option value="' + c.code + '">' + c.flag + ' ' + c.name + '</option>').join('');
    }
    const fk = catSel.value || '';
    const fc = cSel ? (cSel.value || '') : '';
    const list = S.TREND_SAMPLES.filter(t => (!fk || t.category === fk) && (!fc || t.countries.includes(fc)));
    if (!list.length) {
      grid.innerHTML = '<div class="empty trend-empty"><strong>조건에 맞는 샘플 트렌드 상품이 없습니다.</strong><p>카테고리나 국가 필터를 바꿔 보세요.</p></div>';
      return;
    }
    grid.innerHTML = list.map(t => {
      const inPur = state.purchases.some(p => p.name === t.name);
      return '<article class="trend-card" data-trend-card="' + esc(t.id) + '">' +
        '<div class="trend-top"><span class="trend-cat">' + esc(t.categoryKo) + '</span><span class="pill pill-gray">샘플 데이터</span></div>' +
        '<h4>' + esc(t.name) + '</h4>' +
        '<p class="trend-flags">🎯 ' + flagList(t.countries) + '</p>' +
        '<div class="trend-meta"><span>참고 매입가 <strong>' + C.fmtKRW(t.costKrw) + '</strong></span><span>무게 <strong>' + C.fmtNum(t.weightG) + 'g</strong></span></div>' +
        '<p class="trend-feat">' + esc(t.features) + '</p>' +
        '<p class="trend-reason">💡 ' + esc(t.reason) + '</p>' +
        '<div class="trend-actions">' +
          '<button class="btn btn-outline btn-xs" data-trend-add="' + esc(t.id) + '" type="button">' + (inPur ? '✔ 매입가 관리에 있음' : '➕ 매입가 관리로 추가') + '</button>' +
          '<button class="btn btn-primary btn-xs" data-trend-bulk="' + esc(t.id) + '" type="button">⚡ 원클릭 대량 소싱으로 보내기</button>' +
        '</div>' +
      '</article>';
    }).join('');
  }
  function trendAdd(id) {
    const t = S.TREND_SAMPLES.find(x => x.id === id); if (!t) return;
    if (state.purchases.some(p => p.name === t.name)) { toast('이미 매입가 관리에 있는 상품입니다: ' + t.name); return; }
    state.purchases.push(normalizePurchase({
      id: 'p' + Date.now(), name: t.name, supplier: 'AI 트렌드 샘플', costKrw: t.costKrw, weightG: t.weightG,
      memo: t.reason, category: t.category, features: t.features
    }, state.purchases.length));
    saveState(); renderAll();
    toast('매입가 관리에 추가했습니다: ' + t.name);
  }
  function trendToBulk(id) {
    const t = S.TREND_SAMPLES.find(x => x.id === id); if (!t) return;
    const ta = $('bulkInput'); if (!ta) return;
    const line = [t.name, t.costKrw, t.weightG, t.categoryKo, t.features].join(', ');
    ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + line;
    $$('#bulkCountries input[type=checkbox]').forEach(i => { i.checked = t.countries.includes(i.value); });
    S.app.switchTab('bulk');
    toast('원클릭 대량 소싱 탭으로 보냈습니다 — 「원클릭 AI 대량 소싱 실행」을 누르세요');
  }

  /* ───────── AI 상품 비디오 생성 (보라색 글로우 부가 서비스 카드) ───────── */
  let videoGradSeq = 0; /* v1.2.1 — 섹션·모달 중복 렌더 시 SVG gradient id 고유화 */
  function videoAddonHtml(quotaCount) {
    const A = S.VIDEO_ADDON;
    const q = A.quotas.find(x => x.count === quotaCount) || A.quotas[0];
    const per = Math.round(q.price / q.count);
    const gid = 'vaG' + (++videoGradSeq);
    const camcorder = '<svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c084fc"/><stop offset="1" stop-color="#9333ea"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="17" fill="url(#' + gid + ')"/>' +
      '<rect x="10" y="21" width="30" height="22" rx="6" fill="#fff"/>' +
      '<path d="M42 27.5 54 20.5v23l-12-7z" fill="#f3e8ff"/>' +
      '<circle cx="17" cy="32" r="2.6" fill="#a855f7"/></svg>';
    return '<section class="bulk-addon-card video-addon-card" aria-label="AI 상품 비디오 생성 부가 서비스">' +
      '<div class="bulk-addon-glow video-glow" aria-hidden="true"></div>' +
      '<div class="bulk-addon-head">' +
        '<span class="bulk-addon-ico">' + camcorder + '</span>' +
        '<div class="bulk-addon-badges">' +
          '<span class="ba-badge ba-pink">' + A.badges[0] + '</span>' +
          '<span class="ba-badge ba-purple">' + A.badges[1] + '</span>' +
          '<span class="ba-badge ba-purple-line">' + A.badges[2] + '</span>' +
        '</div>' +
        '<h3 class="bulk-addon-title">' + A.name + '</h3>' +
        '<p class="bulk-addon-tag">' + A.tagline + '</p>' +
        '<p class="bulk-addon-desc">' + A.desc + '</p>' +
      '</div>' +
      '<ul class="bulk-addon-feats">' + A.features.map(f => '<li>' + f + '</li>').join('') +
        (A.soon && A.soon.length ? A.soon.map(f => '<li class="is-soon">' + f + ' <span class="soon-badge">2단계 예정</span></li>').join('') : '') + '</ul>' +
      '<div class="bulk-addon-quota">' +
        '<span class="bulk-addon-quota-label">월간 비디오 생성권</span>' +
        '<div class="bulk-quota-chips" role="group" aria-label="월간 비디오 생성권 수량 선택">' +
          A.quotas.map(x => '<button class="quota-chip' + (x.count === q.count ? ' is-active' : '') + '" data-video-quota="' + x.count + '" type="button" aria-pressed="' + (x.count === q.count) + '">' + x.count + '편</button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="bulk-addon-price">' +
        '<div class="bulk-addon-base">' + A.basePrice + ' <small>' + A.period + '</small></div>' +
        '<p class="bulk-addon-preview" data-addon-preview="video">선택: <strong>월간 비디오 생성권 ' + q.count + '편</strong> · 예상 월 요금 <strong>' + fmtWon(q.price) + '</strong> (VAT 별도) · 편당 ' + fmtWon(per) + ' <span class="bulk-addon-preview-note">— 결제 예정 금액 (서버 확정가 · 포트원 + KG이니시스 · 키 등록 대기)</span></p>' +
      '</div>' +
      '<button class="btn btn-purple btn-lg btn-block bulk-addon-cta" data-video-cta type="button">' + A.cta + '</button>' +
      '<p class="bulk-addon-foot">유료 플랜(STARTER/PRO/BUSINESS) 구독자 전용 부가 서비스 · 결제: 포트원(PortOne V2) + KG이니시스 · PG 심사·키 등록 대기</p>' +
    '</section>';
  }
  function renderVideoAddon() {
    ['videoAddonSection', 'videoAddonModal'].forEach(id => {
      const el = $(id); if (el) el.innerHTML = videoAddonHtml(videoQuota);
    });
  }

  /* ───────── 렌더 전체 ───────── */
  function renderAll() {
    renderDashboard();
    renderPurchases();
    renderSim();
    renderBoost();
    renderFlash();
    renderTrend();
  }

  /* ───────── 이벤트 바인딩 ───────── */
  function bindOps() {
    /* 매입가 관리 */
    if ($('btnPurSave')) $('btnPurSave').addEventListener('click', savePurForm);
    if ($('btnPurCancel')) $('btnPurCancel').addEventListener('click', () => { resetPurForm(); toast('수정을 취소했습니다'); });
    if ($('purchaseTbody')) $('purchaseTbody').addEventListener('click', (e) => {
      const ed = e.target.closest('[data-pur-edit]');
      const del = e.target.closest('[data-pur-del]');
      const mg = e.target.closest('[data-pur-margin]');
      if (ed) { editPurchase(ed.getAttribute('data-pur-edit')); return; }
      if (del) { deletePurchase(del.getAttribute('data-pur-del')); return; }
      if (mg) {
        const it = state.purchases.find(p => p.id === mg.getAttribute('data-pur-margin'));
        if (it && S.app && S.app.sendToMargin) S.app.sendToMargin(toProduct(it, 15, num(it.targetMarginPct, 20)));
      }
    });
    ['purName', 'purSupplier', 'purCost', 'purWeight', 'purMemo'].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); savePurForm(); } });
    });

    /* 캠페인 시뮬레이터 */
    ['simDiscount', 'simMinMargin'].forEach(id => {
      const el = $(id);
      if (el) { el.addEventListener('input', readSimInputs); el.addEventListener('change', readSimInputs); }
    });
    if ($('btnSimCsv')) $('btnSimCsv').addEventListener('click', exportSimCsv);

    /* 자동 부스팅 */
    if ($('boostCountry')) $('boostCountry').addEventListener('change', (e) => {
      state.boost.country = e.target.value; saveState(); renderDashboard(); tickBoost();
      toast(countryByCode(state.boost.country).flag + ' ' + countryByCode(state.boost.country).name + ' 대상으로 변경했습니다');
    });
    if ($('boostSlots')) $('boostSlots').addEventListener('change', (e) => {
      const pAttr = e.target.getAttribute('data-slot-product');
      const aAttr = e.target.getAttribute('data-slot-active');
      if (pAttr !== null) {
        const i = Number(pAttr);
        state.boost.slots[i].productId = e.target.value;
        if (!e.target.value) state.boost.slots[i].active = false;
        else if (!state.boost.slots[i].active) state.boost.slots[i].active = true;
        saveState(); renderBoost(); renderDashboard();
        toast('부스팅 슬롯 ' + (i + 1) + ' 상품을 저장했습니다');
      } else if (aAttr !== null) {
        const i = Number(aAttr);
        if (!state.boost.slots[i].productId && e.target.checked) { e.target.checked = false; toast('슬롯에 상품을 먼저 지정하세요'); return; }
        state.boost.slots[i].active = e.target.checked;
        saveState(); tickBoost(); renderDashboard();
      }
    });
    if ($('btnBoostRun')) $('btnBoostRun').addEventListener('click', () => {
      const active = state.boost.slots.filter(s => s.active && s.productId).length;
      if (!active) { toast('활성화된 부스팅 슬롯이 없습니다 — 상품을 지정하고 활성을 켜세요'); return; }
      const now = new Date();
      state.boost.lastRun = now.toISOString(); saveState();
      renderBoost();
      toast(active + '개 슬롯 자동 부스팅을 시뮬레이션했습니다 (쇼피 API 연동은 2단계 예정)');
    });

    /* 플래시딜 */
    ['flashBand', 'flashDiscount', 'flashStock', 'flashMinMargin'].forEach(id => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', () => renderFlashPreview(readFlashForm()));
        el.addEventListener('change', () => renderFlashPreview(readFlashForm()));
      }
    });
    if ($('btnFlashSave')) $('btnFlashSave').addEventListener('click', () => {
      state.flash = readFlashForm(); saveState(); renderFlash();
      toast('플래시딜 자동화 설정을 저장했습니다 (브라우저 시뮬레이션 · 쇼피 API 연동은 2단계 예정)');
    });

    /* AI 트렌드 */
    ['trendFilterCat', 'trendFilterCountry'].forEach(id => {
      const el = $(id); if (el) el.addEventListener('change', renderTrend);
    });
    if ($('trendGrid')) $('trendGrid').addEventListener('click', (e) => {
      const add = e.target.closest('[data-trend-add]');
      const bulk = e.target.closest('[data-trend-bulk]');
      if (add) { trendAdd(add.getAttribute('data-trend-add')); return; }
      if (bulk) { trendToBulk(bulk.getAttribute('data-trend-bulk')); return; }
    });

    /* 비디오 부가 서비스 카드 (섹션 + 모달 공용 이벤트 위임) */
    document.addEventListener('click', async (e) => {
      const chip = e.target.closest('[data-video-quota]');
      if (chip) {
        videoQuota = Number(chip.getAttribute('data-video-quota')) || 10;
        renderVideoAddon();
        const q = S.VIDEO_ADDON.quotas.find(x => x.count === videoQuota) || S.VIDEO_ADDON.quotas[0];
        toast('월간 비디오 생성권 ' + videoQuota + '편 선택 — 예상 월 요금 ' + fmtWon(q.price) + ' (VAT 별도)');
        return;
      }
      const cta = e.target.closest('[data-video-cta]');
      if (cta) {
        /* v1.4.0 — 부가 서비스 결제(단건): 서버 로그인 → 설정 시 결제창 / 키 등록 대기 시 안내 모달 */
        if (S.billing && S.billing.startAddon) {
          S.billing.startAddon('video', videoQuota);
          return;
        }
        const ok = await S.app.copyText('uuyt556@gmail.com');
        toast(ok ? '도입 문의 이메일 uuyt556@gmail.com 을 복사했습니다 ✓ (AI 상품 비디오 생성 · ' + videoQuota + '편)' : '도입 문의: uuyt556@gmail.com', 3200);
      }
    });
  }

  function init() {
    if (!$('panel-ops')) return;
    state = loadState();
    bindOps();
    renderVideoAddon();
    renderAll();
    if (!ticker) ticker = setInterval(tickBoost, 1000);
  }

  function onShow() {
    if (!state) return;
    renderAll();
    tickBoost();
  }

  S.ops = {
    init, onShow, renderAll,
    getState: () => state,
    // 테스트/확장용
    dashboardData, simRows, discountedBest, nextBoundary
  };
})();
