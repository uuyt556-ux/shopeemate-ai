/* 쇼피메이트 AI v1.5.0 — 8개국 마진·판매가 계산기 + CSV + 정밀화(반품·손실률 · 광고비 · 목표 순이익률 역산) */
(function () {
  const S = window.SM;
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };

  function roundUpToStep(v, step) {
    if (!(step > 0)) return v;
    return Math.ceil(v / step - 1e-9) * step;
  }
  function roundToStep(v, step) {
    if (!(step > 0)) return v;
    return Math.round(v / step) * step;
  }

  /* 무게별 SLS 판매자 부담 해외배송비 (현지통화). 설정에 직접입력값이 있으면 그 값을 사용. */
  function shipLocalFor(code, weightG, settings) {
    const st = settings && settings.countries ? settings.countries[code] : null;
    if (st && num(st.shipOverride) > 0) return num(st.shipOverride);
    const c = S.COUNTRIES.find(x => x.code === code);
    const dec = c ? c.decimals : 2;
    const w = Math.max(10, Math.ceil(Math.max(num(weightG, 1), 1) / 10) * 10);
    const anchors = S.SHIP_WEIGHTS, vals = S.SHIP_TABLE[code];
    let v;
    if (w <= anchors[0]) v = vals[0];
    else if (w > anchors[anchors.length - 1]) {
      const n = anchors.length;
      const slope = (vals[n - 1] - vals[n - 2]) / (anchors[n - 1] - anchors[n - 2]);
      v = vals[n - 1] + slope * (w - anchors[n - 1]);
    } else {
      v = vals[vals.length - 1];
      for (let i = 0; i < anchors.length - 1; i++) {
        if (w <= anchors[i + 1]) {
          const t = (w - anchors[i]) / (anchors[i + 1] - anchors[i]);
          v = vals[i] + t * (vals[i + 1] - vals[i]);
          break;
        }
      }
    }
    return Number(v.toFixed(dec));
  }

  /* 상품 1개 × 국가 1개 계산
   * v1.5.0 정밀화: 예상 반품·손실률(p.returnRatePct) · 주문당 광고비(p.adCostKrw) 반영.
   *  - 반품·손실률 r: 매출이 잡히지 않고 상품 원가(원가+국내택배+포장) · 국제배송비 · 광고비가 회수되지 않는 비율
   *    예상 순수익 = (1−r) × 정상 순수익 − r × (상품 원가 + 국제배송비 + 광고비)
   *  - r = 0, 광고비 = 0 이면 v1.4.2 계산과 완전히 동일합니다. */
  function calcCountry(c, settings, p) {
    const st = settings.countries[c.code] || {};
    const rate = num(st.rate, c.rate) || c.rate;
    const feeRate = (num(st.commission, c.commission) + num(st.transaction, c.transaction) + num(st.service, c.service)) / 100;
    const withdraw = Math.max(0, num(settings.withdraw, S.DEFAULT_WITHDRAW)) / 100;
    const cost = Math.max(0, num(p.costKrw));
    const domestic = Math.max(0, num(p.domesticKrw));
    const packing = Math.max(0, num(p.packingKrw));
    const adCost = Math.max(0, num(p.adCostKrw));
    const weightG = Math.max(1, num(p.weightG, 1));
    const m = Math.max(0, num(p.targetMarginPct)) / 100;
    const d = Math.min(Math.max(num(p.discountPct), 0), 95) / 100;
    const returnRate = Math.min(Math.max(num(p.returnRatePct), 0), 80) / 100;

    const shipLocal = shipLocalFor(c.code, weightG, settings);
    const shipKrw = shipLocal * rate;
    const fixedLocal = Math.max(0, num(st.fixedLocal, c.fixedLocal));
    const fixedKrw = fixedLocal * rate;
    const goodsCost = cost + domestic + packing;
    const base = goodsCost + shipKrw + fixedKrw + adCost; // 총투입원가 (v1.5.0: 주문당 광고비 포함)
    const netFactor = (1 - feeRate) * (1 - withdraw);             // 매출 1원당 실제 입금 비율

    const res = {
      code: c.code, country: c, rate, feeRate, withdraw, shipLocal, shipKrw, fixedLocal, fixedKrw,
      adKrw: adCost, returnRate, returnLossKrw: 0, profitNormalKrw: 0,
      base, feasible: true, reason: '',
      listLocal: 0, discLocal: 0, listKrw: 0, discKrw: 0,
      platformFee: 0, withdrawFee: 0, feeTotal: 0, feeShipTotal: 0,
      goodsCostKrw: goodsCost,
      profitKrw: 0, marginPct: 0, targetProfitKrw: base * m
    };

    if (!(netFactor > 0.05)) {
      res.feasible = false; res.reason = '수수료율이 너무 높습니다'; return res;
    }
    if (!isFinite(base) || base <= 0) {
      res.feasible = false; res.reason = '원가·무게를 입력하세요'; return res;
    }
    // 목표 이익 = 총투입원가 × 목표 마진율  →  할인 판매가(S) = 총투입원가 × (1 + m) / netFactor
    const sTargetKrw = base * (1 + m) / netFactor;
    const listTargetLocal = sTargetKrw / rate / (1 - d);
    if (!isFinite(listTargetLocal) || listTargetLocal <= 0) {
      res.feasible = false; res.reason = '계산 불가'; return res;
    }
    const listLocal = roundUpToStep(listTargetLocal, c.step);
    const discLocal = d > 0 ? roundUpToStep(listLocal * (1 - d), c.step) : listLocal;

    const discKrw = discLocal * rate;
    const platformFee = discKrw * feeRate;
    const withdrawFee = (discKrw - platformFee) * withdraw;
    const feeTotal = platformFee + withdrawFee;
    const feeShipTotal = feeTotal + shipKrw + fixedKrw;
    const profitNormal = discKrw - feeShipTotal - goodsCost - adCost;
    const returnLossKrw = returnRate * (goodsCost + shipKrw + adCost);
    const profitKrw = (1 - returnRate) * profitNormal - returnLossKrw;
    const marginPct = discKrw > 0 ? (profitKrw / discKrw) * 100 : 0;

    Object.assign(res, {
      listLocal, discLocal, listKrw: listLocal * rate, discKrw,
      platformFee, withdrawFee, feeTotal, feeShipTotal,
      profitNormalKrw: profitNormal, returnLossKrw, profitKrw, marginPct
    });
    return res;
  }

  function calcAll(settings, product) {
    const rows = S.COUNTRIES.map(c => calcCountry(c, settings, product));
    let best = null;
    rows.forEach(r => {
      if (r.feasible && (!best || r.marginPct > best.marginPct + 1e-9 ||
        (Math.abs(r.marginPct - best.marginPct) < 1e-9 && r.profitKrw > best.profitKrw))) best = r;
    });
    return { rows, best };
  }

  /* v1.5.0 — 목표 순이익률(%) → 적정 쇼피 판매가 자동 역산 (상품 1개 × 국가 1개)
   * 순이익률(m) = 예상 순수익 ÷ 할인 판매가(S)
   *   예상 순수익 = (1−r)·(S·netFactor − 해외배송비 − 고정비 − 광고비 − 상품원가) − r·(상품원가 + 해외배송비 + 광고비)
   *   ⇒ S = [(1−r)·(상품원가 + 해외배송비 + 고정비 + 광고비) + r·(상품원가 + 해외배송비 + 광고비)] ÷ [(1−r)·netFactor − m]
   * 정가 = S ÷ (1 − 할인율) 을 쇼피 가격 단위(step)로 올림한 뒤, 할인가에서 실제 달성 순이익률을 다시 계산해 돌려줍니다. */
  function calcReverseCountry(c, settings, p, netTargetPct) {
    const st = settings.countries[c.code] || {};
    const rate = num(st.rate, c.rate) || c.rate;
    const feeRate = (num(st.commission, c.commission) + num(st.transaction, c.transaction) + num(st.service, c.service)) / 100;
    const withdraw = Math.max(0, num(settings.withdraw, S.DEFAULT_WITHDRAW)) / 100;
    const cost = Math.max(0, num(p.costKrw));
    const domestic = Math.max(0, num(p.domesticKrw));
    const packing = Math.max(0, num(p.packingKrw));
    const adCost = Math.max(0, num(p.adCostKrw));
    const weightG = Math.max(1, num(p.weightG, 1));
    const d = Math.min(Math.max(num(p.discountPct), 0), 95) / 100;
    const returnRate = Math.min(Math.max(num(p.returnRatePct), 0), 80) / 100;
    const m = Math.min(Math.max(num(netTargetPct), 0), 95) / 100;

    const shipLocal = shipLocalFor(c.code, weightG, settings);
    const shipKrw = shipLocal * rate;
    const fixedLocal = Math.max(0, num(st.fixedLocal, c.fixedLocal));
    const fixedKrw = fixedLocal * rate;
    const goodsCost = cost + domestic + packing;
    const base = goodsCost + shipKrw + fixedKrw + adCost;
    const netFactor = (1 - feeRate) * (1 - withdraw);

    const res = {
      code: c.code, country: c, rate, feeRate, withdraw, shipLocal, shipKrw, fixedLocal, fixedKrw,
      adKrw: adCost, returnRate, targetMarginPct: m * 100, maxMarginPct: 0,
      feasible: true, reason: '', listLocal: 0, discLocal: 0, listKrw: 0, discKrw: 0,
      profitKrw: 0, marginPct: 0, gapPct: 0, returnLossKrw: 0
    };
    if (!(netFactor > 0.05)) { res.feasible = false; res.reason = '수수료율이 너무 높습니다'; return res; }
    if (!isFinite(base) || base <= 0) { res.feasible = false; res.reason = '원가·무게를 입력하세요'; return res; }
    const maxMargin = (1 - returnRate) * netFactor;
    res.maxMarginPct = maxMargin * 100;
    const denom = maxMargin - m;
    if (!(denom > 1e-9)) {
      res.feasible = false;
      res.reason = '목표 순이익률이 최대 달성 가능치(' + (maxMargin * 100).toFixed(1) + '%)를 넘습니다';
      return res;
    }
    const discTargetKrw = ((1 - returnRate) * base + returnRate * (goodsCost + shipKrw + adCost)) / denom;
    const listTargetLocal = discTargetKrw / rate / (1 - d);
    if (!isFinite(listTargetLocal) || listTargetLocal <= 0) { res.feasible = false; res.reason = '계산 불가'; return res; }
    const listLocal = roundUpToStep(listTargetLocal, c.step);
    const discLocal = d > 0 ? roundUpToStep(listLocal * (1 - d), c.step) : listLocal;
    const discKrw = discLocal * rate;
    const platformFee = discKrw * feeRate;
    const withdrawFee = (discKrw - platformFee) * withdraw;
    const profitNormal = discKrw - platformFee - withdrawFee - shipKrw - fixedKrw - goodsCost - adCost;
    const returnLossKrw = returnRate * (goodsCost + shipKrw + adCost);
    const profitKrw = (1 - returnRate) * profitNormal - returnLossKrw;
    const marginPct = discKrw > 0 ? (profitKrw / discKrw) * 100 : 0;
    Object.assign(res, {
      listLocal, discLocal, listKrw: listLocal * rate, discKrw,
      profitKrw, marginPct, returnLossKrw, gapPct: marginPct - m * 100
    });
    return res;
  }

  function calcAllReverse(settings, p, netTargetPct) {
    const rows = S.COUNTRIES.map(c => calcReverseCountry(c, settings, p, netTargetPct));
    let best = null;
    rows.forEach(r => {
      if (r.feasible && (!best || r.marginPct > best.marginPct + 1e-9 ||
        (Math.abs(r.marginPct - best.marginPct) < 1e-9 && r.profitKrw > best.profitKrw))) best = r;
    });
    return { rows, best };
  }

  /* ───── 표시 포맷 ───── */
  function fmtNum(n, dec) {
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  }
  function fmtKRW(n) {
    const r = Math.round(n);
    return (r < 0 ? '-' : '') + '₩' + Math.abs(r).toLocaleString('en-US');
  }
  function fmtLocal(value, c) {
    const s = Number(value).toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
    return c.code === 'VN' ? s + ' ₫' : c.symbol + ' ' + s;
  }
  function fmtPct(n, dec) { return (isFinite(n) ? n : 0).toFixed(dec === undefined ? 1 : dec) + '%'; }

  /* ───── CSV 유틸 ───── */
  const BOM = '\uFEFF';
  function csvEscape(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) { return BOM + rows.map(r => r.map(csvEscape).join(',')).join('\r\n') + '\r\n'; }

  function downloadText(filename, text, mime) {
    const blob = new Blob([text], { type: (mime || 'text/csv') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function parseCsv(text) {
    let s = String(text || '').replace(/^\uFEFF/, '');
    const rows = []; let row = []; let cur = ''; let inQ = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) {
        if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); cur = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
      else if (ch === '\r') { /* skip */ }
      else cur += ch;
    }
    row.push(cur);
    if (row.some(x => x.trim() !== '')) rows.push(row);
    return rows;
  }

  function parseNumber(v) {
    if (typeof v === 'number') return v;
    const n = Number(String(v || '').replace(/[,\s₩원%]/g, ''));
    return isFinite(n) ? n : NaN;
  }

  /* 업로드 CSV → 상품 배열 */
  function productsFromCsv(text) {
    const rows = parseCsv(text);
    const errors = [];
    if (!rows.length) return { products: [], errors: ['빈 파일입니다.'] };
    const header = rows[0].map(h => String(h || '').replace(/\s+/g, '').toLowerCase());
    const find = (tests) => header.findIndex(h => tests.some(t => h.includes(t)));
    const idx = {
      name: find(['상품명', 'name']),
      cost: find(['원가', 'cost']),
      weight: find(['무게', 'weight']),
      domestic: find(['국내', 'domestic']),
      packing: find(['포장', 'packing']),
      margin: find(['마진', 'margin']),
      discount: find(['할인', 'discount'])
    };
    if (idx.name < 0 || idx.cost < 0) {
      return { products: [], errors: ['헤더에서 「상품명」「원가」 열을 찾지 못했습니다. 샘플 CSV 형식을 확인해 주세요.'] };
    }
    const products = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const name = idx.name >= 0 ? String(r[idx.name] || '').trim() : '';
      const cost = idx.cost >= 0 ? parseNumber(r[idx.cost]) : NaN;
      const weight = idx.weight >= 0 ? parseNumber(r[idx.weight]) : NaN;
      if (!name && !isFinite(cost)) continue;
      if (!name) { errors.push((i + 1) + '행: 상품명 없음 — 건너뜀'); continue; }
      if (!isFinite(cost) || cost < 0) { errors.push((i + 1) + '행(' + name + '): 원가 숫자 오류 — 건너뜀'); continue; }
      const w = isFinite(weight) && weight > 0 ? weight : 500;
      const domestic = idx.domestic >= 0 ? parseNumber(r[idx.domestic]) : 3000;
      const packing = idx.packing >= 0 ? parseNumber(r[idx.packing]) : 0;
      const margin = idx.margin >= 0 ? parseNumber(r[idx.margin]) : 20;
      const discount = idx.discount >= 0 ? parseNumber(r[idx.discount]) : 0;
      products.push({
        name, costKrw: cost, weightG: w,
        domesticKrw: isFinite(domestic) ? domestic : 0,
        packingKrw: isFinite(packing) ? packing : 0,
        targetMarginPct: isFinite(margin) ? margin : 20,
        discountPct: isFinite(discount) ? discount : 0
      });
    }
    if (!products.length && !errors.length) errors.push('유효한 상품 행이 없습니다.');
    return { products, errors };
  }

  function sampleCsv() {
    const header = ['상품명', '원가(KRW)', '무게(g)', '국내택배비(KRW)', '포장/기타비(KRW)', '목표마진율(%)', '할인율(%)'];
    const rows = [header].concat(S.SAMPLE_PRODUCTS.map(p => [p.name, p.costKrw, p.weightG, p.domesticKrw, p.packingKrw, p.targetMarginPct, p.discountPct]));
    return toCsv(rows);
  }

  /* 쇼피 참고용 CSV (상품 × 8개국) */
  function exportRows(products, settings) {
    const rows = [[
      '상품명', '원가(KRW)', '무게(g)', '국가코드', '국가', '통화',
      '권장정가(현지)', '할인가(현지)', '정가환산(KRW)', '수수료_배송비합계(KRW)', '예상순수익(KRW)', '실마진율(%)', '요율기준'
    ]];
    products.forEach(p => {
      const { rows: cr } = calcAll(settings, p);
      cr.forEach(r => {
        rows.push([
          p.name, Math.round(p.costKrw), Math.round(p.weightG), r.code, r.country.name, r.country.currency,
          r.listLocal.toFixed(r.country.decimals), r.discLocal.toFixed(r.country.decimals),
          Math.round(r.listKrw), Math.round(r.feeShipTotal), Math.round(r.profitKrw), r.marginPct.toFixed(1),
          '2026-12-23 참고용 기본값'
        ]);
      });
    });
    return rows;
  }

  S.calc = {
    shipLocalFor, calcCountry, calcAll, calcReverseCountry, calcAllReverse,
    fmtNum, fmtKRW, fmtLocal, fmtPct,
    toCsv, downloadText, parseCsv, productsFromCsv, sampleCsv, exportRows, roundToStep, roundUpToStep
  };
})();
