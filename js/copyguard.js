/* 쇼피메이트 AI v1.5.0 — AI 현지화 카피 안전장치 (탭 2 · AI 현지화 카피)
 *  ① 원본(한국어 입력) vs AI 생성 문구 비교 보기
 *  ② 과장·허위 효능 표현 자동 검출 — 100% · 완벽 · 치료 · 완치 · 부작용 없음 · 무조건 · 기적 · 의사 추천 · 살 빠짐 · 확실히 등
 *     (원본에 없는데 AI 생성문에 새로 들어간 주의 표현만 경고)
 *  ③ 설명 템플릿 저장/불러오기 — 핵심 특징/소구점 + 카테고리를 localStorage 에 최대 10개
 */
(function () {
  'use strict';
  const S = window.SM;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toast = (msg, ms) => { if (S.app && S.app.toast) S.app.toast(msg, ms); };
  const MAX_TPL = 10;

  /* ───────── 과장·허위 효능 주의 단어 사전 ─────────
   * ko     : 원본(한국어 입력)에 이미 있으면 경고하지 않기 위한 한국어 표기
   * terms  : 생성문(현지 언어 포함)에서 찾을 정규식 (대소문자 무시)
   */
  const RULES = [
    { id: 'p100', label: '100%', reason: '100% 단정·절대 표현',
      ko: ['100\\s*%'], terms: ['100\\s*%'] },
    { id: 'perfect', label: '완벽', reason: '과장 표현 (완벽·절대)',
      ko: ['완벽'], terms: ['\\bperfect(?:ly)?\\b', '\\babsolutely\\b', 'hoàn hảo', 'tuyệt đối', 'สมบูรณ์แบบ', '完美', 'perfeito', 'perfecto', 'absolutamente'] },
    { id: 'cure', label: '치료·완치', reason: '의학적 효능·치료 표현',
      ko: ['치료', '완치', '치유'], terms: ['\\bcure[sd]?\\b', '\\bcuring\\b', '\\bheal(?:s|ing)?\\b', '\\bmedical treatment\\b', 'điều trị', 'chữa khỏi', 'khỏi hẳn', 'รักษาโรค', 'รักษาให้หาย', 'หายขาด', '治療', '根治', 'curar', 'tratamiento médico', 'tratamento médico'] },
    { id: 'sideeffect', label: '부작용 없음', reason: '안전성 단정 표현',
      ko: ['부작용'], terms: ['no\\s+side[\\s-]?effects?', 'side[\\s-]?effect[\\s-]?free', 'zero\\s+side[\\s-]?effects?', 'without\\s+side[\\s-]?effects?', 'không\\s+tác\\s+dụng\\s+phụ', 'ไม่มีผลข้างเคียง', '無副作用', '无副作用', 'sem\\s+efeitos\\s+colaterais', 'sin\\s+efectos\\s+secundarios'] },
    { id: 'unconditional', label: '무조건·보장', reason: '무조건·보장 단정 표현',
      ko: ['무조건', '보장'], terms: ['\\bunconditional(?:ly)?\\b', '\\bguaranteed\\b', '\\bguarantee[sd]?\\b', '\\b100%\\s+(?:safe|effective|guaranteed)\\b', 'vô\\s+điều\\s+kiện', 'chắc\\s+chắn', 'แน่นอน', '无条件', '無條件', 'sem\\s+dúvida', 'sin\\s+duda', 'garantizado', 'garantido'] },
    { id: 'miracle', label: '기적', reason: '기적·마법 같은 과장 표현',
      ko: ['기적'], terms: ['\\bmiracle\\b', '\\bmiraculous\\b', '\\bmagic(?:al)?\\b', 'kỳ diệu', 'มหัศจรรย์', '奇蹟', '奇迹', 'milagre', 'milagro', 'mágico'] },
    { id: 'doctor', label: '의사 추천', reason: '의사·전문의 추천 표현 (근거 확인 필요)',
      ko: ['의사 추천', '의사추천', '전문의 추천', '의학적'], terms: ['doctor[- ]recommended', 'recommended by (?:a )?doctors?', 'dermatologist[- ](?:tested|recommended)', 'bác sĩ khuyên', 'bác sĩ đề xuất', 'แพทย์แนะนำ', '皮膚科', '의사 추천', 'recomendado por médicos?', 'recomendado por dermatólogos?'] },
    { id: 'weight', label: '살 빠짐·다이어트', reason: '체중 감량 효능 표현',
      ko: ['다이어트', '살 빠', '체중 감량', '체지방'], terms: ['weight loss', 'lose weight', 'fat burn(?:ing)?', 'slimming', 'giảm cân', 'ลดน้ำหนัก', '減肥', '瘦身', 'perder peso', 'emagrec', 'bajar de peso'] },
    { id: 'sure', label: '확실히', reason: '확실·단정 표현',
      ko: ['확실'], terms: ['\\bsurely\\b', '\\bdefinitely\\b', '\\bfor sure\\b', '絕對', '一定', 'com certeza', 'definitivamente'] },
    { id: 'instant', label: '즉시 효과', reason: '즉각 효과·즉시 결과 표현',
      ko: ['즉시 효과', '즉각'], terms: ['instant(?:ly)? results?', 'immediate (?:effect|results?)', 'visible results in', 'hiệu quả ngay', 'thấy ngay', 'เห็นผลทันที', '立即見效', '立即见效', 'efeito imediato', 'efecto inmediato'] },
    { id: 'permanent', label: '영구적', reason: '영구·지속 효과 단정 표현',
      ko: ['영구'], terms: ['\\bpermanent(?:ly)?\\b', '\\bforever\\b', 'vĩnh viễn', 'ถาวร', '永久', 'permanente'] },
    { id: 'clinical', label: '임상 증명', reason: '임상·인증 단정 표현 (근거 확인 필요)',
      ko: ['임상'], terms: ['clinically (?:proven|tested)', 'clinicamente (?:comprovado|testado)', 'clínicamente (?:probado|comprobado)', 'lâm sàng', 'ผ่านการทดสอบทางคลินิก', '臨床', '临床'] }
  ];

  /* ───────── 과장·허위 표현 검사 ───────── */
  function scan(input, result) {
    if (!result) return [];
    const orig = [input && input.name, input && input.features, input && input.category].join('\n').toLowerCase();
    const fields = [
      ['seoTitle', 'SEO 상품명', result.seoTitle || ''],
      ['points', '핵심 포인트', (result.points || []).join(' ')],
      ['description', '상세 설명', result.description || ''],
      ['hashtags', '해시태그', (result.hashtags || []).join(' ')]
    ];
    const out = [];
    RULES.forEach(rule => {
      try {
        if (rule.ko.some(k => new RegExp(k, 'i').test(orig))) return; /* 원본에 이미 있는 표현은 경고하지 않음 */
      } catch (e) { /* ignore */ }
      let matched = null;
      const where = [];
      fields.forEach(([key, label, text]) => {
        if (!text) return;
        for (const src of rule.terms) {
          try {
            const m = String(text).match(new RegExp(src, 'i'));
            if (m) {
              if (!matched) matched = String(m[0]).trim();
              if (!where.includes(label)) where.push(label);
              break;
            }
          } catch (e) { /* ignore */ }
        }
      });
      if (matched) out.push({ id: rule.id, label: rule.label, reason: rule.reason, matched, where });
    });
    return out;
  }

  function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* 경고 단어를 <mark> 로 강조 (원문은 HTML 이스케이프) */
  function highlight(text, warnings) {
    const raw = String(text === null || text === undefined ? '' : text);
    const terms = Array.from(new Set((warnings || []).map(w => w.matched).filter(Boolean))).sort((a, b) => b.length - a.length);
    if (!terms.length) return esc(raw);
    let re;
    try { re = new RegExp('(' + terms.map(escapeRe).join('|') + ')', 'gi'); } catch (e) { return esc(raw); }
    const parts = raw.split(re);
    return parts.map((part, i) => (i % 2 ? '<mark class="hype-mark">' + esc(part) + '</mark>' : esc(part))).join('');
  }

  function sourceLabel(r) {
    if (r.source === 'gemini') return '내 Gemini 키 생성' + (r.model ? ' · ' + r.model : '');
    if (r.source === 'proxy') return '내장 AI 생성' + (r.model ? ' · ' + r.model : '');
    return '템플릿 즉시 생성';
  }

  function compareHtml(input, results, totalWarn) {
    const origName = (input && input.name) || '';
    const origFeatures = String((input && input.features) || '').split(/[\n,，、;]+/).map(s => s.trim()).filter(Boolean);
    const catSel = $('locCategory');
    let catLabel = (input && input.category) || '';
    if (catSel && catSel.options && catSel.options[catSel.selectedIndex]) {
      const hit = Array.from(catSel.options).find(o => o.value === catLabel);
      if (hit) catLabel = hit.textContent;
    }
    const cards = results.map(r => {
      const warn = r.warnings || [];
      const warnChips = warn.length
        ? '<span class="cmp-warn-pill">⚠ 주의 표현 ' + warn.length + '</span>'
        : '<span class="cmp-ok-pill">✓ 주의 표현 없음</span>';
      const warnBox = warn.length
        ? '<div class="hype-box"><strong>⚠ 과장·허위 효능 주의 표현 (' + warn.length + ')</strong><div class="hype-list">' +
            warn.map(w => '<span class="hype-chip" title="' + esc(w.reason) + '">' + esc(w.label) + ' · ' + esc(w.reason) + ' <em>' + esc(w.matched) + '</em></span>').join('') +
          '</div><p class="hype-note">원본(한국어 입력)에는 없는데 AI 생성문에 새로 들어간 표현입니다 — ' + esc(warn.map(w => w.where.join('/')).join(', ')) + '. 게시 전에 사실과 맞는지 확인하고 필요하면 빼 주세요.</p></div>'
        : '';
      return '<article class="cmp-card" data-code="' + r.code + '">' +
        '<header class="cmp-head"><span class="flag">' + r.flag + '</span><strong>' + esc(r.name) + '</strong>' +
          '<span class="loc-lang">' + esc(r.langLabel) + '</span><span class="pill pill-gray">' + esc(sourceLabel(r)) + '</span>' + warnChips + '</header>' +
        '<div class="cmp-grid">' +
          '<div class="cmp-col cmp-orig"><h5>원본 (한국어 입력)</h5>' +
            '<p><b>상품명</b> ' + esc(origName || '—') + '</p>' +
            '<p><b>카테고리</b> ' + esc(catLabel || '—') + '</p>' +
            '<div class="cmp-feats"><b>특징 / 소구점</b>' + (origFeatures.length ? '<ul>' + origFeatures.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '<p class="muted">입력 없음</p>') + '</div>' +
          '</div>' +
          '<div class="cmp-col cmp-gen"><h5>AI 생성 (' + esc(r.langLabel) + ') ' + (r.warnings && r.warnings.length ? '⚠' : '') + '</h5>' +
            '<p><b>SEO 상품명</b> ' + highlight(r.seoTitle, r.warnings) + '</p>' +
            '<div class="cmp-feats"><b>핵심 포인트</b><ul>' + (r.points || []).map(p => '<li>' + highlight(p, r.warnings) + '</li>').join('') + '</ul></div>' +
            '<p><b>상세 설명</b> ' + highlight(r.description, r.warnings) + '</p>' +
          '</div>' +
        '</div>' + warnBox + '</article>';
    }).join('');
    const summary = totalWarn
      ? '⚠ 과장·허위 효능 주의 표현 <b>' + totalWarn + '건</b> 감지 — 원본에 없던 표현이 AI 생성문에 들어갔습니다. 게시 전에 확인하세요.'
      : '✅ 과장·허위 효능 주의 표현 0건 — 원본에 없던 100%·완벽·치료·무조건·기적 같은 단정 표현이 생성문에 없습니다.';
    return { summary, cards };
  }

  function setCompareOpen(open) {
    const panel = $('locCompare');
    const btn = $('btnLocCompare');
    if (!panel) return;
    panel.hidden = !open;
    if (btn) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? '🔍 원본 vs AI 비교 숨기기' : '🔍 원본 vs AI 비교 보기';
    }
  }

  function renderCompare(input, results, totalWarn) {
    const bar = $('locCompareBar');
    const sumEl = $('locHypeSummary');
    const panel = $('locCompare');
    if (!bar || !sumEl || !panel || !results || !results.length) return;
    const out = compareHtml(input, results, totalWarn || 0);
    bar.hidden = false;
    sumEl.innerHTML = out.summary;
    sumEl.className = 'loc-hype-summary ' + (totalWarn ? 'has-warn' : 'is-clean');
    panel.innerHTML = out.cards;
    setCompareOpen(true);
  }

  function clearCompare() {
    const bar = $('locCompareBar');
    const panel = $('locCompare');
    if (bar) bar.hidden = true;
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }
    if ($('locHypeSummary')) $('locHypeSummary').textContent = '';
  }

  /* ───────── 설명 템플릿 (localStorage · 최대 10개) ───────── */
  function loadTemplates() {
    try {
      const arr = JSON.parse(localStorage.getItem(S.TEMPLATE_KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(t => t && typeof t.features === 'string').slice(0, MAX_TPL);
    } catch (e) { return []; }
  }
  function persistTemplates(arr) {
    try { localStorage.setItem(S.TEMPLATE_KEY, JSON.stringify(arr)); } catch (e) { /* ignore */ }
  }
  function lineCount(txt) { return String(txt || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).length; }

  function renderTemplates(selectId) {
    const sel = $('tplSelect');
    const count = $('tplCount');
    const arr = loadTemplates();
    if (count) count.textContent = '저장 ' + arr.length + ' / ' + MAX_TPL;
    if (sel) {
      const prev = selectId !== undefined ? selectId : sel.value;
      sel.innerHTML = '<option value="">불러올 템플릿 선택…</option>' +
        arr.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name) + ' (' + lineCount(t.features) + '줄)</option>').join('');
      if (prev && arr.some(t => t.id === prev)) sel.value = prev;
    }
    const saveBtn = $('btnTplSave');
    if (saveBtn) saveBtn.disabled = arr.length >= MAX_TPL;
    const delBtn = $('btnTplDelete');
    if (delBtn) delBtn.disabled = !arr.length;
    return arr;
  }

  function saveTemplate() {
    const featEl = $('locFeatures');
    const features = (featEl && featEl.value || '').trim();
    if (!features) { toast('저장할 핵심 특징/소구점을 먼저 입력하세요'); if (featEl) featEl.focus(); return null; }
    const arr = loadTemplates();
    if (arr.length >= MAX_TPL) {
      toast('설명 템플릿은 최대 ' + MAX_TPL + '개까지 저장할 수 있습니다 — 불필요한 템플릿을 먼저 삭제해 주세요', 3600);
      return null;
    }
    const nameEl = $('tplName');
    const catEl = $('locCategory');
    const lines = features.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const autoName = lines[0].slice(0, 22) + (lines.length > 1 ? ' 외 ' + (lines.length - 1) + '줄' : '');
    const name = ((nameEl && nameEl.value.trim()) || autoName).slice(0, 40);
    const tpl = {
      id: 'tpl-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name, category: catEl ? catEl.value : 'other', features,
      createdAt: new Date().toISOString()
    };
    arr.push(tpl);
    persistTemplates(arr);
    if (nameEl) nameEl.value = '';
    renderTemplates(tpl.id);
    toast('설명 템플릿 「' + name + '」을 저장했습니다 (' + arr.length + '/' + MAX_TPL + ')');
    return tpl;
  }

  function loadTemplateById(id) {
    const arr = loadTemplates();
    const t = arr.find(x => x.id === id);
    if (!t) { toast('불러올 템플릿을 선택하세요'); return null; }
    const featEl = $('locFeatures');
    const catEl = $('locCategory');
    if (featEl) featEl.value = t.features;
    if (catEl && Array.from(catEl.options).some(o => o.value === t.category)) catEl.value = t.category;
    toast('설명 템플릿 「' + t.name + '」을 불러왔습니다 — 카테고리와 소구점을 채웠어요');
    return t;
  }

  function deleteTemplateById(id) {
    const arr = loadTemplates();
    const t = arr.find(x => x.id === id);
    if (!t) { toast('삭제할 템플릿을 선택하세요'); return; }
    const doDelete = () => {
      const next = loadTemplates().filter(x => x.id !== id);
      persistTemplates(next);
      renderTemplates('');
      toast('템플릿 「' + t.name + '」을 삭제했습니다 (' + next.length + '/' + MAX_TPL + ')');
    };
    if (S.extras && S.extras.showConfirm) {
      S.extras.showConfirm({
        title: '🗑 설명 템플릿 삭제', sub: t.name, body: '이 브라우저에 저장된 템플릿 「' + t.name + '」을 삭제합니다. 계속할까요?',
        okLabel: '삭제', danger: true, onOk: doDelete
      });
    } else if (window.confirm('템플릿 「' + t.name + '」을 삭제할까요?')) doDelete();
  }

  /* ───────── 바인딩 ───────── */
  let inited = false;
  function bind() {
    const btnCmp = $('btnLocCompare');
    if (btnCmp) btnCmp.addEventListener('click', () => {
      const panel = $('locCompare');
      setCompareOpen(!!(panel && panel.hidden));
    });
    if ($('btnTplSave')) $('btnTplSave').addEventListener('click', saveTemplate);
    if ($('btnTplLoad')) $('btnTplLoad').addEventListener('click', () => { const sel = $('tplSelect'); loadTemplateById(sel ? sel.value : ''); });
    if ($('btnTplDelete')) $('btnTplDelete').addEventListener('click', () => { const sel = $('tplSelect'); deleteTemplateById(sel ? sel.value : ''); });
    const sel = $('tplSelect');
    if (sel) sel.addEventListener('change', () => { if (sel.value) loadTemplateById(sel.value); });
    renderTemplates();
  }
  function init() { if (inited) return; inited = true; bind(); }

  S.copyguard = {
    init, scan, highlight, renderCompare, clearCompare, RULES,
    templates: { load: loadTemplates, save: saveTemplate, loadById: loadTemplateById, deleteById: deleteTemplateById, render: renderTemplates, MAX: MAX_TPL }
  };
})();
