/* 쇼피메이트 AI v1.5.0 — 쇼피 대량등록용 실제 .xlsx 내보내기 (SheetJS)
 * - SheetJS(xlsx.full.min.js)를 버튼을 누를 때 지연 로드 (CDN 2곳 폴백)
 * - 로드 실패 시 호출한 쪽(app.js / bulk.js)이 CSV로 자동 대체하고 안내 토스트를 띄운다
 * - 시트: 마진계산(+요약·읽기안내) / 대량등록(+읽기안내), 컬럼 너비(!cols)·숫자 서식(z)·한글 파일명 지원 */
(function () {
  'use strict';
  const S = window.SM;
  const CDNS = [
    'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  ];
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let loading = null;

  function load() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      let idx = 0;
      function tryNext() {
        if (idx >= CDNS.length) { reject(new Error('엑셀 라이브러리(SheetJS)를 불러오지 못했습니다')); return; }
        const src = CDNS[idx++];
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.setAttribute('data-sm-xlsx', '1');
        s.onload = function () {
          if (window.XLSX) resolve(window.XLSX);
          else { s.remove(); tryNext(); }
        };
        s.onerror = function () { s.remove(); tryNext(); };
        document.head.appendChild(s);
      }
      tryNext();
    }).catch(function (e) { loading = null; throw e; });
    return loading;
  }

  function num(v, z) {
    if (v === null || v === undefined || v === '' || !isFinite(Number(v))) return '';
    return { v: Number(v), t: 'n', z: z || '#,##0' };
  }

  /* 셀 배열 → 시트. 셀은 문자열/숫자 또는 {v,t,z} */
  function toSheet(XLSX, rows, widths) {
    const aoa = rows.map(function (r) {
      return r.map(function (c) {
        if (c && typeof c === 'object' && c.v !== undefined) return c.v;
        return (c === null || c === undefined) ? '' : c;
      });
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    rows.forEach(function (r, ri) {
      r.forEach(function (c, ci) {
        if (c && typeof c === 'object' && c.z) {
          const addr = XLSX.utils.encode_cell({ r: ri, c: ci });
          if (ws[addr]) { ws[addr].z = c.z; ws[addr].t = c.t || 'n'; }
        }
      });
    });
    if (widths) ws['!cols'] = widths.map(function (w) { return { wch: w }; });
    return ws;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  function fxNote() {
    try {
      if (S.fx && S.fx.info) {
        const fi = S.fx.info();
        return fi.text + (fi.fetchedAt ? ' (' + fi.source + ')' : '');
      }
    } catch (e) { /* ignore */ }
    return '기본 환율 기준 ' + S.FX_CONFIG.fallbackAsOf;
  }

  function guideSheet(XLSX, title, lines, widths) {
    const rows = [[title, ''], ['버전', '쇼피메이트 AI v' + S.VERSION], ['생성 시각', new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })]];
    lines.forEach(function (l) { rows.push(l); });
    return toSheet(XLSX, rows, widths || [22, 100]);
  }

  /* ───────── 마진 계산 엑셀 (상품 × 8개국 + 요약) ─────────
   * v1.5.0: opts.filename 으로 저장 파일명 지정 가능(필터 내보내기 등), 요약 시트에 반품·손실률·광고비 열 추가 */
  async function exportMargin(products, settings, opts) {
    const XLSX = await load();
    const list = (products && products.length) ? products : [];
    if (!list.length) throw new Error('내보낼 상품이 없습니다');

    const header = ['상품명', '원가(KRW)', '무게(g)', '국가코드', '국가', '통화', '권장정가(현지)', '할인가(현지)',
      '정가환산(KRW)', '수수료·배송비합계(KRW)', '예상순수익(KRW)', '실마진율(%)', '적용환율(1현지통화=KRW)', '요율기준'];
    const rows = [header];
    const summary = [['상품명', '원가(KRW)', '무게(g)', '목표 마진율(%)', '할인율(%)', '반품·손실률(%)', '주문당 광고비(KRW)', '최고 마진 국가', '최고 실마진율(%)', '예상 순수익(KRW)', '권장 정가(현지)']];

    list.forEach(function (p) {
      const cal = S.calc.calcAll(settings, p);
      cal.rows.forEach(function (r) {
        const c = r.country;
        const dec = c.decimals ? '#,##0.00' : '#,##0';
        const rateZ = r.rate >= 100 ? '#,##0.00' : (r.rate >= 1 ? '#,##0.000' : '#,##0.00000');
        rows.push([
          p.name, num(Math.round(p.costKrw), '#,##0'), num(Math.round(p.weightG), '#,##0'), r.code, c.name, c.currency,
          r.feasible ? num(Number(r.listLocal.toFixed(c.decimals || 0)), dec) : '', r.feasible ? num(Number(r.discLocal.toFixed(c.decimals || 0)), dec) : '',
          r.feasible ? num(Math.round(r.listKrw), '#,##0') : '', r.feasible ? num(Math.round(r.feeShipTotal), '#,##0') : '',
          r.feasible ? num(Math.round(r.profitKrw), '#,##0;[Red]-#,##0') : '',
          r.feasible ? num(Number(r.marginPct.toFixed(1)), '0.0"%"') : '',
          num(r.rate, rateZ),
          r.feasible ? '참고용 요율 · v' + S.VERSION : '계산 불가 — ' + r.reason
        ]);
      });
      const b = cal.best;
      summary.push([
        p.name, num(Math.round(p.costKrw), '#,##0'), num(Math.round(p.weightG), '#,##0'), num(p.targetMarginPct, '0.0"%"'), num(p.discountPct, '0.0"%"'),
        num(Number(p.returnRatePct || 0), '0.0"%"'), num(Math.round(p.adCostKrw || 0), '#,##0'),
        b ? b.country.name : '—', b ? num(Number(b.marginPct.toFixed(1)), '0.0"%"') : '', b ? num(Math.round(b.profitKrw), '#,##0;[Red]-#,##0') : '',
        b ? num(Number(b.listLocal.toFixed(b.country.decimals || 0)), b.country.decimals ? '#,##0.00' : '#,##0') : ''
      ]);
    });

    const wb = XLSX.utils.book_new();
    const wsMain = toSheet(XLSX, rows, [30, 11, 9, 9, 12, 8, 14, 14, 13, 18, 14, 11, 16, 20]);
    const wsSum = toSheet(XLSX, summary, [30, 11, 9, 12, 10, 13, 16, 14, 14, 14, 16]);
    const wsGuide = guideSheet(XLSX, '쇼피메이트 AI v' + S.VERSION + ' — 8개국 마진 계산 엑셀', [
      ['시트 구성', '마진계산 = 상품 × 8개국 결과 / 요약 = 상품별 최고 마진 국가 / 읽기안내 = 이 시트'],
      ['환율', fxNote()],
      ['요율', '판매·거래·서비스 수수료와 SLS 국제배송비는 쇼피 공개 안내를 정리한 참고용 기본값입니다. 실제 정산 시점의 요율과 다를 수 있습니다.'],
      ['수정 방법', '앱의 ⚙ 설정에서 8개국 환율·수수료율·고정비·국제배송비를 직접 수정할 수 있습니다.'],
      ['계산식', '총투입원가 = 원가 + 국내택배비 + 포장/기타비 + 국제배송비 + 고정비 + 주문당 광고비 · 할인 판매가 = 총투입원가 × (1 + 목표 마진율) ÷ [(1 − 수수료율 합계) × (1 − 인출수수료율)]'],
      ['반품·손실률 · 광고비 (v1.5.0)', '예상 순수익 = (1 − 반품·손실률) × 정상 순수익 − 반품·손실률 × (상품 원가 + 국제배송비 + 광고비). 반품·손실률 0% · 광고비 0원이면 기존 계산과 같습니다.'],
      ['주의', '이 파일은 쇼피 참고용 계산 자료이며, 실제 판매가·정산 금액을 보장하지 않습니다.']
    ]);
    XLSX.utils.book_append_sheet(wb, wsMain, '마진계산');
    XLSX.utils.book_append_sheet(wb, wsSum, '요약');
    XLSX.utils.book_append_sheet(wb, wsGuide, '읽기안내');

    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const filename = (opts && opts.filename) ? opts.filename : ('shopeemate-shopee-reference-v' + S.VERSION + '.xlsx');
    downloadBlob(new Blob([out], { type: MIME }), filename);
    return { file: filename, rows: rows.length - 1, products: list.length, sheets: wb.SheetNames.slice() };
  }

  /* ───────── 원클릭 대량 소싱 엑셀 (상품 × 선택 국가) ─────────
   * v1.6.0: opts(선택) — 원클릭 전체 실행에서 ① 추가 컬럼(옵션·검수·9:16 카드·영상 파일명)
   *   ② 추가 시트(검수결과·옵션변환) ③ 파일명 ④ 읽기안내 보충을 얹을 수 있다. opts 가 없으면 기존과 동일. */
  async function exportBulk(results, codes, opts) {
    opts = opts || {};
    const XLSX = await load();
    if (!results || !results.length) throw new Error('먼저 원클릭 AI 대량 소싱을 실행해 주세요');

    const header = ['상품번호', '상품명(한국어)', '카테고리', '원가(KRW)', '무게(g)', '국가코드', '국가', '통화',
      '현지어 상품명(SEO)', '핵심 포인트', '상세 설명', '해시태그',
      '권장 정가(현지)', '할인가(현지)', '권장 정가(KRW)', '예상 순수익(KRW)', '실마진율(%)', '1:1 이미지 파일명', '카피 생성방식'];
    const extraHeaders = Array.isArray(opts.extraHeaders) ? opts.extraHeaders : [];
    const extraCells = Array.isArray(opts.extraCells) ? opts.extraCells : [];
    const headerAll = header.concat(extraHeaders);
    const rows = [headerAll];

    results.forEach(function (res, i) {
      codes.forEach(function (code) {
        const mr = res.calcRows.find(function (r) { return r.code === code; });
        const lr = res.localized[code];
        if (!mr || !lr) return;
        const dec = mr.country.decimals ? '#,##0.00' : '#,##0';
        const row = [
          num(i + 1, '0'), res.product.name, (S.bulk && S.bulk.catKo) ? S.bulk.catKo(res.product.category) : String(res.product.category || ''),
          num(Math.round(res.product.costKrw), '#,##0'), num(Math.round(res.product.weightG), '#,##0'),
          code, mr.country.name, mr.country.currency,
          lr.seoTitle, lr.points.join(' / '), lr.description, lr.hashtags.join(' '),
          mr.feasible ? num(Number(mr.listLocal.toFixed(mr.country.decimals || 0)), dec) : '', mr.feasible ? num(Number(mr.discLocal.toFixed(mr.country.decimals || 0)), dec) : '',
          mr.feasible ? num(Math.round(mr.listKrw), '#,##0') : '',
          mr.feasible ? num(Math.round(mr.profitKrw), '#,##0;[Red]-#,##0') : '',
          mr.feasible ? num(Number(mr.marginPct.toFixed(1)), '0.0"%"') : '',
          res.thumbName,
          lr.source === 'proxy' ? '내장 AI(' + (lr.model || '') + ')' : (lr.source === 'gemini' ? '내 Gemini 키(' + (lr.model || '') + ')' : '템플릿 즉시 생성')
        ];
        if (extraHeaders.length) {
          const ec = Array.isArray(extraCells[i]) ? extraCells[i] : [];
          for (let k = 0; k < extraHeaders.length; k++) row.push(ec[k] === undefined || ec[k] === null ? '' : ec[k]);
        }
        rows.push(row);
      });
    });

    const wb = XLSX.utils.book_new();
    const widths = [9, 26, 10, 11, 9, 9, 12, 8, 44, 48, 64, 30, 14, 14, 14, 14, 11, 22, 22]
      .concat(extraHeaders.map(function (h) { return /설명|옵션|검수/.test(h) ? 32 : 24; }));
    const ws = toSheet(XLSX, rows, widths);
    const guideLines = [
      ['시트 구성', (Array.isArray(opts.extraSheets) && opts.extraSheets.length ? opts.extraSheets.map(function (x) { return x.name; }).join(' · ') + ' · ' : '') + '대량등록 = 상품 × 국가별 현지화 카피·마진·이미지/영상 파일명 / 읽기안내 = 이 시트'],
      ['사용 방법', '쇼피 판매자센터의 대량등록 템플릿(마켓별 컬럼)에 이 시트의 값을 복사·매핑해 업로드하세요. 컬럼 순서는 쇼피 공식 템플릿과 다를 수 있습니다.'],
      ['카피 검수', 'AI·템플릿이 만든 상품명·상세·해시태그는 업로드 전에 실제 상품과 맞는지 꼭 검수해 주세요.'],
      ['환율', fxNote()],
      ['요율', '마진·판매가는 참고용 기본값으로 계산한 예상치이며 실제 정산과 다를 수 있습니다.'],
      ['이미지', '1:1 이미지 파일명은 앱에서 PNG로 저장한 썸네일 파일 이름입니다.']
    ];
    if (Array.isArray(opts.guideLines)) opts.guideLines.forEach(function (l) { guideLines.push(l); });
    const wsGuide = guideSheet(XLSX, '쇼피메이트 AI v' + S.VERSION + ' — 대량등록 준비 엑셀', guideLines);
    XLSX.utils.book_append_sheet(wb, ws, '대량등록');
    if (Array.isArray(opts.extraSheets)) {
      opts.extraSheets.forEach(function (sh) {
        if (!sh || !sh.name || !Array.isArray(sh.rows) || !sh.rows.length) return;
        XLSX.utils.book_append_sheet(wb, toSheet(XLSX, sh.rows, sh.widths), sh.name);
      });
    }
    XLSX.utils.book_append_sheet(wb, wsGuide, '읽기안내');

    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const filename = opts.filename || ('shopeemate-bulk-registration-v' + S.VERSION + '.xlsx');
    downloadBlob(new Blob([out], { type: MIME }), filename);
    return { file: filename, rows: rows.length - 1, products: results.length, sheets: wb.SheetNames.slice() };
  }

  /* 업로드 파일(CSV 또는 .xlsx/.xls) → CSV 문자열 (첫 번째 시트 기준) */
  async function readFileAsCsv(file) {
    const name = String((file && file.name) || '').toLowerCase();
    if (!/\.xlsx?$/.test(name)) {
      return await new Promise(function (resolve, reject) {
        const fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result || '')); };
        fr.onerror = function () { reject(new Error('파일을 읽지 못했습니다')); };
        fr.readAsText(file, 'utf-8');
      });
    }
    const XLSX = await load();
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const first = wb.SheetNames && wb.SheetNames[0];
    if (!first) throw new Error('엑셀 파일에 시트가 없습니다');
    return XLSX.utils.sheet_to_csv(wb.Sheets[first]);
  }

  S.xlsx = { load: load, exportMargin: exportMargin, exportBulk: exportBulk, readFileAsCsv: readFileAsCsv, CDNS: CDNS };
})();
