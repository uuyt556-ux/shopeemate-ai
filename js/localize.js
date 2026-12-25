/* 쇼피메이트 AI v1.3.0 — AI 현지화 카피: 템플릿 즉시 생성 + 내 Gemini API 키(BYO) + 내장 AI 프록시(ai.js) */
(function () {
  const S = window.SM;
  const L = S.L10N;

  const FALLBACK_POINTS = {
    en: ['Shipped directly from Korea via Shopee cross-border delivery', 'Please check the selected option before ordering'],
    vi: ['Gửi trực tiếp từ Hàn Quốc qua dịch vụ vận chuyển xuyên biên giới của Shopee', 'Vui lòng kiểm tra phân loại khi đặt hàng'],
    th: ['จัดส่งตรงจากเกาหลีผ่านบริการขนส่งข้ามพรมแดนของ Shopee', 'กรุณาตรวจสอบตัวเลือกสินค้าก่อนสั่งซื้อ'],
    zh: ['由韓國透過 Shopee 跨境物流直送出貨', '下單前請確認所選款式'],
    pt: ['Enviado diretamente da Coreia pelo serviço transfronteiriço da Shopee', 'Confira a opção escolhida antes de finalizar o pedido'],
    es: ['Enviado directamente desde Corea por el servicio transfronterizo de Shopee', 'Revisa la opción elegida antes de finalizar tu pedido']
  };

  const LANG_NAMES = {
    en: 'English (natural Southeast Asian Shopee listing style)',
    vi: 'Vietnamese (Tiếng Việt)',
    th: 'Thai (ภาษาไทย)',
    zh: 'Traditional Chinese (Taiwan)',
    pt: 'Brazilian Portuguese',
    es: 'Spanish (Mexico)'
  };

  function splitFeatures(text) {
    return String(text || '').split(/[\n,，、;]+/).map(s => s.trim()).filter(Boolean);
  }

  /* 한국어 상품명 → 현지 언어 (명사·수식어·수량 단위 사전 기반) */
  function localizeName(koreanName, li, catKey) {
    const name = String(koreanName || '').trim();
    const used = new Array(name.length).fill(false);
    const nouns = [], mods = [], nums = [];

    // 수량 + 단위
    const numRe = /(\d+(?:\.\d+)?)\s*(kg|g|ml|l|매|개|입|종|박스|팩|세트|봉|병|캔|포)(?![a-zA-Z])/gi;
    let m;
    while ((m = numRe.exec(name))) {
      for (let i = m.index; i < m.index + m[0].length; i++) used[i] = true;
      const key = m[2].length === 1 && m[2] === 'L' ? 'l' : m[2].toLowerCase();
      const arr = L.UNITS[key] || L.UNITS[m[2]] || [m[2]];
      const u = arr[li];
      const latinShort = /^(kg|g|ml|L)$/.test(u);
      const space = (li === 2 || li === 3) ? ' ' : (latinShort ? '' : ' ');
      nums.push(m[1] + space + u);
    }

    const take = (dict, bucket) => {
      const list = dict.slice().sort((a, b) => b.k.length - a.k.length);
      list.forEach(entry => {
        let from = 0, idx;
        while ((idx = name.indexOf(entry.k, from)) >= 0) {
          let clash = false;
          for (let i = idx; i < idx + entry.k.length; i++) if (used[i]) { clash = true; break; }
          if (!clash) {
            for (let i = idx; i < idx + entry.k.length; i++) used[i] = true;
            bucket.push({ pos: idx, key: entry.k, phrase: entry.t[li] });
          }
          from = idx + entry.k.length;
        }
      });
    };
    take(L.NOUNS, nouns);
    take(L.MODIFIERS, mods);
    nouns.sort((a, b) => a.pos - b.pos);
    mods.sort((a, b) => a.pos - b.pos);

    const cat = L.CATEGORIES[catKey] || L.CATEGORIES.other;
    const catT = cat.t[L.LANGS[li]];
    const prefixLang = (li === 0 || li === 3); // en, zh → 수식어가 명사 앞

    let head;
    if (nouns.length) {
      const n = nouns.map(x => x.phrase), md = mods.map(x => x.phrase);
      head = (prefixLang ? md.concat(n) : n.concat(md)).join(' ');
    } else {
      const n = [catT.noun], md = mods.map(x => x.phrase);
      head = (prefixLang ? md.concat(n) : n.concat(md)).join(' ');
    }
    let out = (head + (nums.length ? ' ' + nums.join(' ') : '')).trim();
    if (li === 0 && out) out = out.charAt(0).toUpperCase() + out.slice(1);
    return { text: out, matchedNoun: nouns.length > 0, nouns: nouns.map(x => x.key) };
  }

  /* 특징 문장에서 사전 키워드 매칭 (겹치면 긴 키 우선) */
  function matchFeatures(featureText, li) {
    const lines = splitFeatures(featureText);
    const phrases = [];
    let matchedLines = 0;
    lines.forEach(line => {
      const hits = [];
      L.FEATURES.forEach(f => {
        let from = 0, idx;
        while ((idx = line.indexOf(f.k, from)) >= 0) { hits.push({ idx, len: f.k.length, f }); from = idx + f.k.length; }
      });
      hits.sort((a, b) => b.len - a.len || a.idx - b.idx);
      const taken = new Array(line.length).fill(false);
      const chosen = [];
      hits.forEach(h => {
        let clash = false;
        for (let i = h.idx; i < h.idx + h.len; i++) if (taken[i]) { clash = true; break; }
        if (!clash) {
          for (let i = h.idx; i < h.idx + h.len; i++) taken[i] = true;
          chosen.push(h);
        }
      });
      chosen.sort((a, b) => a.idx - b.idx);
      if (chosen.length) matchedLines++;
      chosen.forEach(h => { const p = h.f.t[li]; if (!phrases.includes(p)) phrases.push(p); });
    });
    return { phrases, matchedLines, totalLines: lines.length };
  }

  function templateForCountry(code, input) {
    const c = S.COUNTRIES.find(x => x.code === code) || S.COUNTRIES[0];
    const li = Math.max(0, L.LANGS.indexOf(c.lang));
    const catKey = L.CATEGORIES[input.category] ? input.category : 'other';
    const catT = L.CATEGORIES[catKey].t[c.lang];
    const misc = L.MISC[c.lang];

    const nm = localizeName(input.name, li, catKey);
    const ft = matchFeatures(input.features, li);
    const feats = ft.phrases;

    const dash = c.lang === 'zh' ? '｜' : ' – ';
    const fsep = c.lang === 'zh' ? '・' : (c.lang === 'th' ? ' ' : ', ');
    let seoTitle = feats.length
      ? nm.text + dash + feats.slice(0, 2).join(fsep) + dash + catT.seo
      : nm.text + dash + catT.seo;
    if (seoTitle.length > 128) seoTitle = seoTitle.slice(0, 125).trim() + '…';

    const points = feats.slice(0, 3).concat(catT.points, FALLBACK_POINTS[c.lang]).slice(0, 5);

    let desc = catT.intro.replace('{name}', nm.text);
    if (feats.length) desc += ' ' + misc.featIntro.replace('{list}', feats.join(misc.sep));
    desc += ' ' + catT.extra + ' ' + misc.ship;

    const tags = [];
    catT.tags.concat([c.shopeeTag, '#ShopeeFinds']).forEach(t => { if (!tags.includes(t)) tags.push(t); });

    return {
      code: c.code, name: c.name, flag: c.flag, lang: c.lang, langLabel: c.langLabel,
      language: L.LANG_LABEL[c.lang],
      seoTitle, points, description: desc, hashtags: tags.slice(0, 10),
      source: 'template',
      stats: {
        matchedLines: ft.matchedLines, totalLines: ft.totalLines,
        matchedNoun: nm.matchedNoun, matchedFeatures: feats.length
      }
    };
  }

  function generateTemplates(input, codes) {
    const list = (codes && codes.length ? codes : S.COUNTRIES.map(c => c.code));
    return list.map(code => templateForCountry(code, input));
  }

  /* 프롬프트 빌더 — BYO 키 경로와 내장 AI 프록시(ai.js)가 함께 사용 */
  function buildPrompt(input, list) {
    const markets = list.map(code => {
      const c = S.COUNTRIES.find(x => x.code === code);
      return { code: c.code, name: c.name, lang: c.lang, langName: LANG_NAMES[c.lang] };
    });
    const catKey = L.CATEGORIES[input.category] ? input.category : 'other';
    return [
      'You are a senior Shopee cross-border e-commerce copywriter specializing in localizing Korean products for Southeast Asia and Latin America.',
      '',
      'Korean product name: ' + String(input.name || '').trim(),
      'Category: ' + L.CATEGORIES[catKey].ko,
      'Key features / selling points (Korean, one per line):',
      splitFeatures(input.features).map(s => '- ' + s).join('\n') || '- (none given)',
      '',
      'Target markets:',
      markets.map(m => '- ' + m.code + ' (' + m.name + '): write in ' + m.langName + ' — language code "' + m.lang + '"').join('\n'),
      '',
      'For EACH target market above, return:',
      '- seoTitle: Shopee listing title, max 120 characters, localized product name + 1-2 main selling points + search keywords.',
      '- points: exactly 5 short bullet points (each one line, no emoji).',
      '- description: 4-6 natural, persuasive sentences; honest, no unverifiable medical or certification claims.',
      '- hashtags: 6-10 hashtags, each starting with #.',
      'Keep the content faithful to the Korean input. Do not invent discounts, shipping promises or certifications that were not given.',
      'Write each market in its own language (English markets naturally, Vietnamese, Thai, Traditional Chinese, Brazilian Portuguese, Mexican Spanish).',
      '',
      'Return ONLY valid JSON in this exact shape (no markdown fences):',
      '{"results":[{"market":"SG","language":"en","seoTitle":"...","points":["...","...","...","...","..."],"description":"...","hashtags":["#..."]}]}'
    ].join('\n');
  }

  /* Gemini 응답 배열(results) → 국가별 결과 객체로 매핑 */
  function mapGeminiResults(arr, list, modelName, source) {
    const out = [];
    list.forEach(code => {
      const c = S.COUNTRIES.find(x => x.code === code);
      const hit = arr.find(r => r && (String(r.market || '').toUpperCase() === code || String(r.language || '').toLowerCase() === c.lang)) ||
        (out.length < arr.length ? arr[out.length] : null);
      if (!hit) return;
      const pts = Array.isArray(hit.points) ? hit.points.map(String) : [];
      const tags = Array.isArray(hit.hashtags) ? hit.hashtags.map(String) : String(hit.hashtags || '').split(/\s+/).filter(Boolean);
      out.push({
        code: c.code, name: c.name, flag: c.flag, lang: c.lang, langLabel: c.langLabel, language: L.LANG_LABEL[c.lang],
        seoTitle: String(hit.seoTitle || '').trim(),
        points: pts.slice(0, 5),
        description: String(hit.description || '').trim(),
        hashtags: tags.slice(0, 12),
        source: source || 'gemini', model: modelName || '', stats: null
      });
    });
    return out;
  }

  /* 내 Gemini API 키(BYO)로 실제 생성 */
  async function generateWithGemini(input, codes, apiKey, model) {
    const list = (codes && codes.length ? codes : S.COUNTRIES.map(c => c.code));
    const prompt = buildPrompt(input, list);
    const modelName = (model || 'gemini-3.5-flash-lite').trim();
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) +
      ':generateContent?key=' + encodeURIComponent(apiKey);

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, responseMimeType: 'application/json' }
        })
      });
    } catch (e) {
      throw new Error('네트워크 오류 — Gemini API에 연결하지 못했습니다: ' + (e && e.message ? e.message : e));
    }
    const raw = await res.text();
    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' ' + (res.statusText || '') + ' — ' + raw.slice(0, 1500));
    }
    let data;
    try { data = JSON.parse(raw); } catch (e) { throw new Error('API 응답 파싱 실패 — ' + raw.slice(0, 800)); }
    const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
    const text = parts.map(p => p.text || '').join('').trim();
    if (!text) {
      const fb = data.promptFeedback ? JSON.stringify(data.promptFeedback) : '';
      throw new Error('Gemini가 빈 응답을 반환했습니다. ' + (fb || raw.slice(0, 800)));
    }
    let cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const a = cleaned.indexOf('{'), b = cleaned.lastIndexOf('}');
    if (a >= 0 && b > a) cleaned = cleaned.slice(a, b + 1);
    let parsed;
    try { parsed = JSON.parse(cleaned); } catch (e) { throw new Error('Gemini 응답을 JSON으로 해석하지 못했습니다 — ' + text.slice(0, 900)); }
    const arr = Array.isArray(parsed) ? parsed : (parsed.results || []);
    const out = mapGeminiResults(arr, list, modelName, 'gemini');
    if (!out.length) throw new Error('결과가 비어 있습니다 — 응답 원문: ' + raw.slice(0, 800));
    return out;
  }

  S.localize = {
    generateTemplates, generateWithGemini, localizeName, matchFeatures, splitFeatures,
    buildPrompt, mapGeminiResults, LANG_NAMES
  };
})();
