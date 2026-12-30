/* 쇼피메이트 AI v1.6.0 — 🚀 원클릭 전체 실행 (소싱 → 영상 → 대량엑셀)
 *  버튼 한 번으로 7단계 순차 자동 실행:
 *   ① 소싱 파싱 & 8개국 마진·판매가 계산 (실시간 환율 반영)
 *   ② 옵션 한→영 자동 변환 (기존 174항목 변환기 S.options.convert)
 *   ③ 위험 키워드 검수 (기존 검수기 S.preflight.auditRow)
 *   ④ AI 현지화 카피 생성 (S.ai.generate · 429/오류 시 템플릿 자동 대체)
 *   ⑤ 썸네일 이미지 생성 1:1(S.bulk.renderBulkThumb) · 9:16(S.creative.renderAll → cvTall)
 *   ⑥ 10초 모션 영상(.webm) 자동 생성 (S.creative.recordMotionVideo · Canvas + MediaRecorder)
 *   ⑦ 쇼피 대량등록용 .xlsx 자동 생성 & 다운로드 (S.xlsx.exportBulk + 옵션·검수·영상 파일명 시트)
 *  · 실제 실행·다운로드 영역은 기존 #wsGate 잠금(#wsLockWrap 안) 정책을 그대로 따른다.
 *  · 모든 처리는 브라우저에서만 이뤄지며 상품 사진도 서버로 전송되지 않는다. */
(function () {
  'use strict';
  const S = window.SM;
  const C = () => S.calc || {};
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (m, ms) => { if (S.app && S.app.toast) S.app.toast(m, ms); };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const fmtKRW = (v) => C().fmtKRW ? C().fmtKRW(v) : '₩' + Math.round(Number(v) || 0).toLocaleString('en-US');
  const fmtPct = (v, d) => C().fmtPct ? C().fmtPct(v, d) : (Number(v) || 0).toFixed(d === undefined ? 1 : d) + '%';
  const fmtNum = (v, d) => C().fmtNum ? C().fmtNum(v, d) : Number(v).toLocaleString('en-US');

  const MAIN_CODES = ['SG', 'PH', 'VN', 'TH'];
  const oc = {
    running: false,
    done: false,
    results: [],
    codes: [],
    optionsAll: [],
    optionsSummary: null,
    xlsxName: '',
    xlsxSheets: [],
    startedAt: 0,
    elapsedMs: 0,
    productCount: 0,
    videoCount: 0,
    tallCount: 0,
    thumbCount: 0,
    preflightPassed: 0,
    preflightTotal: 0,
    aiEngine: ''
  };

  /* ───────── 진행 UI ───────── */
  function setProgress(pct, text) {
    const v = Math.max(0, Math.min(100, Math.round(pct)));
    if ($('ocBar')) $('ocBar').style.width = v + '%';
    if ($('ocBarWrap')) $('ocBarWrap').setAttribute('aria-valuenow', String(v));
    if ($('ocPct')) $('ocPct').textContent = v + '%';
    if (text && $('ocProgressSub')) $('ocProgressSub').textContent = text;
  }
  function setLog(text) { if ($('ocLog')) $('ocLog').textContent = text; }
  function resetSteps() {
    $$('#ocSteps .oc-step').forEach(li => {
      li.classList.remove('is-active', 'is-done', 'is-error');
      const st = li.querySelector('.oc-step-state'); if (st) st.textContent = '대기';
    });
  }
  function stepState(i, state, label) {
    const li = document.querySelector('#ocSteps .oc-step[data-step="' + i + '"]');
    if (!li) return;
    li.classList.remove('is-active', 'is-done', 'is-error');
    li.classList.add('is-' + state);
    const st = li.querySelector('.oc-step-state');
    if (st) st.textContent = label || (state === 'done' ? '완료' : (state === 'active' ? '실행 중' : (state === 'error' ? '오류' : '대기')));
  }

  /* ───────── 입력 파싱 ───────── */
  function selectedCodes() {
    return $$('#ocCountries input[type=checkbox]:checked').map(i => i.value);
  }
  function updateCountryState() {
    const n = selectedCodes().length;
    const el = $('ocCountryState'); if (el) el.textContent = n + '개국 선택';
  }
  function parseInputText() {
    const text = ($('ocInput') && $('ocInput').value ? $('ocInput').value : '');
    if (!text.trim()) return { products: [], errors: ['상품 목록을 입력하세요 (예: 상품명, 원가, 무게g, 카테고리, 특징)'] };
    const firstLine = text.split(/\r?\n/).find(l => l.trim() && !l.trim().startsWith('#')) || '';
    const head = firstLine.replace(/\s+/g, '').toLowerCase();
    const looksHeader = /상품명|product|name/.test(head) && /원가|cost|무게|weight| 카테고리|category/.test(head);
    if (looksHeader && S.bulk && S.bulk.parseBulkCsv) return S.bulk.parseBulkCsv(text);
    return (S.bulk && S.bulk.parseBulkText) ? S.bulk.parseBulkText(text) : { products: [], errors: ['파서를 불러오지 못했습니다'] };
  }
  function autoOptionsFor(product) {
    const base = Math.max(1000, Math.round(((Number(product.costKrw) || 0) * 2) / 100) * 100);
    return '블랙 / M / ' + base + ' / 50\n화이트 / L / ' + (base + 1000) + ' / 30';
  }
  function optionsTextFor(product) {
    const v = ($('ocOptions') && $('ocOptions').value) ? $('ocOptions').value.trim() : '';
    return v || autoOptionsFor(product);
  }
  function priceTextFor(res) {
    if (res.best && res.best.feasible) return C().fmtLocal(res.best.discLocal, res.best.country);
    return fmtKRW((Number(res.product.costKrw) || 0) * 2);
  }
  function subTextFor(res) {
    const f = String(res.product.features || '').split(/[\/|\n]+/).map(s => s.trim()).filter(Boolean);
    return f[0] || 'Shopee 8개국 크로스보더 · 한국 직배송';
  }
  function badgeFor(res) {
    const d = Math.round(Number(res.product.discountPct) || 0);
    return d > 0 ? '-' + d + '%' : '';
  }
  function creativePayload(res) {
    return { headline: res.product.name, sub: subTextFor(res), price: priceTextFor(res), badge: badgeFor(res) };
  }

  /* ───────── 파일 다운로드 도우미 ───────── */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } a.remove(); }, 2500);
  }
  function canvasToBlob(canvas) {
    return new Promise(resolve => {
      if (!canvas) { resolve(null); return; }
      if (canvas.toBlob) canvas.toBlob(b => resolve(b), 'image/png');
      else resolve(null);
    });
  }
  async function downloadCanvas(canvas, filename) {
    const blob = await canvasToBlob(canvas);
    if (blob) downloadBlob(blob, filename);
  }

  /* ───────── 엑셀 빌드 (자동 다운로드 + 다시 받기 버튼 공용) ───────── */
  function buildXlsxOpts() {
    const extraHeaders = ['옵션(영문)', '검수 결과', '9:16 숏폼 파일명', '10초 모션 영상 파일명'];
    const extraCells = oc.results.map(res => {
      const optNames = (res.optionsRes && res.optionsRes.rows ? res.optionsRes.rows : [])
        .map(r => r.optionName).filter(Boolean).slice(0, 4).join(' ; ');
      const audit = res.audit || [];
      const auditTxt = audit.length ? ('오류 ' + audit.length + '건: ' + audit.map(i => i.type + (i.matched ? '(' + i.matched + ')' : '')).join(', ')) : '통과';
      return [optNames || '(옵션 없음)', auditTxt, res.tallName || '', res.videoName || ''];
    });
    const auditRows = [['No', '상품명', '검수 결과', '오류 건수', '오류 내용', '1:1 이미지', '9:16 카드', '모션 영상']];
    oc.results.forEach((res, i) => {
      const audit = res.audit || [];
      auditRows.push([i + 1, res.product.name, audit.length ? '오류' : '통과', audit.length,
        audit.map(x => x.type + (x.detail ? ' — ' + x.detail : '') + (x.matched ? ' (“' + x.matched + '”)' : '')).join(' ; '),
        res.thumbName || '', res.tallName || '', res.videoName || '']);
    });
    const optRows = (S.options && S.options.toCsvRows) ? S.options.toCsvRows(oc.optionsAll) : [['No', '옵션']];
    const extraSheets = [
      { name: '검수결과', rows: auditRows, widths: [6, 30, 10, 9, 60, 24, 24, 26] },
      { name: '옵션변환', rows: optRows, widths: [6, 30, 26, 14, 12, 14, 12, 10, 10, 40] }
    ];
    return {
      filename: 'shopeemate-oneclick-all-v' + S.VERSION + '.xlsx',
      extraHeaders: extraHeaders,
      extraCells: extraCells,
      extraSheets: extraSheets,
      guideLines: [
        ['원클릭 전체 실행 (v1.6.0)', '소싱 → 8개국 마진 → 옵션 한→영 → 위험 키워드 검수 → AI 현지화 카피 → 1:1·9:16 썸네일 → 10초 모션 영상(.webm) → 대량등록 엑셀 .xlsx 를 버튼 한 번으로 생성했습니다.'],
        ['파일 구성', '1:1 썸네일 PNG · 9:16 숏폼 카드 PNG · 10초 모션 영상(.webm)은 앱의 완료 결과 카드에서 개별/전체 다운로드할 수 있습니다. 이 엑셀에는 각 파일명이 함께 기록됩니다.'],
        ['검수·옵션', '검수결과·옵션변환 시트에 상품별 위험 키워드 점검 결과와 한→영 옵션 변환 결과가 담겨 있습니다.']
      ]
    };
  }
  async function runXlsxDownload(showToast) {
    try {
      const out = await S.xlsx.exportBulk(oc.results, oc.codes, buildXlsxOpts());
      oc.xlsxName = out.file;
      oc.xlsxSheets = out.sheets || [];
      if (showToast) toast('쇼피 대량등록 엑셀(.xlsx)을 내려받았습니다 — ' + out.products + '상품 × ' + oc.codes.length + '개국 = ' + out.rows + '행 · 시트: ' + out.sheets.join(', '), 4200);
      return out;
    } catch (err) {
      /* 엑셀 라이브러리 로드 실패 시 CSV로 자동 대체 */
      const rows = S.bulk.bulkExportRows(oc.results, oc.codes);
      const name = 'shopeemate-oneclick-all-v' + S.VERSION + '.csv';
      C().downloadText(name, C().toCsv(rows), 'text/csv');
      oc.xlsxName = name;
      oc.xlsxSheets = ['CSV 대체'];
      if (showToast) toast('엑셀 라이브러리를 불러오지 못해 CSV로 대신 저장했습니다 — ' + (err && err.message ? err.message : err), 4400);
      return { file: name, products: oc.results.length, rows: rows.length - 1, sheets: ['CSV 대체'] };
    }
  }

  /* ───────── 결과 카드 렌더 ───────── */
  function renderResults() {
    const card = $('ocResultCard');
    if (!card) return;
    card.hidden = false;
    const totalRows = oc.results.length * oc.codes.length;
    const sub = $('ocResultSub');
    if (sub) sub.textContent = oc.results.length + '개 상품 × ' + oc.codes.length + '개국(' + oc.codes.join('·') + ') · ' +
      (oc.aiEngine === 'byo' ? '내 Gemini 키(BYO) 현지화' : (oc.aiEngine === 'proxy' ? '내장 AI(키리스) 현지화' : '템플릿 현지화')) +
      ' · 썸네일 ' + oc.thumbCount + '장 · 9:16 카드 ' + oc.tallCount + '장 · 모션 영상 ' + oc.videoCount + '편 · 대량등록 ' + totalRows + '행';
    const badge = $('ocResultBadge');
    if (badge) { badge.className = 'pill pill-orange'; badge.textContent = '완료 · ' + oc.results.length + '상품'; }
    const sum = $('ocSummary');
    if (sum) {
      const optN = oc.optionsAll.length;
      const optErr = oc.optionsSummary ? oc.optionsSummary.errorRows : 0;
      const chips = [
        ['상품', oc.results.length + '개'],
        ['타깃 국가', oc.codes.length + '개국'],
        ['마진 계산', totalRows + '행'],
        ['옵션 변환', optN + '개' + (optErr ? ' (오류 ' + optErr + ')' : '')],
        ['검수 통과', oc.preflightPassed + '/' + oc.preflightTotal],
        ['AI 카피', totalRows + '편'],
        ['1:1 썸네일', oc.thumbCount + '장'],
        ['9:16 카드', oc.tallCount + '장'],
        ['10초 영상', oc.videoCount + '편'],
        ['대량 엑셀', oc.xlsxName || '—']
      ];
      sum.innerHTML = chips.map(c => '<span class="oc-sum-chip"><small>' + esc(c[0]) + '</small><b>' + esc(c[1]) + '</b></span>').join('');
    }
    const list = $('ocResultsList');
    if (list) {
      list.innerHTML = oc.results.map((res, i) => {
        const audit = res.audit || [];
        const best = res.best;
        const srcTxt = res.locSource === 'proxy' ? '내장 AI' : (res.locSource === 'gemini' ? '내 Gemini 키' : '템플릿');
        const files = [res.thumbName, res.tallName, res.videoName].filter(Boolean).join(' · ');
        return '<div class="oc-res-row" data-idx="' + i + '">' +
          '<div class="oc-res-thumb"><span class="oc-slot" data-slot="thumb-' + i + '"></span><small>' + esc(res.thumbName) + '</small></div>' +
          '<div class="oc-res-tall"><span class="oc-slot" data-slot="tall-' + i + '"></span><small>' + esc(res.tallName || '—') + '</small></div>' +
          '<div class="oc-res-main">' +
            '<strong>' + (i + 1) + '. ' + esc(res.product.name) + '</strong>' +
            '<small>' + (best ? ('최고 ' + esc(best.country.flag + ' ' + best.country.name) + ' ' + fmtPct(best.marginPct) + ' · 순수익 ' + fmtKRW(best.profitKrw)) : '마진 계산 불가') +
              ' · ' + (audit.length ? ('검수 오류 ' + audit.length + '건') : '검수 통과') +
              ' · 옵션 ' + ((res.optionsRes && res.optionsRes.rows) ? res.optionsRes.rows.length : 0) + '개 · 카피 ' + srcTxt + '</small>' +
            '<div class="oc-res-files">' + esc(files) + (res.videoBlob ? (' (' + Math.round(res.videoBlob.size / 1024) + 'KB)') : '') + '</div>' +
            '<div class="oc-res-actions">' +
              '<button class="btn btn-outline btn-xs" type="button" data-oc-dl="thumb" data-idx="' + i + '">⬇ 1:1 PNG</button>' +
              '<button class="btn btn-outline btn-xs" type="button" data-oc-dl="tall" data-idx="' + i + '">⬇ 9:16 PNG</button>' +
              (res.videoBlob ? '<button class="btn btn-outline btn-xs" type="button" data-oc-dl="video" data-idx="' + i + '">⬇ .webm</button>' : '') +
              (audit.length ? '<span class="oc-warn">⚠ ' + esc(audit.map(x => x.type + (x.matched ? '(' + x.matched + ')' : '')).join(', ')) + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('');
      /* 캔버스 썸네일 부착 (같은 캔버스 요소를 그대로 표시) */
      oc.results.forEach((res, i) => {
        const slotT = list.querySelector('[data-slot="thumb-' + i + '"]');
        if (slotT && res.thumbCanvas) { res.thumbCanvas.classList.add('oc-mini'); slotT.appendChild(res.thumbCanvas); }
        const slotL = list.querySelector('[data-slot="tall-' + i + '"]');
        if (slotL && res.tallCanvas) {
          const prev = document.createElement('canvas'); prev.width = 270; prev.height = 480;
          try { prev.getContext('2d').drawImage(res.tallCanvas, 0, 0, 270, 480); } catch (e) { /* ignore */ }
          prev.className = 'oc-mini'; slotL.appendChild(prev);
        }
      });
    }
  }

  /* ───────── 메인 파이프라인 ───────── */
  async function run() {
    if (oc.running) return;
    const parsed = parseInputText();
    if (!parsed.products.length) {
      toast((parsed.errors && parsed.errors[0]) || '상품 목록을 입력하세요 (예: 상품명, 원가, 무게g, 카테고리, 특징)', 3600);
      return;
    }
    const codes = selectedCodes();
    if (!codes.length) { toast('타깃 국가를 1개 이상 선택하세요', 3200); return; }
    const products = parsed.products.slice(0, 20);
    if (parsed.products.length > 20) toast('한 번에 최대 20개 상품까지 처리합니다 — 앞의 20개만 실행합니다', 3200);

    const ap = S.app.getState();
    const settings = ap.settings;
    const durSec = 10;

    oc.running = true; oc.done = false; oc.startedAt = Date.now(); oc.elapsedMs = 0;
    oc.results = []; oc.codes = codes.slice(); oc.optionsAll = []; oc.optionsSummary = null;
    oc.xlsxName = ''; oc.xlsxSheets = []; oc.productCount = products.length;
    oc.videoCount = 0; oc.tallCount = 0; oc.thumbCount = 0; oc.preflightPassed = 0; oc.preflightTotal = 0; oc.aiEngine = '';

    const runBtn = $('ocRun');
    if (runBtn) { runBtn.disabled = true; runBtn.textContent = '🚀 원클릭 전체 실행 중…'; }
    if ($('ocResultCard')) $('ocResultCard').hidden = true;
    const badge = $('ocBadge'); if (badge) { badge.className = 'pill pill-blue'; badge.textContent = '실행 중'; }
    resetSteps();
    setProgress(0, products.length + '개 상품 × ' + codes.length + '개국 원클릭 파이프라인 시작…');
    setLog('🚀 원클릭 전체 실행을 시작했습니다 — 소싱 → 영상 → 대량엑셀 순서로 진행합니다.');

    try {
      /* ── ① 소싱 파싱 & 8개국 마진·판매가 계산 ── */
      stepState(1, 'active', '실행 중');
      setProgress(6, '① 소싱 파싱 & 8개국 마진·판매가 계산 중…');
      setLog('① 상품 목록 ' + products.length + '개를 분석하고 실시간 환율로 8개국 마진·판매가를 계산하는 중…');
      await sleep(120);
      for (let i = 0; i < products.length; i++) {
        const p = products[i];
        const cal = C().calcAll(settings, p);
        const calcRows = codes.map(code => cal.rows.find(r => r.code === code)).filter(Boolean);
        let best = null;
        calcRows.forEach(r => {
          if (r.feasible && (!best || r.marginPct > best.marginPct + 1e-9 || (Math.abs(r.marginPct - best.marginPct) < 1e-9 && r.profitKrw > best.profitKrw))) best = r;
        });
        best = best || calcRows.find(r => r.feasible) || calcRows[0] || null;
        const n = String(i + 1).padStart(2, '0');
        oc.results.push({
          product: p, calcRows: calcRows, best: best, localized: {}, bestLoc: null,
          codes: codes.slice(),
          thumbName: 'sm-oc-' + n + '-thumb-1x1.png', tallName: 'sm-oc-' + n + '-card-9x16.png', videoName: '',
          thumbReady: false, audit: [], optionsRes: null, locSource: ''
        });
        setProgress(6 + Math.round((i + 1) / products.length * 9), '① 8개국 마진 계산 ' + (i + 1) + '/' + products.length + ' — ' + p.name);
        await sleep(40);
      }
      stepState(1, 'done', '완료');
      setProgress(15, '① 완료 — ' + oc.results.length + '개 상품 × ' + codes.length + '개국 마진·판매가 계산');

      /* ── ② 옵션 한→영 자동 변환 ── */
      stepState(2, 'active', '실행 중');
      setLog('② 옵션명을 174항목 한→영 사전으로 변환·검증하는 중…');
      await sleep(60);
      oc.results.forEach(res => {
        const text = optionsTextFor(res.product);
        let out;
        try { out = S.options.convert(text); } catch (e) { out = { rows: [], globalErrors: [String(e && e.message || e)], summary: null }; }
        res.optionsRes = out;
        (out.rows || []).forEach(r => oc.optionsAll.push(r));
        if (out.summary) {
          if (!oc.optionsSummary) oc.optionsSummary = { total: 0, pass: 0, errorRows: 0 };
          oc.optionsSummary.total += out.summary.total;
          oc.optionsSummary.pass += out.summary.pass;
          oc.optionsSummary.errorRows += out.summary.errorRows;
        }
      });
      stepState(2, 'done', '완료 (' + oc.optionsAll.length + '개)');
      setProgress(24, '② 완료 — 옵션 ' + oc.optionsAll.length + '개 한→영 변환' + (oc.optionsSummary && oc.optionsSummary.errorRows ? ' · 오류 ' + oc.optionsSummary.errorRows + '개' : ''));

      /* ── ③ 위험 키워드 검수 ── */
      stepState(3, 'active', '실행 중');
      setLog('③ 상품명·옵션·특징에서 판매 제한·위험 키워드를 검수하는 중…');
      await sleep(60);
      oc.results.forEach(res => {
        const row = {
          name: res.product.name,
          price: res.best ? Math.round(res.best.listKrw) : Math.round((Number(res.product.costKrw) || 0) * 2),
          weight: res.product.weightG,
          image: res.thumbName,
          options: optionsTextFor(res.product),
          features: res.product.features || ''
        };
        res.audit = (S.preflight && S.preflight.auditRow) ? S.preflight.auditRow(row) : [];
        oc.preflightTotal++;
        if (!res.audit.length) oc.preflightPassed++;
      });
      stepState(3, 'done', '완료 (' + oc.preflightPassed + '/' + oc.preflightTotal + ' 통과)');
      setProgress(33, '③ 완료 — 위험 키워드 검수 ' + oc.preflightPassed + '/' + oc.preflightTotal + ' 통과');

      /* ── ④ AI 현지화 카피 ── */
      stepState(4, 'active', '실행 중');
      let engineSeen = '';
      for (let i = 0; i < oc.results.length; i++) {
        const res = oc.results[i];
        const input = {
          name: res.product.name,
          category: res.product.category,
          features: String(res.product.features || '').split(/[\/|\n]+/).map(s => s.trim()).filter(Boolean).join('\n')
        };
        setProgress(33 + Math.round((i / oc.results.length) * 20), '④ AI 현지화 카피 생성 ' + (i + 1) + '/' + oc.results.length + ' — ' + res.product.name);
        setLog('④ ' + res.product.name + ' — ' + codes.length + '개국 현지화 카피 생성 중… (실패·한도 초과 시 템플릿 자동 대체)');
        let list = null;
        try {
          const out = await S.ai.generate(input, codes);
          list = out.results;
          if (out.engine && !engineSeen) engineSeen = out.engine;
          if (out.engine === 'template' && list && list.length && !engineSeen) engineSeen = 'template';
        } catch (err) { list = null; }
        if (!list || !list.length) { list = S.localize.generateTemplates(input, codes); if (!engineSeen) engineSeen = 'template'; }
        list.forEach(r => { res.localized[r.code] = r; });
        res.bestLoc = res.localized[res.best ? res.best.code : codes[0]] || list[0] || null;
        res.locSource = list[0] ? list[0].source : 'template';
        await sleep(30);
      }
      oc.aiEngine = engineSeen === 'byo' ? 'byo' : (engineSeen === 'proxy' ? 'proxy' : 'template');
      stepState(4, 'done', '완료');
      setProgress(54, '④ 완료 — AI 현지화 카피 ' + (oc.results.length * codes.length) + '편 생성 (' + (oc.aiEngine === 'template' ? '템플릿' : 'AI') + ')');

      /* ── ⑤ 썸네일 이미지 생성 (1:1 · 9:16) ── */
      stepState(5, 'active', '실행 중');
      setLog('⑤ 1:1 썸네일(1080×1080)과 9:16 숏폼 카드(1080×1920)를 생성하는 중…');
      await sleep(60);
      const cvTallEl = $('cvTall');
      for (let i = 0; i < oc.results.length; i++) {
        const res = oc.results[i];
        const cv = document.createElement('canvas');
        cv.width = 1080; cv.height = 1080;
        try { S.bulk.renderBulkThumb(cv, res); res.thumbCanvas = cv; res.thumbReady = true; oc.thumbCount++; } catch (e) { res.thumbCanvas = null; }
        if (cvTallEl && S.creative && S.creative.renderAll) {
          try {
            S.creative.renderAll(creativePayload(res));
            const tc = document.createElement('canvas');
            tc.width = 1080; tc.height = 1920;
            tc.getContext('2d').drawImage(cvTallEl, 0, 0);
            res.tallCanvas = tc; oc.tallCount++;
          } catch (e) { res.tallCanvas = null; }
        } else {
          res.tallName = '';
        }
        setProgress(54 + Math.round((i + 1) / oc.results.length * 12), '⑤ 썸네일 생성 ' + (i + 1) + '/' + oc.results.length + ' — ' + res.product.name);
        await sleep(40);
      }
      stepState(5, 'done', '완료 (' + oc.thumbCount + '장 + 9:16 ' + oc.tallCount + '장)');
      setProgress(66, '⑤ 완료 — 1:1 썸네일 ' + oc.thumbCount + '장 · 9:16 카드 ' + oc.tallCount + '장');

      /* ── ⑥ 10초 모션 영상(.webm) ── */
      stepState(6, 'active', '실행 중');
      const allVideos = !!(document.getElementById('ocAllVideos') && $('ocAllVideos').checked);
      const videoTargets = allVideos ? oc.results.slice() : oc.results.slice(0, 1);
      if (S.creative && typeof S.creative.isMotionSupported === 'function' && S.creative.isMotionSupported()) {
        for (let vi = 0; vi < videoTargets.length; vi++) {
          const res = videoTargets[vi];
          setLog('⑥ ' + res.product.name + ' — ' + durSec + '초 모션 영상(.webm)을 브라우저에서 녹화 중… (' + (vi + 1) + '/' + videoTargets.length + ')');
          const mcv = document.createElement('canvas');
          mcv.width = 720; mcv.height = 720;
          try {
            const out = await S.creative.recordMotionVideo(mcv, creativePayload(res), durSec, (t) => {
              setProgress(66 + Math.round(((vi + t) / videoTargets.length) * 18), '⑥ 10초 모션 영상 녹화 중… ' + Math.round(t * 100) + '% — ' + res.product.name);
            });
            res.videoBlob = out.blob;
            const n = String(oc.results.indexOf(res) + 1).padStart(2, '0');
            res.videoName = 'sm-oc-' + n + '-motion-' + durSec + 's.webm';
            oc.videoCount++;
          } catch (e) {
            res.videoBlob = null; res.videoName = '';
            setLog('⑥ ⚠ 영상 녹화를 건너뛰었습니다 (' + (e && e.message ? e.message : e) + ') — PNG·엑셀은 정상 생성됩니다.');
          }
        }
        stepState(6, oc.videoCount ? 'done' : 'error', oc.videoCount ? ('완료 (' + oc.videoCount + '편)') : '건너뜀');
        setProgress(84, '⑥ 완료 — 10초 모션 영상 ' + oc.videoCount + '편');
      } else {
        stepState(6, 'error', '미지원');
        setLog('⑥ 이 브라우저는 MediaRecorder(.webm)를 지원하지 않아 모션 영상만 건너뜁니다 — 썸네일·엑셀은 정상 생성됩니다.');
        setProgress(84, '⑥ 건너뜀 — MediaRecorder(.webm) 미지원 브라우저');
      }

      /* ── ⑦ 쇼피 대량등록용 .xlsx 자동 생성 & 다운로드 ── */
      stepState(7, 'active', '실행 중');
      setLog('⑦ 쇼피 대량등록용 엑셀(.xlsx)을 생성해 자동 다운로드하는 중… (대량등록 · 검수결과 · 옵션변환 · 읽기안내 시트)');
      setProgress(90, '⑦ 대량등록 엑셀(.xlsx) 생성 중…');
      await sleep(80);
      const xout = await runXlsxDownload(false);
      stepState(7, 'done', '완료');
      setProgress(100, '✅ 완료 — ' + oc.results.length + '개 상품 × ' + codes.length + '개국 · 엑셀 ' + xout.file);
      setLog('✅ 원클릭 전체 실행 완료 — 소싱·마진 → 옵션 → 검수 → AI 카피 → 썸네일 → 영상 → 대량 엑셀(' + xout.file + ')이 모두 만들어졌습니다.');

      oc.done = true;
      oc.elapsedMs = Date.now() - oc.startedAt;
      if (badge) { badge.className = 'pill pill-orange'; badge.textContent = '✅ 완료 · ' + oc.results.length + '상품 × ' + codes.length + '개국'; }
      renderResults();
      toast('🚀 원클릭 전체 실행 완료 — ' + oc.results.length + '상품 × ' + codes.length + '개국 · 썸네일 ' + oc.thumbCount + '장 · 영상 ' + oc.videoCount + '편 · 대량 엑셀(.xlsx) 다운로드', 4600);
      if (badge) badge.textContent = '✅ 완료 · ' + oc.results.length + '상품×' + codes.length + '개국';
      return { xlsx: xout, results: oc.results };
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      setLog('⚠ 원클릭 실행 중 오류: ' + msg);
      if ($('ocBadge')) { $('ocBadge').className = 'pill pill-gray'; $('ocBadge').textContent = '오류'; }
      toast('원클릭 실행 중 오류: ' + msg, 4200);
      oc.results.forEach((res, i) => { if (!res.localized || !Object.keys(res.localized).length) { /* noop */ } });
      return null;
    } finally {
      oc.running = false;
      if (runBtn) { runBtn.disabled = false; runBtn.textContent = '🚀 원클릭 전체 실행'; }
    }
  }

  /* ───────── 결과 개별/전체 다운로드 ───────── */
  async function downloadAllThumbs() {
    if (!oc.results.length) return;
    for (let i = 0; i < oc.results.length; i++) {
      const res = oc.results[i];
      if (res.thumbCanvas) { await downloadCanvas(res.thumbCanvas, res.thumbName); await sleep(120); }
    }
    toast('1:1 썸네일 PNG ' + oc.thumbCount + '장을 내려받았습니다');
  }
  async function downloadAllTalls() {
    if (!oc.results.length) return;
    let n = 0;
    for (let i = 0; i < oc.results.length; i++) {
      const res = oc.results[i];
      if (res.tallCanvas) { await downloadCanvas(res.tallCanvas, res.tallName); n++; await sleep(120); }
    }
    toast('9:16 숏폼 카드 PNG ' + n + '장을 내려받았습니다');
  }
  function downloadAllVideos() {
    const withV = oc.results.filter(r => r.videoBlob);
    if (!withV.length) { toast('생성된 모션 영상이 없습니다', 2600); return; }
    withV.forEach(res => downloadBlob(res.videoBlob, res.videoName));
    toast('10초 모션 영상(.webm) ' + withV.length + '편을 내려받았습니다');
  }
  function downloadOptionsCsv() {
    if (!oc.optionsAll.length) { toast('변환된 옵션이 없습니다', 2400); return; }
    const rows = S.options.toCsvRows(oc.optionsAll);
    C().downloadText('shopeemate-oneclick-options-v' + S.VERSION + '.csv', C().toCsv(rows), 'text/csv');
    toast('옵션 변환 CSV를 내려받았습니다 (' + oc.optionsAll.length + '개)');
  }

  /* ───────── 초기화 · 바인딩 ───────── */
  function initCountries() {
    const wrap = $('ocCountries');
    if (!wrap) return;
    wrap.innerHTML = S.COUNTRIES.map(c =>
      '<label class="chip"><input type="checkbox" value="' + c.code + '"' + (MAIN_CODES.includes(c.code) ? ' checked' : '') + '><span>' + c.flag + ' ' + c.name + '</span></label>'
    ).join('');
    updateCountryState();
  }
  function bind() {
    initCountries();
    if ($('ocSample')) $('ocSample').addEventListener('click', () => {
      if ($('ocInput')) $('ocInput').value = S.BULK_SAMPLES.slice(0, 3).join('\n');
      if ($('ocFileState')) $('ocFileState').textContent = '예시 3상품 불러옴';
      toast('예시 3상품을 원클릭 실행 목록에 불러왔습니다');
    });
    if ($('ocCountries')) $('ocCountries').addEventListener('change', updateCountryState);
    if ($('ocAllCountries')) $('ocAllCountries').addEventListener('click', () => { $$('#ocCountries input').forEach(i => { i.checked = true; }); updateCountryState(); });
    if ($('ocMainCountries')) $('ocMainCountries').addEventListener('click', () => { $$('#ocCountries input').forEach(i => { i.checked = MAIN_CODES.includes(i.value); }); updateCountryState(); });

    if ($('ocFile')) $('ocFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if ($('ocFileState')) $('ocFileState').textContent = '파일 읽는 중… (' + file.name + ')';
      S.xlsx.readFileAsCsv(file).then(text => {
        const firstLine = text.split(/\r?\n/).find(l => l.trim()) || '';
        const head = firstLine.replace(/\s+/g, '').toLowerCase();
        const looksHeader = /상품명|product|name/.test(head);
        const parsed = looksHeader ? S.bulk.parseBulkCsv(text) : S.bulk.parseBulkText(text);
        if (!parsed.products.length) {
          if ($('ocFileState')) $('ocFileState').textContent = '인식된 상품 없음 — ' + ((parsed.errors && parsed.errors[0]) || file.name);
          toast('파일에서 상품을 찾지 못했습니다: ' + ((parsed.errors && parsed.errors[0]) || file.name), 3600);
          return;
        }
        if ($('ocInput')) $('ocInput').value = parsed.products.map(p => S.bulk.productToLine(p)).join('\n');
        if ($('ocFileState')) $('ocFileState').textContent = file.name + ' · ' + parsed.products.length + '개 상품 불러옴' + (parsed.errors && parsed.errors.length ? ' · 건너뜀 ' + parsed.errors.length + '행' : '');
        toast(file.name + ' — ' + parsed.products.length + '개 상품을 원클릭 목록에 불러왔습니다' + (parsed.errors && parsed.errors.length ? ' (건너뜀 ' + parsed.errors.length + '행)' : ''), 3200);
      }).catch(err => {
        if ($('ocFileState')) $('ocFileState').textContent = '파일을 읽지 못했습니다';
        toast('파일을 읽지 못했습니다: ' + (err && err.message ? err.message : err), 3600);
      });
    });

    if ($('ocPhoto')) $('ocPhoto').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!/^image\//.test(file.type || '')) { toast('이미지 파일(JPG·PNG 등)만 올릴 수 있습니다', 3000); return; }
      if (S.creative && S.creative.setImageFromFile) {
        S.creative.setImageFromFile(file).then(() => {
          const st = $('ocPhotoState'); if (st) st.textContent = '사진 적용됨 · ' + file.name + ' — 9:16 카드·10초 영상에 합성됩니다';
          const th = $('ocPhotoThumb');
          if (th) { th.src = URL.createObjectURL(file); th.hidden = false; }
          toast('대표 사진을 적용했습니다 — 9:16 숏폼 카드와 10초 영상에 합성됩니다');
        }).catch(err => toast('사진을 읽지 못했습니다: ' + (err && err.message ? err.message : err), 3200));
      }
    });

    if ($('ocRun')) $('ocRun').addEventListener('click', run);
    if ($('ocDlXlsx')) $('ocDlXlsx').addEventListener('click', async () => {
      if (!oc.results.length) { toast('먼저 원클릭 전체 실행을 해 주세요', 2400); return; }
      await runXlsxDownload(true);
    });
    if ($('ocDlThumbs')) $('ocDlThumbs').addEventListener('click', downloadAllThumbs);
    if ($('ocDlTalls')) $('ocDlTalls').addEventListener('click', downloadAllTalls);
    if ($('ocDlVideo')) $('ocDlVideo').addEventListener('click', downloadAllVideos);
    if ($('ocDlOptCsv')) $('ocDlOptCsv').addEventListener('click', downloadOptionsCsv);

    if ($('ocResultsList')) $('ocResultsList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-oc-dl]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-idx'));
      const res = oc.results[idx];
      if (!res) return;
      const kind = btn.getAttribute('data-oc-dl');
      if (kind === 'thumb' && res.thumbCanvas) await downloadCanvas(res.thumbCanvas, res.thumbName);
      else if (kind === 'tall' && res.tallCanvas) await downloadCanvas(res.tallCanvas, res.tallName);
      else if (kind === 'video' && res.videoBlob) downloadBlob(res.videoBlob, res.videoName);
    });
  }

  let inited = false;
  function init() {
    if (inited) return; inited = true;
    if (!$('panel-oneclick')) return;
    bind();
  }

  S.oneclick = {
    init, run,
    getState: () => ({
      done: oc.done, running: oc.running, productCount: oc.productCount, videoCount: oc.videoCount,
      thumbCount: oc.thumbCount, tallCount: oc.tallCount, preflightPassed: oc.preflightPassed, preflightTotal: oc.preflightTotal,
      xlsxName: oc.xlsxName, codes: oc.codes.slice(), results: oc.results, elapsedMs: oc.elapsedMs
    })
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
