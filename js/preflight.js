/* 쇼피메이트 AI v1.5.0 — 쇼피 등록 전 자동 검수 시스템 (자동화 도구 탭 ②)
 *  · 상품명 누락 / 길이 초과(120자), 이미지 누락, 가격 0/오류, 무게 누락(0g/공란), 옵션 오류,
 *    쇼피 판매 제한·위험 키워드(리튬배터리·에어로졸·의약품·주류·위조품 의심 등)를 1클릭 자동 검수
 *  · 「오류 있는 상품만 보기」 토글 · 원인별 빨간 배지 · 표 안에서 인라인 수정 → 자동 재검수
 *  · 정상 통과한 상품만 CSV / 엑셀(.xlsx)로 내보내기 · 모든 처리는 브라우저에서만 (서버 전송 없음)
 */
(function () {
  'use strict';
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };
  const TITLE_MAX = 120;

  /* 쇼피 판매 제한·위험 키워드 사전 (참고용 — 실제 판매 가능 여부는 쇼피 정책·마켓별 규정 확인 필요) */
  const RISK_RULES = [
    { cat: '배터리', term: '리튬배터리·배터리', re: /리튬|li[- ]?ion|배터리|보조배터리|power\s?bank|충전지/i },
    { cat: '에어로졸', term: '에어로졸·스프레이', re: /에어로졸|aerosol|스프레이|압축\s*가스|인화성\s*분사/i },
    { cat: '의약품', term: '의약품', re: /의약품|의약외품|처방전?|항생제|진통제|감기약|수면제|알약|medicine|pharmaceutical|prescription/i },
    { cat: '주류', term: '주류', re: /주류|와인|맥주|소주|막걸리|위스키|칵테일|alcohol|liquor|whisky|whiskey|\bbeer\b|\bwine\b/i },
    { cat: '위조품 의심', term: '위조품·레플리카', re: /위조|짝퉁|레플리카|이미테이션|가품|replica|fake|counterfeit|knock[- ]?off/i },
    { cat: '위조품 의심', term: '브랜드 카피 의심', re: /(루이비통|샤넬|구찌|에르메스|나이키|아디다스|롤렉스|버버리|프라다).{0,14}(카피|짝퉁|레플리카|미러|복제)/i },
    { cat: '의료기기', term: '의료기기', re: /의료기기|혈압계|혈당계|체온계|산소포화도|청진기|주사기|medical\s*device/i },
    { cat: '무기·위험물', term: '무기·날카로운 물건', re: /도검|나이프|\bknife\b|호신용|전기충격기|테이저|총기|모의총|폭죽|화약|불꽃놀이|firework|weapon/i },
    { cat: '성인용품', term: '성인용품', re: /성인용품|성인\s*전용|adult\s*toy|19금/i },
    { cat: '농약·화학물질', term: '살충제·농약', re: /살충제|해충|제초제|(?<!무)농약|화학물질|유해물질|인화성|폭발성|pesticide|insecticide/i },
    { cat: '담배', term: '담배·전자담배', re: /담배|전자담배|e-?cig|vape|nicotine|니코틴/i },
    { cat: '식품·건강기능식품', term: '건강기능식품(허가 확인)', re: /건강기능식품|건강보조|영양제|다이어트\s*보조|한약|홍삼|health\s*supplement/i }
  ];

  const TYPES = ['상품명 누락', '상품명 길이 초과', '이미지 누락', '가격 0/오류', '무게 누락', '옵션 오류', '위험 키워드'];

  const state = { rows: [], seq: 0, filename: '' };

  function newRow(data) {
    return {
      id: 'r' + (++state.seq),
      name: String(data.name || '').trim(),
      price: data.price === undefined || data.price === null ? '' : data.price,
      weight: data.weight === undefined || data.weight === null ? '' : data.weight,
      image: String(data.image || '').trim(),
      options: String(data.options || '').trim(),
      features: String(data.features || '').trim(),
      issues: []
    };
  }
  function toNumField(v) { return Number(String(v === null || v === undefined ? '' : v).replace(/[,\s원₩g]/gi, '')); }

  /* ───────── 검수 규칙 ───────── */
  function auditRow(r) {
    const issues = [];
    const name = String(r.name || '').trim();
    if (!name) issues.push({ type: '상품명 누락', detail: '상품명이 비어 있습니다' });
    else if (name.length > TITLE_MAX) issues.push({ type: '상품명 길이 초과', detail: name.length + '자' });
    const price = toNumField(r.price);
    if (r.price === '' || r.price === null || r.price === undefined || !isFinite(price) || price <= 0) {
      issues.push({ type: '가격 0/오류', detail: (r.price === '' || r.price === null || r.price === undefined) ? '판매가 비어 있음' : (isFinite(price) ? C.fmtNum(price) + '원' : '숫자 아님') });
    }
    const weight = toNumField(r.weight);
    if (r.weight === '' || r.weight === null || r.weight === undefined || !isFinite(weight) || weight <= 0) issues.push({ type: '무게 누락', detail: '무게 0g 또는 비어 있음' });
    const image = String(r.image || '').trim();
    if (!image) issues.push({ type: '이미지 누락', detail: '대표 이미지 파일명·URL 없음' });
    if (String(r.options || '').trim() && S.options && S.options.auditOptions) {
      const opt = S.options.auditOptions(r.options);
      if (!opt.ok) opt.issues.forEach(d => issues.push({ type: '옵션 오류', detail: d }));
    }
    const scanText = [name, r.options || '', r.features || ''].join(' \n ');
    RISK_RULES.forEach(rule => {
      const m = scanText.match(rule.re);
      if (m) issues.push({ type: '위험 키워드', detail: rule.cat + ' · ' + rule.term, matched: String(m[0]).trim().slice(0, 20) });
    });
    return issues;
  }

  function runAudit() {
    state.rows.forEach(r => { r.issues = auditRow(r); });
    renderAudit();
    return summarize();
  }

  function summarize() {
    const total = state.rows.length;
    const passed = state.rows.filter(r => !r.issues.length).length;
    const byType = {}; TYPES.forEach(t => { byType[t] = 0; });
    state.rows.forEach(r => r.issues.forEach(is => { byType[is.type] = (byType[is.type] || 0) + 1; }));
    return { total, passed, errorRows: total - passed, issueCount: state.rows.reduce((n, r) => n + r.issues.length, 0), byType };
  }

  /* ───────── 렌더 ───────── */
  function issueBadge(is) {
    const label = is.type + (is.detail ? ' · ' + is.detail : '');
    const title = is.type + (is.detail ? ' — ' + is.detail : '') + (is.matched ? ' (“' + is.matched + '”)' : '');
    return '<span class="audit-badge is-err" title="' + esc(title) + '">' + esc(label) + '</span>';
  }

  function renderAudit() {
    const tbody = $('auditTbody');
    if (!tbody) return;
    const onlyErr = !!($('auditOnlyErrors') && $('auditOnlyErrors').checked);
    const visible = state.rows.filter(r => !onlyErr || r.issues.length);
    if (!state.rows.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted">아직 불러온 상품이 없습니다 — 「⚡ 대량 소싱 상품 가져오기」 · 「⬆ CSV·엑셀 업로드」 · 「🧪 샘플 데이터」 중 하나를 눌러 주세요.</td></tr>';
    } else if (!visible.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted">오류가 있는 상품이 없습니다 — 전체 ' + state.rows.length + '개 상품이 모두 통과했습니다 ✓</td></tr>';
    } else {
      tbody.innerHTML = visible.map(r => {
        const ok = r.issues.length === 0;
        return '<tr data-audit-id="' + r.id + '" class="' + (ok ? 'is-pass' : 'is-fail') + '">' +
          '<td class="num">' + (state.rows.indexOf(r) + 1) + '</td>' +
          '<td>' + (ok ? '<span class="audit-status is-ok">✓ 통과</span>' : '<span class="audit-status is-err">오류 ' + r.issues.length + '건</span>') + '</td>' +
          '<td><input class="a-in a-name" data-af="name" data-row="' + r.id + '" type="text" value="' + esc(r.name) + '" aria-label="상품명 수정"></td>' +
          '<td class="num"><input class="a-in a-price" data-af="price" data-row="' + r.id + '" type="number" min="0" step="100" value="' + esc(r.price) + '" aria-label="판매가 수정"></td>' +
          '<td class="num"><input class="a-in a-weight" data-af="weight" data-row="' + r.id + '" type="number" min="0" step="10" value="' + esc(r.weight) + '" aria-label="무게 수정"></td>' +
          '<td><input class="a-in a-image" data-af="image" data-row="' + r.id + '" type="text" value="' + esc(r.image) + '" placeholder="예: thumb-01.png" aria-label="이미지 수정"></td>' +
          '<td><textarea class="a-in a-opt" data-af="options" data-row="' + r.id + '" rows="2" placeholder="블랙 / M / 12900 / 50" aria-label="옵션 수정">' + esc(r.options) + '</textarea></td>' +
          '<td><input class="a-in a-feat" data-af="features" data-row="' + r.id + '" type="text" value="' + esc(r.features) + '" aria-label="특징·설명 수정"></td>' +
          '<td class="audit-issues">' + (ok ? '<span class="audit-badge is-ok">✓ 문제 없음</span>' : r.issues.map(issueBadge).join('')) + '</td>' +
          '</tr>';
      }).join('');
    }
    const sum = summarize();
    const sumEl = $('auditSummary');
    if (sumEl) {
      sumEl.textContent = sum.total
        ? '전체 ' + sum.total + '개 · 통과 ' + sum.passed + '개 · 오류 ' + sum.errorRows + '개 · 오류 항목 ' + sum.issueCount + '건' + (onlyErr ? ' · 오류 상품만 표시 중(' + sum.errorRows + '개)' : '')
        : '검수 전입니다 — 상품 목록을 불러오고 「1클릭 자동 검수 실행」을 눌러 주세요.';
    }
    const counts = $('auditCounts');
    if (counts) {
      if (!sum.total) { counts.hidden = true; counts.innerHTML = ''; }
      else {
        counts.hidden = false;
        counts.innerHTML =
          '<span class="sum-chip sum-total">전체 <b>' + sum.total + '</b></span>' +
          '<span class="sum-chip sum-ok">통과 <b>' + sum.passed + '</b></span>' +
          '<span class="sum-chip sum-err">오류 상품 <b>' + sum.errorRows + '</b></span>' +
          TYPES.map(t => '<span class="sum-chip ' + (sum.byType[t] ? 'sum-type-bad' : 'sum-type-zero') + '">' + t + ' <b>' + sum.byType[t] + '</b></span>').join('');
      }
    }
    const badge = $('auditBadge');
    if (badge) {
      badge.className = 'pill ' + (!sum.total ? 'pill-blue' : (sum.errorRows ? 'pill-orange' : 'pill-green'));
      badge.textContent = !sum.total ? '대기' : (sum.errorRows ? '⚠ 오류 ' + sum.errorRows + '개' : '✓ 전체 통과');
    }
    const csvBtn = $('btnAuditExportCsv'), xlsxBtn = $('btnAuditExportXlsx');
    if (csvBtn) csvBtn.disabled = !sum.passed;
    if (xlsxBtn) xlsxBtn.disabled = !sum.passed;
  }

  function setRows(list, sourceLabel) {
    state.rows = (list || []).map(newRow);
    state.rows.forEach(r => { r.issues = auditRow(r); });
    renderAudit();
    if (sourceLabel) toast(sourceLabel + ' ' + state.rows.length + '개 상품을 불러와 자동 검수했습니다 — 통과 ' + summarize().passed + '개 · 오류 ' + summarize().errorRows + '개', 3600);
  }

  /* ───────── 데이터 불러오기 ───────── */
  const SAMPLE = (function () {
    let longName = '초경량 대용량 리튬배터리 내장 휴대용 미니 무선 손선풍기 3단 풍속 USB-C 충전식 접이식 탁상 겸용 캠핑 낚시 야외 활동용 강력한 바람 초강력 모터 저소음 휴대용 선풍기';
    while (longName.length <= 125) longName += ' 가정용 사무실 학교 여행 차량용 선물';
    return [
      { name: '제주 조각 감귤 1kg', price: 15900, weight: 1100, image: 'sm-bulk-01-thumb.png', options: '블랙 / M / 12900 / 50\n화이트 / L / 13900 / 20', features: '당도 높은 제주 감귤 / 산지직송 / 무농약 재배' },
      { name: '수분 마스크팩 10매', price: 8900, weight: 260, image: 'sm-bulk-02-thumb.png', options: '', features: '저자극 테스트 완료 / 보습 성분 가득 / 비건 포뮬러' },
      { name: longName, price: 12900, weight: 310, image: 'sm-bulk-03-thumb.png', options: '화이트 / 12900 / 0', features: '3단 풍속 / USB-C 충전 / 리튬배터리 내장' },
      { name: '', price: 0, weight: 500, image: '', options: '', features: '상품명·가격·이미지 누락 예시' },
      { name: '접이식 캠핑 랜턴', price: 0, weight: 0, image: '', options: '블랙 / / 12900 / 0', features: '접이식으로 휴대 간편 / 방수 IPX4' },
      { name: '프리미엄 명품 레플리카 가방 여성 숄더백', price: 29900, weight: 650, image: 'sm-bulk-06-thumb.png', options: '', features: '레플리카 / 명품 카피' },
      { name: '제주 흑돼지 선물 세트 2kg', price: 39900, weight: 2400, image: 'sm-bulk-07-thumb.png', options: '소 / 500g / 29900 / 12\n중 / 1kg / 34900 / 8', features: '제주산 흑돼지 / 냉동 포장 / 선물용' }
    ];
  })();

  function loadSample() {
    setRows(SAMPLE, '샘플 데이터(오류 포함)');
    return state.rows.length;
  }

  function loadFromBulk() {
    const bulkState = S.bulk.getState();
    const settings = S.app.getState().settings;
    let list = [];
    if (bulkState.results && bulkState.results.length) {
      list = bulkState.results.map(res => {
        const p = res.product; const b = res.best;
        return {
          name: p.name, price: b && b.feasible ? Math.round(b.listKrw) : 0, weight: p.weightG,
          image: res.thumbReady ? res.thumbName : '', options: '',
          features: String(p.features || '').replace(/\n/g, ' / ')
        };
      });
    } else {
      const parsed = S.bulk.parseBulkText($('bulkInput') ? $('bulkInput').value : '');
      list = parsed.products.map(p => {
        const cal = C.calcAll(settings, p); const b = cal.best;
        return {
          name: p.name, price: b ? Math.round(b.listKrw) : 0, weight: p.weightG,
          image: '', options: '', features: String(p.features || '').replace(/\n/g, ' / ')
        };
      });
      if (!list.length) {
        toast(parsed.errors[0] || '대량 소싱 상품 목록이 비어 있습니다 — 탭 4 「원클릭 대량 소싱」에 상품 목록을 입력하거나 불러와 주세요', 3600);
        return 0;
      }
    }
    setRows(list, bulkState.results && bulkState.results.length ? '대량 소싱 결과' : '대량 소싱 상품 목록');
    return list.length;
  }

  async function loadFromFile(file) {
    try {
      const text = await S.xlsx.readFileAsCsv(file);
      const parsed = C.parseCsv(text);
      if (!parsed.length) { toast('빈 파일입니다', 3200); return 0; }
      const header = parsed[0].map(h => String(h || '').replace(/\s+/g, '').toLowerCase());
      const find = (tests) => header.findIndex(h => tests.some(t => h.includes(t)));
      const idx = {
        name: find(['상품명', 'name', '제목', 'title']),
        price: find(['판매가', '가격', 'price', '정가']),
        weight: find(['무게', 'weight']),
        image: find(['이미지', 'image', '썸네일', 'photo']),
        options: find(['옵션', 'option']),
        features: find(['특징', '설명', 'feature', 'description'])
      };
      if (idx.name < 0) { toast('헤더에서 「상품명」 열을 찾지 못했습니다 (예: 상품명, 판매가, 무게, 이미지, 옵션, 특징)', 3600); return 0; }
      const list = [];
      for (let i = 1; i < parsed.length; i++) {
        const r = parsed[i];
        const get = (k) => idx[k] >= 0 ? String(r[idx[k]] || '').trim() : '';
        const name = get('name'), priceRaw = get('price'), weightRaw = get('weight'), image = get('image'), options = get('options'), features = get('features');
        if (!name && !priceRaw && !weightRaw) continue;
        list.push({ name, price: priceRaw === '' ? '' : (isFinite(toNumField(priceRaw)) ? toNumField(priceRaw) : priceRaw), weight: weightRaw === '' ? '' : (isFinite(toNumField(weightRaw)) ? toNumField(weightRaw) : weightRaw), image, options, features });
      }
      if (!list.length) { toast('파일에서 상품 행을 찾지 못했습니다', 3200); return 0; }
      state.filename = file.name;
      setRows(list, file.name + ' —');
      return list.length;
    } catch (err) {
      toast('파일을 읽지 못했습니다: ' + (err && err.message ? err.message : err), 3800);
      return 0;
    }
  }

  /* ───────── 내보내기 ───────── */
  function passedRows() { return state.rows.filter(r => !r.issues.length); }
  function exportRows(list) {
    const rows = [['No', '상품명', '판매가(KRW)', '무게(g)', '이미지', '옵션', '특징·설명', '검수 결과']];
    list.forEach((r, i) => rows.push([i + 1, r.name, toNumField(r.price) || 0, toNumField(r.weight) || 0, r.image, r.options.replace(/\n/g, ' / '), r.features, '통과']));
    return rows;
  }
  function exportCsv() {
    const list = passedRows();
    if (!list.length) { toast('통과한 상품이 없습니다 — 오류를 인라인으로 수정한 뒤 다시 검수하세요', 3400); return; }
    const name = 'shopeemate-preflight-passed-v' + S.VERSION + '.csv';
    C.downloadText(name, C.toCsv(exportRows(list)), 'text/csv');
    toast(name + ' — 검수 통과 상품 ' + list.length + '개 CSV를 내보냈습니다');
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }
  async function exportXlsx() {
    const list = passedRows();
    if (!list.length) { toast('통과한 상품이 없습니다 — 오류를 인라인으로 수정한 뒤 다시 검수하세요', 3400); return; }
    const btn = $('btnAuditExportXlsx');
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '엑셀 생성 중…'; }
    const name = 'shopeemate-preflight-passed-v' + S.VERSION + '.xlsx';
    try {
      const XLSX = await S.xlsx.load();
      const rows = exportRows(list);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = [6, 34, 12, 10, 24, 30, 44, 10].map(w => ({ wch: w }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, '검수통과');
      const guide = [
        ['쇼피메이트 AI v' + S.VERSION + ' — 등록 전 자동 검수 통과 상품'], ['생성 시각', new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })],
        ['검수 항목', '상품명 누락/길이 초과(120자) · 이미지 누락 · 가격 0/오류 · 무게 누락 · 옵션 오류 · 위험 키워드(참고용)'],
        ['주의', '위험 키워드 검사는 참고용 사전입니다. 실제 판매 가능 여부는 쇼피 정책·마켓별 규정을 꼭 확인하세요.']
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guide), '읽기안내');
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
      toast(name + ' — 검수 통과 상품 ' + list.length + '개 엑셀을 내보냈습니다', 3400);
    } catch (err) {
      C.downloadText('shopeemate-preflight-passed-v' + S.VERSION + '.csv', C.toCsv(exportRows(list)), 'text/csv');
      toast('엑셀 생성에 실패해 CSV로 대신 저장했습니다 — ' + (err && err.message ? err.message : err), 4200);
    } finally {
      if (btn) { btn.textContent = old; btn.disabled = !passedRows().length; }
    }
  }

  /* ───────── 이벤트 ───────── */
  function bind() {
    if ($('btnAuditRun')) $('btnAuditRun').addEventListener('click', () => {
      if (!state.rows.length) { toast('먼저 상품 목록을 불러오세요 — 「⚡ 대량 소싱 상품 가져오기」 · 「⬆ CSV·엑셀 업로드」 · 「🧪 샘플 데이터」'); return; }
      const sum = runAudit();
      toast('자동 검수 완료 — 전체 ' + sum.total + '개 · 통과 ' + sum.passed + '개 · 오류 ' + sum.errorRows + '개', 3400);
    });
    if ($('btnAuditSample')) $('btnAuditSample').addEventListener('click', loadSample);
    if ($('btnAuditFromBulk')) $('btnAuditFromBulk').addEventListener('click', loadFromBulk);
    if ($('btnAuditClear')) $('btnAuditClear').addEventListener('click', () => {
      state.rows = []; state.filename = '';
      if ($('auditOnlyErrors')) $('auditOnlyErrors').checked = false;
      renderAudit();
      toast('검수 목록을 비웠습니다');
    });
    const file = $('auditFile');
    if (file) file.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) loadFromFile(f);
      e.target.value = '';
    });
    if ($('auditOnlyErrors')) $('auditOnlyErrors').addEventListener('change', renderAudit);
    if ($('btnAuditExportCsv')) $('btnAuditExportCsv').addEventListener('click', exportCsv);
    if ($('btnAuditExportXlsx')) $('btnAuditExportXlsx').addEventListener('click', exportXlsx);
    const tbody = $('auditTbody');
    if (tbody) {
      tbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-af]');
        if (!el) return;
        const id = el.getAttribute('data-row');
        const row = state.rows.find(r => r.id === id);
        if (!row) return;
        const field = el.getAttribute('data-af');
        row[field] = el.value;
        const before = row.issues.length;
        row.issues = auditRow(row);
        renderAudit();
        toast('재검수: ' + (row.name || '(상품명 없음)') + ' — ' + (row.issues.length ? '오류 ' + row.issues.length + '건' : '✓ 통과' + (before ? ' (오류 ' + before + '건 해결)' : '')), 2400);
      });
      tbody.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.matches('input.a-in')) { e.preventDefault(); e.target.blur(); }
      });
    }
  }

  let inited = false;
  function init() {
    if (inited) return; inited = true;
    if (!$('panel-tools')) return;
    bind();
    renderAudit();
    if ($('btnAuditExportCsv')) $('btnAuditExportCsv').disabled = true;
    if ($('btnAuditExportXlsx')) $('btnAuditExportXlsx').disabled = true;
  }

  S.preflight = {
    init, runAudit, auditRow, loadSample, loadFromBulk, loadFromFile, renderAudit,
    exportCsv, exportXlsx, passedRows, exportRows, RISK_RULES, TYPES, SAMPLE,
    getState: () => state
  };
})();
