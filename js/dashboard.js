/* 쇼피메이트 AI v1.6.0 — 전체화면 분할 대시보드
 *  · 실제 앱·브라우저 로컬 상태만으로 KPI 4종(예상 평균 마진 · 등록 준비 상품 · 검수·옵션 현황 · 전체 작업 준비율)을 계산
 *  · 최근 작업·소싱 내역 / 최근 AI·자동화 활동 / 시작하기 가이드(4단계) 렌더링
 *  · 상단 상태 칩(플랜·마진 상품·소싱 목록·환율) 및 사이드바 환율 상태 동기화
 *  · 거짓 숫자·가짜 한도 없음 — 모든 값은 이 브라우저의 실제 데이터에서 파생됩니다. */
(function () {
  'use strict';
  const S = window.SM;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const C = () => S.calc || {};
  const fmtPct = (v, d) => (C().fmtPct ? C().fmtPct(v, d) : (Number(v) || 0).toFixed(d === undefined ? 1 : d) + '%');
  const fmtKRW = (v) => (C().fmtKRW ? C().fmtKRW(v) : '₩' + Math.round(Number(v) || 0).toLocaleString('en-US'));
  const fmtNum = (v, d) => (C().fmtNum ? C().fmtNum(v, d) : Number(v).toLocaleString('en-US'));

  const ICON = {
    margin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/></svg>',
    bulk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5z"/><path d="M3 8.5 12 14l9-5.5M12 14v7"/></svg>',
    localize: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
    creative: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-4.5-4.5L7 21"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
    tools: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
    diff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/></svg>',
    ops: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/></svg>',
    empty: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5z"/><path d="M3 8.5 12 14l9-5.5M12 14v7"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>'
  };

  const STEP_TITLES = ['8개국 마진·매입가 설정하기', '대량 소싱·엑셀 생성하기', 'AI 카피·썸네일 만들기', '위험 키워드 검수 완료하기'];
  const STEP_TABS = ['margin', 'bulk', 'localize', 'tools'];

  /* ───────── 로컬 플래그 (브라우저 저장) ───────── */
  function readFlags() {
    try {
      const raw = localStorage.getItem(S.DASH_KEY);
      const o = raw ? JSON.parse(raw) : {};
      return { marginTouched: !!(o && o.marginTouched), settingsSaved: !!(o && o.settingsSaved) };
    } catch (e) { return { marginTouched: false, settingsSaved: false }; }
  }
  function setFlag(k) {
    const f = readFlags(); if (f[k]) return;
    f[k] = true;
    try { localStorage.setItem(S.DASH_KEY, JSON.stringify(f)); } catch (e) { /* ignore */ }
  }

  /* ───────── 상태 수집 ───────── */
  function appState() { return (S.app && S.app.getState) ? S.app.getState() : null; }
  function savedInputs() {
    try { const raw = localStorage.getItem(S.INPUTS_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function inputsTouched() {
    const p = savedInputs(); if (!p) return false;
    const d = S.DEFAULT_PRODUCT || {};
    const keys = ['name', 'costKrw', 'weightG', 'domesticKrw', 'packingKrw', 'targetMarginPct', 'discountPct'];
    for (let i = 0; i < keys.length; i++) { if (String(p[keys[i]]) !== String(d[keys[i]])) return true; }
    if (Number(p.returnRatePct) > 0 || Number(p.adCostKrw) > 0) return true;
    if (p.netTargetPct !== undefined && Number(p.netTargetPct) !== 15) return true;
    return false;
  }
  function bulkInfo() {
    const st = (S.bulk && S.bulk.getState) ? S.bulk.getState() : null;
    const results = st && Array.isArray(st.results) ? st.results : [];
    let parsed = 0;
    const inp = $('bulkInput');
    if (inp && inp.value && inp.value.trim() && S.bulk && S.bulk.parseBulkText) {
      try { parsed = (S.bulk.parseBulkText(inp.value).products || []).length; } catch (e) { parsed = 0; }
    }
    const src = (S.sourcing && S.sourcing.getState) ? S.sourcing.getState() : null;
    const srcRows = (src && src.filter && Array.isArray(src.filter.rows)) ? src.filter.rows.length : 0;
    return { results, parsed, srcRows, listCount: Math.max(results.length, parsed, srcRows), state: st };
  }
  function locCount() { return document.querySelectorAll('#locResults .loc-card').length; }
  function templateCount() {
    try { const a = JSON.parse(localStorage.getItem(S.TEMPLATE_KEY) || '[]'); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; }
  }
  function preflightInfo() {
    const st = (S.preflight && S.preflight.getState) ? S.preflight.getState() : null;
    const rows = st && Array.isArray(st.rows) ? st.rows : [];
    let known = false, passed = 0;
    rows.forEach(r => { if (Array.isArray(r.issues)) { known = true; if (!r.issues.length) passed++; } });
    return { total: rows.length, passed: known ? passed : null };
  }
  function optionsInfo() {
    const last = (S.options && S.options.getLast) ? S.options.getLast() : null;
    return { rows: last && Array.isArray(last.rows) ? last.rows.length : 0 };
  }
  function diffInfo() {
    const st = (S.diffcheck && S.diffcheck.getState) ? S.diffcheck.getState() : null;
    const res = st && st.result;
    if (!res || !res.counts) return { total: 0, changed: 0 };
    const c = res.counts;
    return { total: c.total || 0, changed: (c.priceUp || 0) + (c.priceDown || 0) + (c.out || 0) + (c.restock || 0) + (c.added || 0) + (c.removed || 0) + (c.stockChange || 0) };
  }
  function creativeInfo() {
    const cs = (S.creative && S.creative.state) ? S.creative.state : null;
    const bs = (S.bulk && S.bulk.getState) ? S.bulk.getState() : null;
    return { userPhoto: !!(cs && cs.imgIsSample === false), semi: !!(bs && bs.semi && bs.semi.rendered) };
  }
  function opsInfo() {
    const st = (S.ops && S.ops.getState) ? S.ops.getState() : null;
    return { purchases: st && Array.isArray(st.purchases) ? st.purchases.length : 0, saved: !!localStorage.getItem(S.OPS_KEY) };
  }
  function configuredCountries() {
    const ap = appState(); const settings = ap && ap.settings;
    if (!settings || !settings.countries) return 0;
    return S.COUNTRIES.filter(c => { const x = settings.countries[c.code]; return x && Number(x.rate) > 0 && Number(x.commission) > 0; }).length;
  }
  function fxStatus() {
    const info = (S.app && S.app.getFxInfo) ? S.app.getFxInfo() : (S.fx && S.fx.info ? S.fx.info() : null);
    const st = info ? info.status : 'idle';
    if (st === 'live') return { cls: 'live', text: '실시간' };
    if (st === 'cached') return { cls: 'live', text: '실시간(캐시)' };
    if (st === 'stale') return { cls: 'warn', text: '캐시 기준' };
    if (st === 'fallback') return { cls: 'warn', text: '기본 기준' };
    if (st === 'loading') return { cls: 'loading', text: '확인 중' };
    return { cls: '', text: '확인 중' };
  }
  function oneclickState() { return (S.oneclick && S.oneclick.getState) ? S.oneclick.getState() : null; }
  function guideState() {
    const f = readFlags(); const bi = bulkInfo(); const pi = preflightInfo(); const ci = creativeInfo();
    const occ = oneclickState(); const ocDone = !!(occ && occ.done);
    const step1 = f.marginTouched || f.settingsSaved || inputsTouched() || opsInfo().saved || ocDone;
    const step2 = bi.listCount > 0 || ocDone;
    const step3 = locCount() > 0 || ci.userPhoto || ci.semi || ocDone;
    const step4 = pi.total > 0 || ocDone;
    return [step1, step2, step3, step4];
  }

  /* ───────── 렌더링 ───────── */
  function setChip(id, text) {
    const el = $(id); if (!el) return;
    const b = el.querySelector('b'); if (b) b.textContent = text;
  }
  function updateChips(marginCount, sourcingCount) {
    setChip('chipMargin', marginCount + '건');
    setChip('chipSourcing', sourcingCount + '건');
    const fxs = fxStatus();
    setChip('chipFx', fxs.text);
    const d1 = $('fxDotTop'), d2 = $('sideFxDot');
    [d1, d2].forEach(d => {
      if (!d) return;
      d.classList.toggle('is-live', fxs.cls === 'live');
      d.classList.toggle('is-warn', fxs.cls === 'warn');
      d.classList.toggle('is-loading', fxs.cls === 'loading');
    });
    const s = $('sideFxText'); if (s) s.textContent = fxs.text;
  }

  function renderMarginKpi(cur, fcode) {
    const valEl = $('kpiMarginValue'), noteEl = $('kpiMarginNote'), footEl = $('kpiMarginFoot'), tagEl = $('kpiMarginTag');
    const fc = fcode !== 'ALL' ? S.COUNTRIES.filter(c => c.code === fcode)[0] : null;
    if (tagEl) tagEl.textContent = fc ? (fc.flag + ' ' + fc.name) : '8개국 평균';
    const rows = cur && Array.isArray(cur.rows) ? cur.rows.filter(r => r.feasible) : [];
    if (!cur || !rows.length) {
      valEl.classList.add('is-empty'); valEl.textContent = '계산 전';
      noteEl.textContent = '마진 계산기에 상품을 입력하면 8개국 평균 실마진율이 표시됩니다.';
      footEl.innerHTML = '';
      return;
    }
    let pct = null, profit = null, target = null;
    if (fc) {
      const r = rows.filter(x => x.code === fc.code)[0];
      if (r) { pct = r.marginPct; profit = r.profitKrw; target = r; }
    } else {
      pct = rows.reduce((n, r) => n + r.marginPct, 0) / rows.length;
      profit = rows.reduce((n, r) => n + r.profitKrw, 0) / rows.length;
    }
    if (pct === null) {
      valEl.classList.add('is-empty'); valEl.textContent = '계산 불가';
      noteEl.textContent = (fc.name) + ' — 현재 상품 조건으로는 계산할 수 없습니다.';
      footEl.innerHTML = '';
      return;
    }
    valEl.classList.remove('is-empty');
    valEl.textContent = fmtPct(pct) + (fc ? '' : '');
    const prodName = (cur.product && cur.product.name) || '상품';
    noteEl.textContent = (fc ? fc.name + ' 실마진율' : '8개국 평균 실마진율') + ' · ' + prodName + ' · 평균 순수익 ' + fmtKRW(profit);
    const best = cur.best;
    let foot = '';
    if (best && !fc) foot += '<span class="kpi-pill is-good">최고 ' + esc(best.country.flag + ' ' + best.country.name) + ' ' + fmtPct(best.marginPct) + '</span>';
    if (fc && target) foot += '<span class="kpi-pill' + (profit < 0 ? ' is-warn' : ' is-good') + '">순수익 ' + fmtKRW(profit) + '</span>';
    foot += '<span class="kpi-pill">' + (rows.length) + '/8개국 계산 가능</span>';
    footEl.innerHTML = foot;
  }

  function renderProductsKpi(cur, batch, bi, sourcingExtra) {
    const valEl = $('kpiProductsValue'), noteEl = $('kpiProductsNote'), bar = $('kpiProductsBar');
    const marginCount = cur ? ((batch && batch.products && batch.products.length) ? batch.products.length : 1) : 0;
    const sourcingCount = Math.max(bi.listCount, sourcingExtra || 0);
    const total = marginCount + sourcingCount;
    valEl.innerHTML = total + '<small>건</small>';
    const conf = configuredCountries();
    const confPct = Math.round(conf / 8 * 100);
    if (bar) bar.style.width = confPct + '%';
    noteEl.textContent = '마진 ' + marginCount + '건 · 소싱 ' + sourcingCount + '건 · 요율 설정률 ' + confPct + '%(' + conf + '/8개국)';
    return { marginCount, sourcingCount };
  }

  function renderCheckKpi(pi, oi, di) {
    const valEl = $('kpiCheckValue'), noteEl = $('kpiCheckNote'), footEl = $('kpiCheckFoot');
    let value = '대기', empty = true, foot = '';
    if (pi.total > 0) {
      empty = false;
      value = (pi.passed !== null ? pi.passed + '/' + pi.total + ' 통과' : pi.total + '건 검수');
      if (pi.passed !== null) {
        foot += '<span class="kpi-pill is-good">통과 ' + pi.passed + '</span>';
        if (pi.total - pi.passed > 0) foot += '<span class="kpi-pill is-warn">오류 ' + (pi.total - pi.passed) + '</span>';
      }
    } else if (oi.rows > 0) {
      empty = false; value = '옵션 ' + oi.rows + '개';
      foot += '<span class="kpi-pill is-good">옵션 변환 완료</span>';
    } else if (di.total > 0) {
      empty = false; value = '변동 ' + di.changed + '건';
      foot += '<span class="kpi-pill' + (di.changed ? ' is-warn' : ' is-good') + '">' + di.total + '개 키 비교</span>';
    } else {
      foot += '<span class="kpi-pill">아직 검수 전</span>';
    }
    valEl.classList.toggle('is-empty', empty);
    valEl.textContent = value;
    noteEl.textContent = '위험 키워드 검수 ' + pi.total + '건 · 옵션 변환 ' + oi.rows + '건 · 가격·품절 비교 ' + di.total + '건';
    footEl.innerHTML = foot;
  }

  function renderGuide(steps) {
    const done = steps.filter(Boolean).length;
    const pct = Math.round(done / 4 * 100);
    const countEl = $('guideCount'); if (countEl) countEl.textContent = done + '/4 완료';
    const bar = $('guideBar'); if (bar) bar.style.width = pct + '%';
    const wrap = $('guideBarWrap'); if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
    const pctEl = $('guidePct'); if (pctEl) pctEl.textContent = pct + '%';
    const lis = document.querySelectorAll('#guideSteps .guide-step');
    for (let i = 0; i < lis.length; i++) lis[i].classList.toggle('is-done', !!steps[i]);
    const kVal = $('kpiReadyValue'); if (kVal) kVal.textContent = pct + '%';
    const kBar = $('kpiReadyBar'); if (kBar) kBar.style.width = pct + '%';
    const kNote = $('kpiReadyNote');
    if (kNote) kNote.textContent = done === 4 ? '모든 단계 완료 — 바로 판매를 시작해 보세요!' : ('완료 ' + done + '/4 · 남은 단계 ' + (4 - done));
    const foot = $('guideFootText');
    if (foot) foot.textContent = done === 4 ? '모든 단계를 완료했습니다 — 이제 판매를 시작해 보세요!' : ('다음 단계: ' + STEP_TITLES[done] + ' — 바로가기를 눌러 이어서 진행하세요.');
    return done;
  }

  function recentItems(cur, batch, bi, ops, occ) {
    const items = [];
    if (occ && occ.done) {
      items.push({
        ico: ICON.bulk, tab: 'oneclick',
        title: '원클릭 전체 실행 · ' + occ.productCount + '개 상품 × ' + (occ.codes ? occ.codes.length : 0) + '개국',
        sub: '소싱→옵션→검수→AI 카피→썸네일→10초 영상→대량 엑셀 · ' + (occ.xlsxName || ''),
        meta: occ.productCount + '상품', metaSub: '원클릭'
      });
    }
    if (cur) {
      const p = cur.product || {};
      const best = cur.best;
      items.push({
        ico: ICON.margin, tab: 'margin',
        title: '마진 계산 · ' + (p.name || '상품'),
        sub: '원가 ' + fmtKRW(p.costKrw || 0) + ' · 무게 ' + fmtNum(p.weightG || 0) + 'g · 목표 마진 ' + fmtPct(p.targetMarginPct || 0) + ' · 할인 ' + fmtPct(p.discountPct || 0),
        meta: best ? fmtPct(best.marginPct) : '—', metaSub: best ? best.country.name : ''
      });
    }
    if (batch && batch.products && batch.products.length) {
      items.push({
        ico: ICON.margin, tab: 'margin',
        title: 'CSV 일괄 마진 · ' + (batch.fileName || '업로드 파일'),
        sub: batch.products.length + '개 상품 × 8개국 마진 계산 완료',
        meta: batch.products.length + '건', metaSub: '일괄'
      });
    }
    if (bi.results.length) {
      const codes = (bi.results[0] && bi.results[0].codes) ? bi.results[0].codes.length : 0;
      items.push({
        ico: ICON.bulk, tab: 'bulk',
        title: '대량 소싱 완료 · ' + bi.results.length + '개 상품',
        sub: '마진·현지화 카피·1:1 썸네일 생성' + (codes ? ' · ' + codes + '개국' : ''),
        meta: bi.results.length + '상품', metaSub: '소싱'
      });
    } else if (bi.parsed > 0) {
      items.push({
        ico: ICON.bulk, tab: 'bulk',
        title: '소싱 목록 준비 · ' + bi.parsed + '개 상품',
        sub: '「원클릭 AI 대량 소싱 실행」을 누르면 마진·카피·썸네일·엑셀이 생성됩니다',
        meta: bi.parsed + '건', metaSub: '소싱'
      });
    }
    if (bi.srcRows > 0) {
      items.push({
        ico: ICON.bulk, tab: 'bulk',
        title: '수익성 필터 · ' + bi.srcRows + '개 상품 분석',
        sub: '최소 마진율·최대 매입가·저수익 숨김 조건으로 분석',
        meta: bi.srcRows + '건', metaSub: '소싱'
      });
    }
    if (ops.saved && ops.purchases > 0) {
      items.push({
        ico: ICON.ops, tab: 'ops',
        title: '매입가 관리 · ' + ops.purchases + '개 상품',
        sub: '운영·트렌드 — 상품 매입가·공급처 관리',
        meta: ops.purchases + '건', metaSub: '운영'
      });
    }
    return items;
  }

  function activityItems(bi, pi, oi, di, ci, occ) {
    const items = [];
    if (occ && occ.done) {
      items.push({ ico: ICON.spark, tab: 'oneclick', title: '원클릭 파이프라인 완료 · ' + occ.productCount + '상품 × ' + (occ.codes ? occ.codes.length : 0) + '개국', sub: '썸네일 ' + occ.thumbCount + '장 · 9:16 ' + occ.tallCount + '장 · 10초 영상 ' + occ.videoCount + '편 · 검수 ' + occ.preflightPassed + '/' + occ.preflightTotal + ' 통과 · ' + (occ.xlsxName || ''), meta: '완료', metaSub: '원클릭' });
    }
    const lc = locCount();
    if (lc > 0) items.push({ ico: ICON.localize, tab: 'localize', title: 'AI 현지화 카피 · ' + lc + '개국', sub: 'SEO 상품명 · 핵심 포인트 5줄 · 상세 설명 · 해시태그 생성', meta: '완료', metaSub: 'AI' });
    const tc = templateCount();
    if (tc > 0) items.push({ ico: ICON.localize, tab: 'localize', title: '설명 템플릿 · ' + tc + '개 저장', sub: 'AI 현지화 설명 템플릿 (브라우저 저장)', meta: tc + '개', metaSub: '템플릿' });
    if (ci.userPhoto) items.push({ ico: ICON.creative, tab: 'creative', title: '내 상품 사진 썸네일 합성', sub: '1:1 · 9:16 · 3종 변형 썸네일(1080×1080 PNG)', meta: '완료', metaSub: '썸네일' });
    if (ci.semi) items.push({ ico: ICON.creative, tab: 'bulk', title: '반자동 소싱 이미지 3종 생성', sub: '업로드 사진 기반 썸네일 변형 · 기기 내 처리', meta: '완료', metaSub: '이미지' });
    if (pi.total > 0) items.push({ ico: ICON.shield, tab: 'tools', title: '등록 전 자동 검수 · ' + pi.total + '건', sub: '상품명·이미지·가격·무게·옵션·위험 키워드 점검' + (pi.passed !== null ? ' · 통과 ' + pi.passed + '건' : ''), meta: pi.total + '건', metaSub: '검수' });
    if (oi.rows > 0) items.push({ ico: ICON.tools, tab: 'tools', title: '옵션 자동 변환 · ' + oi.rows + '개', sub: '국내 옵션명 → 영문 표준화·조합 생성·오류 감지', meta: oi.rows + '개', metaSub: '옵션' });
    if (di.total > 0) items.push({ ico: ICON.diff, tab: 'tools', title: '가격·품절 변동 비교 · ' + di.total + '개 키', sub: '변동 ' + di.changed + '건 감지 (가격↑↓·품절·신규·삭제·재고)', meta: di.changed + '건', metaSub: 'Diff' });
    if (bi.results.length && bi.state && bi.state.geminiUsed) items.push({ ico: ICON.spark, tab: 'bulk', title: '대량 소싱 AI 카피 사용', sub: '내장 AI(키리스)로 현지화 카피 생성', meta: 'AI', metaSub: '대량' });
    return items;
  }

  function listHtml(items) {
    return '<div class="dash-list">' + items.map(it =>
      '<div class="dash-row">' +
        '<span class="dash-row-ico">' + it.ico + '</span>' +
        '<div class="dash-row-main"><strong>' + esc(it.title) + '</strong><small>' + esc(it.sub) + '</small></div>' +
        '<div class="dash-row-meta"><b>' + esc(it.meta) + '</b>' + esc(it.metaSub) + '</div>' +
        '<button class="dash-row-go" type="button" data-dash-go="' + esc(it.tab) + '">열기 →</button>' +
      '</div>').join('') + '</div>';
  }

  function refresh() {
    const view = $('view-dashboard');
    if (!view) return;
    const ap = appState();
    if (!ap) return;
    const cur = ap.current, batch = ap.batch;
    const bi = bulkInfo(), pi = preflightInfo(), oi = optionsInfo(), di = diffInfo(), ci = creativeInfo(), ops = opsInfo();
    const occ = oneclickState();
    const ocDone = !!(occ && occ.done);
    const steps = guideState();

    const filterEl = $('dashCountryFilter');
    const fcode = filterEl ? filterEl.value : 'ALL';

    renderMarginKpi(cur, fcode);
    const counts = renderProductsKpi(cur, batch, bi, ocDone ? occ.productCount : 0);
    renderCheckKpi(pi, oi, di);
    renderGuide(steps);
    updateChips(counts.marginCount, counts.sourcingCount);

    /* 최근 작업 · 소싱 내역 */
    const recentEl = $('dashRecentBody');
    if (recentEl) {
      const items = recentItems(cur, batch, bi, ops, occ);
      if (items.length) recentEl.innerHTML = listHtml(items);
      else recentEl.innerHTML =
        '<div class="dash-empty">' +
          '<span class="dash-empty-ico">' + ICON.empty + '</span>' +
          '<strong>최근 작업 내역이 없습니다</strong>' +
          '<p>첫 마진 계산이나 대량 소싱을 시작하면 이곳에 최근 작업이 표시됩니다.</p>' +
          '<div class="dash-empty-actions">' +
            '<button class="btn btn-primary btn-sm" type="button" data-dash-go="bulk">대량 소싱으로 이동</button>' +
            '<button class="btn btn-outline btn-sm" type="button" data-dash-go="margin">마진 계산 시작</button>' +
          '</div>' +
        '</div>';
    }

    /* 최근 AI·자동화 활동 */
    const actEl = $('dashActivityBody');
    if (actEl) {
      const items = activityItems(bi, pi, oi, di, ci, occ);
      if (items.length) actEl.innerHTML = listHtml(items);
      else actEl.innerHTML =
        '<div class="dash-empty">' +
          '<span class="dash-empty-ico">' + ICON.spark + '</span>' +
          '<strong>AI·자동화 활동이 없습니다</strong>' +
          '<p>현지화 카피·썸네일 합성·자동 검수를 실행하면 이곳에 활동 내역이 쌓입니다.</p>' +
          '<div class="dash-empty-actions">' +
            '<button class="btn btn-primary btn-sm" type="button" data-dash-go="localize">AI 카피·썸네일 만들기</button>' +
          '</div>' +
        '</div>';
    }
  }

  /* ───────── 이벤트 ───────── */
  function goTab(tab) {
    if (S.app && S.app.switchTab) S.app.switchTab(tab);
  }
  function nextGuideStep() {
    const steps = guideState();
    const idx = steps.indexOf(false);
    if (idx < 0) {
      if (S.app && S.app.toast) S.app.toast('모든 단계를 완료했습니다 — 바로 판매를 시작해 보세요!', 2600);
      return;
    }
    goTab(STEP_TABS[idx]);
  }
  function bind() {
    const fxBtn = $('btnDashFx');
    if (fxBtn) fxBtn.addEventListener('click', () => { if (S.app && S.app.refreshFx) S.app.refreshFx(); });
    const filterEl = $('dashCountryFilter');
    if (filterEl) filterEl.addEventListener('change', refresh);
    const nextBtn = $('btnGuideNext');
    if (nextBtn) nextBtn.addEventListener('click', nextGuideStep);
    /* 동적으로 그린 대시보드 리스트의 열기 버튼 (이벤트 위임) */
    document.addEventListener('click', (e) => {
      const go = e.target.closest('[data-dash-go]');
      if (!go) return;
      goTab(go.getAttribute('data-dash-go'));
    });
    /* 시작하기 가이드 1단계 판정용 — 마진 입력·설정 저장 등 실제 사용자 조작 감지 */
    document.addEventListener('input', (e) => {
      if (e.target && e.target.closest && e.target.closest('#panel-margin, #modalSettings')) setFlag('marginTouched');
    }, true);
    document.addEventListener('click', (e) => {
      if (e.target.closest && e.target.closest('#btnLoadDefault')) setFlag('marginTouched');
      if (e.target.closest && e.target.closest('#btnSaveSettings')) setFlag('settingsSaved');
    });
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }

  function init() {
    bind();
    refresh();
    setTimeout(refresh, 700);
    setTimeout(refresh, 1800);
  }

  S.dashboard = { refresh, init, getGuideState: guideState };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
