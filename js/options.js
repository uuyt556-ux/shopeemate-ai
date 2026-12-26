/* 쇼피메이트 AI v1.5.0 — 상품 옵션 자동 변환기 (자동화 도구 탭 ①)
 * · 국내 옵션 목록(색상 / 사이즈 / 가격 / 재고)을 줄 단위로 읽어 색상·사이즈·용량을 영문 표준어로 번역
 * · 「색상: ..., 사이즈: ..., 용량: ...」 조합 형식이면 색상×사이즈×용량 조합을 자동 생성
 * · 오류 자동 감지: 중복 옵션 / 가격 누락 / 가격 0 / 재고 0 / 오타·불일치(사전 미등록·빈 옵션값·구성 불일치)
 * · 쇼피 업로드용 옵션 CSV(UTF-8 BOM) 다운로드 · 모든 처리는 브라우저에서만(서버 전송 없음 · 비용 0원)
 */
(function () {
  'use strict';
  const S = window.SM;
  const C = S.calc;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };

  /* ───────── 한국어 색상 사전 (표준 영문) ───────── */
  const COLOR_MAP = {
    '블랙': 'Black', '검정': 'Black', '검정색': 'Black', '블랙색': 'Black', 'black': 'Black',
    '화이트': 'White', '흰색': 'White', '하양': 'White', '백색': 'White', 'white': 'White',
    '아이보리': 'Ivory', '아이보리색': 'Ivory', 'ivory': 'Ivory',
    '크림': 'Cream', '크림색': 'Cream', 'cream': 'Cream',
    '베이지': 'Beige', '베이지색': 'Beige', 'beige': 'Beige', '연베이지': 'Light Beige',
    '네이비': 'Navy', '남색': 'Navy', '네이비색': 'Navy', 'navy': 'Navy', '네이비블루': 'Navy Blue',
    '그레이': 'Gray', '회색': 'Gray', '그레이색': 'Gray', 'gray': 'Gray', 'grey': 'Gray',
    '다크그레이': 'Dark Gray', '차콜': 'Charcoal', '차콜그레이': 'Charcoal',
    '레드': 'Red', '빨강': 'Red', '빨간색': 'Red', 'red': 'Red', '와인': 'Wine', '버건디': 'Burgundy',
    '핑크': 'Pink', '분홍': 'Pink', '분홍색': 'Pink', 'pink': 'Pink', '로즈': 'Rose', '핫핑크': 'Hot Pink', '연핑크': 'Light Pink',
    '블루': 'Blue', '파랑': 'Blue', '파란색': 'Blue', 'blue': 'Blue', '하늘색': 'Sky Blue', '스카이블루': 'Sky Blue', '연블루': 'Light Blue',
    '민트': 'Mint', '민트색': 'Mint', 'mint': 'Mint',
    '그린': 'Green', '초록': 'Green', '초록색': 'Green', 'green': 'Green', '카키': 'Khaki', '올리브': 'Olive', '올리브그린': 'Olive Green',
    '옐로우': 'Yellow', '노랑': 'Yellow', '노란색': 'Yellow', 'yellow': 'Yellow', '머스타드': 'Mustard',
    '퍼플': 'Purple', '보라': 'Purple', '보라색': 'Purple', 'purple': 'Purple', '라벤더': 'Lavender',
    '브라운': 'Brown', '갈색': 'Brown', '밤색': 'Brown', 'brown': 'Brown', '카멜': 'Camel', '탄': 'Tan',
    '오렌지': 'Orange', '주황': 'Orange', '주황색': 'Orange', 'orange': 'Orange', '코랄': 'Coral', '피치': 'Peach',
    '실버': 'Silver', '은색': 'Silver', 'silver': 'Silver',
    '골드': 'Gold', '금색': 'Gold', 'gold': 'Gold',
    '투명': 'Clear', '클리어': 'Clear', 'clear': 'Clear',
    '멀티': 'Multi', '혼합': 'Multi', '패턴': 'Pattern',
    '라이트그레이': 'Light Gray', '라이트핑크': 'Light Pink', '라이트블루': 'Light Blue', '다크네이비': 'Dark Navy'
  };

  /* ───────── 사이즈 사전 ───────── */
  const SIZE_MAP = {
    '소': 'S', '소형': 'S', '스몰': 'S', '에스': 'S', 'small': 'S', 's': 'S',
    '중': 'M', '중형': 'M', '미디엄': 'M', '미디움': 'M', '엠': 'M', 'medium': 'M', 'm': 'M',
    '대': 'L', '대형': 'L', '라지': 'L', '엘': 'L', 'large': 'L', 'l': 'L',
    '특대': 'XL', '엑스라지': 'XL', '엑스엘': 'XL', 'xl': 'XL',
    '2xl': '2XL', 'xxl': '2XL', '더블엑스라지': '2XL', '엑스엑스엘': '2XL',
    '3xl': '3XL', 'xxxl': '3XL',
    'xs': 'XS', 'xsmall': 'XS', '초소형': 'XS',
    '프리': 'Free', '프리사이즈': 'Free', 'free': 'Free', 'f': 'Free',
    '55': 'S(55)', '66': 'M(66)', '77': 'L(77)', '88': 'XL(88)', '90': '2XL(90)', '95': '3XL(95)'
  };

  /* ───────── 용량·단위 표준화 ───────── */
  const UNIT_MAP = {
    'ml': 'ml', '밀리리터': 'ml', '미리': 'ml', '미리리터': 'ml',
    'l': 'L', '리터': 'L',
    'g': 'g', '그램': 'g', 'kg': 'kg', '킬로': 'kg', '킬로그램': 'kg',
    '매': 'pcs', '개': 'pcs', '개입': 'pcs', '입': 'pcs', 'pcs': 'pcs', 'ea': 'pcs', '포': 'pcs',
    '정': 'tablets', '정제': 'tablets', 'tablet': 'tablets', 'tablets': 'tablets',
    '캡슐': 'capsules', 'capsule': 'capsules', 'capsules': 'capsules',
    '팩': 'pack', 'pack': 'pack', '박스': 'box', 'box': 'box', '세트': 'set', 'set': 'set'
  };

  const CAP_RE = /^(\d+(?:\.\d+)?)\s*(ml|밀리리터|미리리터|미리|l|리터|kg|킬로그램|킬로|g|그램|개입|개|입|매|정제|정|캡슐|capsules?|tablets?|pcs|ea|pack|set|box|팩|박스|세트|포)$/i;

  function normKey(tok) { return String(tok || '').trim().toLowerCase().replace(/\s+/g, ''); }

  function normCapacity(tok) {
    const m = String(tok || '').trim().match(CAP_RE);
    if (!m) return '';
    const numPart = m[1];
    const unit = UNIT_MAP[m[2].toLowerCase()] || UNIT_MAP[m[2]] || m[2];
    if (['ml', 'L', 'g', 'kg'].includes(unit)) return numPart + unit;
    return numPart + ' ' + unit;
  }

  function isNumToken(t) {
    return /^[₩]?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(?:원|krw)?$/i.test(String(t || '').trim()) && /\d/.test(String(t || ''));
  }
  function toNum(t) {
    const n = Number(String(t === null || t === undefined ? '' : t).replace(/[,\s₩원krw]/gi, ''));
    return isFinite(n) ? n : NaN;
  }

  /* ───────── 그룹(조합) 형식 감지 ───────── */
  const GROUP_KEYS = [
    ['color', ['색상', '컬러', '색', 'color', 'colour']],
    ['size', ['사이즈', '크기', 'size']],
    ['capacity', ['용량', '중량', '규격', 'capacity', 'volume']],
    ['price', ['가격', '판매가', '금액', 'price']],
    ['stock', ['재고', '수량', 'stock', 'qty', 'quantity']]
  ];
  function groupKeyOf(label) {
    const k = normKey(label);
    for (const [key, names] of GROUP_KEYS) if (names.some(n => n === k)) return key;
    return null;
  }

  function mapAttrToken(tok) {
    const key = normKey(tok);
    if (!key) return { kind: 'empty' };
    if (COLOR_MAP[key]) return { kind: 'color', value: COLOR_MAP[key] };
    if (SIZE_MAP[key]) return { kind: 'size', value: SIZE_MAP[key] };
    const cap = normCapacity(tok);
    if (cap) return { kind: 'capacity', value: cap };
    return { kind: 'unknown', value: String(tok).trim() };
  }

  function cartesian(lists) {
    return lists.reduce((acc, list) => {
      const out = [];
      acc.forEach(a => list.forEach(v => out.push(a.concat([v]))));
      return out;
    }, [[]]);
  }

  /* ───────── 핵심 변환 ───────── */
  function convert(text) {
    const rawLines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const rows = [];
    const globalErrors = [];
    if (!rawLines.length) {
      return { rows: [], globalErrors: ['옵션 목록이 비어 있습니다. 국내 옵션을 붙여넣거나 예시를 불러와 주세요.'], summary: emptySummary() };
    }

    const groupLines = rawLines.filter(l => /^[가-힣a-zA-Z]+\s*[:：]/.test(l));
    const isCombo = groupLines.length > 0 && rawLines.every(l => /^[가-힣a-zA-Z]+\s*[:：]/.test(l) || /(^|\s)(#|\/\/)/.test(l));

    if (isCombo) {
      const groups = { color: [], size: [], capacity: [] };
      let price = null, stock = null;
      rawLines.forEach(l => {
        const m = l.match(/^([^:：]+)\s*[:：]\s*(.*)$/);
        if (!m) return;
        const gk = groupKeyOf(m[1]);
        const rest = m[2].trim();
        if (!gk) return;
        if (gk === 'price') { price = isNumToken(rest) ? toNum(rest) : null; if (price === null) globalErrors.push('가격 값 "' + rest + '"을(를) 숫자로 읽지 못했습니다.'); return; }
        if (gk === 'stock') { stock = isNumToken(rest) ? toNum(rest) : null; if (stock === null) globalErrors.push('재고 값 "' + rest + '"을(를) 숫자로 읽지 못했습니다.'); return; }
        groups[gk] = rest.split(/[,，、|/／]+/).map(s => s.trim()).filter(Boolean);
      });
      const active = ['color', 'size', 'capacity'].filter(k => groups[k].length);
      if (!active.length) {
        return { rows: [], globalErrors: ['조합 형식에는 색상 · 사이즈 · 용량 중 하나 이상의 목록이 필요합니다. (예: 색상: 블랙, 화이트)'], summary: emptySummary() };
      }
      const combos = cartesian(active.map(k => groups[k]));
      combos.forEach(tokens => {
        const attrs = { color: '', size: '', capacity: '' };
        const unknowns = [];
        active.forEach((dim, i) => {
          const tok = tokens[i];
          const key = normKey(tok);
          if (dim === 'color') {
            if (COLOR_MAP[key]) attrs.color = COLOR_MAP[key]; else unknowns.push(tok);
          } else if (dim === 'size') {
            if (SIZE_MAP[key]) attrs.size = SIZE_MAP[key]; else unknowns.push(tok);
          } else if (dim === 'capacity') {
            const cp = normCapacity(tok);
            if (cp) attrs.capacity = cp; else unknowns.push(tok);
          }
        });
        rows.push(makeRow(rows.length, tokens.join(' / '), attrs, price, stock, unknowns, [], 'combo'));
      });
    } else {
      rawLines.forEach((line, i) => {
        if (line.startsWith('#')) return;
        const parts = line.split(/\s*[\/|｜,，\t]\s*/).map(s => s.trim());
        let price = null, stock = null;
        const toks = parts.slice();
        const lastIsNum = toks.length && isNumToken(toks[toks.length - 1]);
        if (lastIsNum) {
          const lastTok = toks[toks.length - 1];
          const prev = toks.length >= 2 ? toks[toks.length - 2] : null;
          if (/(개|ea)\s*$/i.test(lastTok)) { stock = toNum(lastTok); toks.pop(); }
          else if (prev !== null && isNumToken(prev)) { stock = toNum(lastTok); toks.pop(); price = toNum(toks.pop()); }
          else if (prev !== null && prev === '') { stock = toNum(lastTok); toks.pop(); toks.pop(); price = null; }
          else { price = toNum(lastTok); toks.pop(); }
        }
        const attrs = { color: '', size: '', capacity: '' };
        const unknowns = [];
        const empties = [];
        toks.forEach(t => {
          const r = mapAttrToken(t);
          if (r.kind === 'empty') { empties.push('빈 옵션값'); return; }
          if (r.kind === 'unknown') { unknowns.push(r.value); return; }
          if (r.kind === 'color') { if (attrs.color && attrs.color !== r.value) unknowns.push(t); attrs.color = r.value; }
          else if (r.kind === 'size') { if (attrs.size && attrs.size !== r.value) unknowns.push(t); attrs.size = r.value; }
          else if (r.kind === 'capacity') attrs.capacity = r.value;
        });
        rows.push(makeRow(rows.length, line, attrs, price, stock, unknowns, empties, 'lines'));
      });
    }

    finalize(rows);
    return { rows, globalErrors, summary: summarize(rows) };
  }

  function makeRow(idx, raw, attrs, price, stock, unknowns, empties, mode) {
    return {
      idx, raw, mode,
      color: attrs.color || '', size: attrs.size || '', capacity: attrs.capacity || '',
      price: (price === null || price === undefined || !isFinite(price)) ? null : price,
      stock: (stock === null || stock === undefined || !isFinite(stock)) ? null : stock,
      unknowns: unknowns || [], empties: empties || [],
      errors: []
    };
  }

  function dimLabel(d) { return d === 'color' ? '색상' : (d === 'size' ? '사이즈' : '용량'); }

  function finalize(rows) {
    const active = rows.filter(r => !(r.mode === 'lines' && !r.color && !r.size && !r.capacity && r.price === null && r.stock === null));
    /* 1) 차원별 존재 비율 (과반 이상 쓰는 차원이 특정 줄에서 빠지면 구성 불일치) */
    const dims = ['color', 'size', 'capacity'];
    const presence = {};
    dims.forEach(d => { presence[d] = active.length ? active.filter(r => !!r[d]).length / active.length : 0; });

    /* 2) 중복 옵션 */
    const keyCount = {};
    active.forEach(r => {
      const k = [r.color, r.size, r.capacity].map(s => String(s).toLowerCase()).join('|');
      r._key = k;
      keyCount[k] = (keyCount[k] || 0) + 1;
    });

    active.forEach(r => {
      const errs = r.errors;
      const add = (type, detail) => { if (!errs.some(e => e.type === type && e.detail === detail)) errs.push({ type, detail: detail || '' }); };
      /* 옵션명 */
      const attrs = [r.color, r.size, r.capacity].filter(Boolean);
      r.optionName = attrs.length ? attrs.join(' / ') : '(미분류)';
      /* 가격 */
      if (r.price === null) add('가격 누락', '가격이 비어 있습니다');
      else if (r.price === 0) add('가격 0', '판매가 0원');
      else if (r.price < 0) add('가격 0', '음수 가격');
      /* 재고 */
      if (r.stock === null) add('재고 0', '재고 미입력');
      else if (r.stock <= 0) add('재고 0', '재고 ' + r.stock + '개');
      /* 중복 */
      if (keyCount[r._key] > 1) add('중복 옵션', '같은 옵션 조합 ' + keyCount[r._key] + '회 반복');
      /* 빈 옵션값 */
      r.empties.forEach(() => add('오타·불일치', '빈 옵션값 (구분자 사이가 비어 있음)'));
      /* 사전 미등록 */
      r.unknowns.forEach(u => add('오타·불일치', "사전에 없는 옵션 '" + u + "'"));
      /* 구성 불일치 */
      if (active.length >= 2) {
        dims.forEach(d => {
          if (presence[d] >= 0.5 && !r[d] && !(r.unknowns.length && d === 'size') && !(r.unknowns.length && d === 'color')) {
            add('오타·불일치', '구성 불일치 — ' + dimLabel(d) + ' 누락');
          }
        });
      }
    });
  }

  function summarize(rows) {
    const types = ['중복 옵션', '가격 누락', '가격 0', '재고 0', '오타·불일치'];
    const byType = {}; types.forEach(t => { byType[t] = 0; });
    let errorRows = 0;
    rows.forEach(r => {
      if (r.errors.length) errorRows++;
      types.forEach(t => { if (r.errors.some(e => e.type === t)) byType[t]++; });
    });
    return { total: rows.length, pass: rows.length - errorRows, errorRows, byType, types };
  }
  function emptySummary() { return summarize([]); }

  /* ───────── 쇼피 업로드용 옵션 CSV ───────── */
  function toCsvRows(rows) {
    const out = [['No', '원본 옵션', '영문 옵션명(표준화)', '색상(Color)', '사이즈(Size)', '용량(Capacity)', '판매가(KRW)', '재고', '검증 결과', '오류 내용']];
    rows.forEach((r, i) => {
      out.push([
        i + 1, r.raw, r.optionName, r.color, r.size, r.capacity,
        r.price === null ? '' : r.price, r.stock === null ? '' : r.stock,
        r.errors.length ? '오류' : '통과',
        r.errors.map(e => e.type + (e.detail ? ' — ' + e.detail : '')).join(' ; ')
      ]);
    });
    return out;
  }

  /* ───────── 등록 전 자동 검수(js/preflight.js)용 옵션 문자열 검사 ───────── */
  function auditOptions(text) {
    const raw = String(text || '').trim();
    if (!raw) return { ok: true, issues: [], count: 0 };
    const hasNum = /\d/.test(raw);
    if (hasNum) {
      const res = convert(raw);
      const issues = [];
      if (res.globalErrors.length) issues.push(...res.globalErrors);
      res.rows.forEach(r => r.errors.forEach(e => {
        const label = e.type === '오타·불일치' ? '옵션 오타·불일치' : ('옵션 ' + e.type);
        if (!issues.includes(label)) issues.push(label);
      }));
      return { ok: issues.length === 0, issues, count: res.rows.length };
    }
    /* 숫자 없는 단순 옵션명 목록: 빈 값 · 중복 · 30자 초과만 검사 */
    const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const issues = [];
    const seen = {};
    lines.forEach(line => {
      const toks = line.split(/\s*[\/|｜,，\t]\s*/).map(s => s.trim());
      if (toks.some(t => t === '')) { if (!issues.includes('옵션 빈 값')) issues.push('옵션 빈 값'); }
      toks.filter(Boolean).forEach(t => {
        const k = normKey(t);
        if (k) { seen[k] = (seen[k] || 0) + 1; }
        if (t.length > 30 && !issues.includes('옵션명 30자 초과')) issues.push('옵션명 30자 초과');
      });
    });
    if (Object.values(seen).some(n => n > 1) && !issues.includes('옵션 중복')) issues.push('옵션 중복');
    return { ok: issues.length === 0, issues, count: lines.length };
  }

  /* ───────── UI ───────── */
  const state = { last: null };
  const SAMPLES = {
    lines: '블랙 / M / 12900 / 50\n화이트, L, 13900, 0\n아이보리 / S / 12900 / 20\n네이비 / XL / 14900 / 15\n그레이 / M / 12900 / 8',
    combo: '색상: 블랙, 화이트, 아이보리\n사이즈: S, M, L, XL\n가격: 12900\n재고: 30',
    errors: '블랙 / M / 12900 / 50\n화이트 / M / / 30\n블랙 / M / 11900 / 20\n아이보리 / L / 0 / 40\n네이비 / / 13900 / 0\n레드 / 2XL / 14900 / 12\n버건디 / XL / 15900 / 5\n그린 / 미듐 / 12900 / 20'
  };

  function shortDetail(e) {
    const d = String(e.detail || '');
    if (e.type === '중복 옵션') return d.replace('같은 옵션 조합 ', '').replace('회 반복', '회');
    if (e.type === '가격 누락') return '비어 있음';
    if (e.type === '가격 0') return d.replace('판매가 ', '');
    if (e.type === '재고 0') return d.replace('재고 ', '');
    if (e.type === '오타·불일치') return d.replace('사전에 없는 옵션 ', '미등록 ').replace(' (구분자 사이가 비어 있음)', '').replace('구성 불일치 — ', '');
    return d;
  }
  function badgeHtml(e) {
    const cls = e.type === '오타·불일치' ? 'opt-badge is-warn' : 'opt-badge is-err';
    const sd = shortDetail(e);
    return '<span class="' + cls + '" title="' + esc(e.type + ' — ' + e.detail) + '">' + esc(e.type) + (sd ? ' · ' + esc(sd) : '') + '</span>';
  }

  function renderResult(res) {
    const rows = res.rows;
    const sum = res.summary;
    const tbody = $('optTbody');
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="muted">' + esc(res.globalErrors[0] || '변환할 옵션이 없습니다.') + '</td></tr>';
    } else {
      tbody.innerHTML = rows.map((r, i) => {
        const ok = r.errors.length === 0;
        return '<tr class="' + (ok ? 'is-ok' : 'is-err') + '" data-opt-row="' + i + '">' +
          '<td class="num">' + (i + 1) + '</td>' +
          '<td><code class="opt-raw">' + esc(r.raw) + '</code></td>' +
          '<td><strong>' + esc(r.optionName) + '</strong></td>' +
          '<td>' + (r.color ? esc(r.color) : '<span class="muted">—</span>') + '</td>' +
          '<td>' + (r.size ? esc(r.size) : '<span class="muted">—</span>') + '</td>' +
          '<td>' + (r.capacity ? esc(r.capacity) : '<span class="muted">—</span>') + '</td>' +
          '<td class="num">' + (r.price === null ? '<span class="neg">누락</span>' : (r.price === 0 ? '<span class="neg">0원</span>' : C.fmtKRW(r.price))) + '</td>' +
          '<td class="num">' + (r.stock === null ? '<span class="neg">미입력</span>' : (r.stock <= 0 ? '<span class="neg">0</span>' : C.fmtNum(r.stock))) + '</td>' +
          '<td class="opt-badges"><div class="opt-badges-in">' + (ok ? '<span class="opt-badge is-ok">✓ 정상</span>' : r.errors.map(badgeHtml).join('')) + '</div></td>' +
          '</tr>';
      }).join('');
    }
    /* 요약 */
    const counts = $('optCounts');
    if (counts) {
      counts.hidden = false;
      counts.innerHTML =
        '<span class="sum-chip sum-total">총 옵션 <b>' + sum.total + '</b></span>' +
        '<span class="sum-chip sum-ok">정상 <b>' + sum.pass + '</b></span>' +
        '<span class="sum-chip sum-err">오류 <b>' + sum.errorRows + '</b></span>' +
        sum.types.map(t => '<span class="sum-chip ' + (sum.byType[t] ? 'sum-type-bad' : 'sum-type-zero') + '">' + t + ' <b>' + sum.byType[t] + '</b></span>').join('');
    }
    $('optSummary').textContent = rows.length
      ? '옵션 ' + sum.total + '개 · 정상 ' + sum.pass + '개 · 오류 ' + sum.errorRows + '개' + (res.globalErrors.length ? ' · ' + res.globalErrors[0] : '')
      : (res.globalErrors[0] || '변환할 옵션이 없습니다.');
    const badge = $('optBadge');
    if (badge) {
      badge.className = 'pill ' + (sum.errorRows ? 'pill-orange' : 'pill-blue');
      badge.textContent = rows.length ? (sum.errorRows ? '⚠ 오류 ' + sum.errorRows + '개 옵션' : '✓ 전체 정상') : '대기';
    }
    const csvBtn = $('btnOptCsv');
    if (csvBtn) csvBtn.disabled = !rows.length;
  }

  function runConvert(showToast) {
    const res = convert($('optInput').value);
    state.last = res;
    renderResult(res);
    if (showToast) {
      toast(res.rows.length
        ? '옵션 ' + res.summary.total + '개를 변환했습니다 — 정상 ' + res.summary.pass + '개 · 오류 ' + res.summary.errorRows + '개'
        : (res.globalErrors[0] || '변환할 옵션이 없습니다.'));
    }
    return res;
  }

  function bind() {
    if (!$('panel-tools')) return;
    const inp = $('optInput');
    if (inp) {
      inp.addEventListener('input', () => { if (state.last) runConvert(false); });
    }
    const setSample = (key, label) => {
      if (!inp) return;
      inp.value = SAMPLES[key];
      runConvert(false);
      toast(label + ' 예시를 불러와 변환했습니다');
    };
    if ($('btnOptSample1')) $('btnOptSample1').addEventListener('click', () => setSample('lines', '옵션 줄 나열'));
    if ($('btnOptSample2')) $('btnOptSample2').addEventListener('click', () => setSample('combo', '조합 자동 생성'));
    if ($('btnOptSample3')) $('btnOptSample3').addEventListener('click', () => setSample('errors', '오류 포함'));
    if ($('btnOptConvert')) $('btnOptConvert').addEventListener('click', () => runConvert(true));
    if ($('btnOptClear')) $('btnOptClear').addEventListener('click', () => {
      inp.value = ''; state.last = null;
      $('optTbody').innerHTML = '<tr><td colspan="9" class="muted">아직 변환 결과가 없습니다.</td></tr>';
      $('optSummary').textContent = '아직 변환 전입니다. 예시를 불러오고 「옵션 변환 · 검증」을 눌러 보세요.';
      $('optCounts').hidden = true;
      const badge = $('optBadge'); if (badge) { badge.className = 'pill pill-blue'; badge.textContent = '대기'; }
      if ($('btnOptCsv')) $('btnOptCsv').disabled = true;
    });
    if ($('btnOptCsv')) $('btnOptCsv').addEventListener('click', () => {
      const res = state.last || runConvert(false);
      if (!res.rows.length) { toast('먼저 옵션을 변환하세요'); return; }
      const csv = C.toCsv(toCsvRows(res.rows));
      const name = 'shopeemate-options-v' + S.VERSION + '.csv';
      C.downloadText(name, csv, 'text/csv');
      toast(name + ' — 옵션 ' + res.rows.length + '개 CSV를 내보냈습니다 (UTF-8 BOM)');
    });
  }

  let inited = false;
  function init() {
    if (inited) return; inited = true;
    bind();
  }

  S.options = {
    init, convert, toCsvRows, auditOptions, summarize, SAMPLES,
    dictionaries: { COLOR_MAP, SIZE_MAP, UNIT_MAP },
    dictionaryCount: () => Object.keys(COLOR_MAP).length + Object.keys(SIZE_MAP).length + Object.keys(UNIT_MAP).length,
    getLast: () => state.last
  };
})();
