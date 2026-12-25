/* 쇼피메이트 AI v1.3.0 — AI 생성 통합 엔진 (내장 AI 프록시 우선 · BYO 키 · 템플릿 폴백)
 * 우선순위: ① 내 Gemini API 키(BYO, 고급 설정) → ② 내장 AI 프록시(키리스 · 하루 30회) → ③ 템플릿 엔진
 * - 프록시: 운영 중인 Cloudflare Workers(harudam-aikey-proxy) — 요청 본문은 Gemini generateContent 형식
 * - 응답: { ok, model, text: "<Gemini 응답 JSON 문자열>", quota:{limit,used,left,resetAt} }
 * - 429(DAILY_LIMIT)·503·504·timeout·네트워크 오류는 원인별로 안내하고,
 *   어떤 경우에도 빈 화면·멈춤 없이 템플릿 결과로 이어서 보여준다. */
(function () {
  'use strict';
  const S = window.SM;
  const P = S.AI_PROXY;
  let quota = null;
  let lastModel = '';
  const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function aiError(kind, message, extra) {
    const e = new Error(message);
    e.kind = kind;
    if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    return e;
  }

  /* 설치(브라우저)마다 하나 — 프록시가 이 값으로 하루 사용 횟수를 센다 */
  function getClientId() {
    try {
      const raw = localStorage.getItem(S.CLIENT_KEY);
      if (raw && /^[A-Za-z0-9_-]{8,64}$/.test(raw)) return raw;
    } catch (e) { /* ignore */ }
    let id = '';
    try {
      if (window.crypto && crypto.getRandomValues) {
        const a = new Uint8Array(10);
        crypto.getRandomValues(a);
        for (let i = 0; i < a.length; i++) id += ('0' + a[i].toString(16)).slice(-2);
      }
    } catch (e) { /* ignore */ }
    if (!id) id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    id = 'sm-' + String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
    try { localStorage.setItem(S.CLIENT_KEY, id); } catch (e) { /* ignore */ }
    return id;
  }

  function fmtReset(iso) {
    try {
      if (!iso) return '내일 00:00(KST)';
      const d = new Date(iso);
      if (!isFinite(d.getTime())) return '내일 00:00(KST)';
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    } catch (e) { return '내일 00:00(KST)'; }
  }

  async function postProxy(body) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) { /* ignore */ } }, P.timeoutMs);
    let res, txt;
    try {
      const init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Id': getClientId(),
          'X-App': P.app,
          'X-App-Version': P.version,
          'X-App-Token': P.appToken
        },
        body: JSON.stringify(body)
      };
      if (ctrl) init.signal = ctrl.signal;
      res = await fetch(P.url, init);
      txt = await res.text();
    } catch (e) {
      clearTimeout(timer);
      const aborted = e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')));
      if (aborted) throw aiError('timeout', 'AI 응답이 ' + Math.round(P.timeoutMs / 1000) + '초 안에 오지 않아 중단했어요.', { retryable: true });
      throw aiError('net', '네트워크 오류로 내장 AI에 연결하지 못했어요.', { retryable: true });
    }
    clearTimeout(timer);
    let json = null;
    try { json = JSON.parse(txt); } catch (e) { /* JSON 아님 */ }
    return { ok: res.ok, status: res.status, json: json, text: txt };
  }

  function readProxyPayload(r) {
    /* 오류 응답에도 quota 가 들어올 수 있어 먼저 반영 (초기화 시각 표시용) */
    if (r.json && r.json.quota && typeof r.json.quota === 'object') quota = r.json.quota;
    if (r.ok && r.json && r.json.ok && typeof r.json.text === 'string') return r.json;
    const code = (r.json && r.json.error && r.json.error.code) || '';
    const msg = (r.json && r.json.error && r.json.error.message) || '';
    if (r.status === 429 && code === 'DAILY_LIMIT') {
      throw aiError('limit', '오늘 내장 AI 사용 횟수(' + (quota ? quota.limit : 30) + '회)를 모두 사용했어요. ' + fmtReset(quota && quota.resetAt) + '에 다시 채워집니다. 지금은 템플릿 엔진으로 생성했습니다.', { status: 429, code: code });
    }
    if (r.status === 429) throw aiError('busy', 'AI 요청이 잠시 몰리고 있어요. 잠시 후 다시 시도해 주세요. (429' + (code ? ' ' + code : '') + ')', { status: 429, retryable: true });
    if (r.status === 401 || r.status === 403) throw aiError('config', '내장 AI 연결 확인 값이 맞지 않아요(HTTP ' + r.status + '). 운영 중인 프록시 설정을 확인해 주세요.', { status: r.status });
    if (r.status === 413) throw aiError('bad', '요청 내용이 너무 커요. 상품 수나 국가 수를 줄여 다시 시도해 주세요.', { status: 413 });
    if (r.status === 504) throw aiError('timeout', 'AI 응답이 시간 안에 끝나지 않았어요(504). 잠시 후 다시 시도해 주세요.', { status: 504, retryable: true });
    if (r.status === 503) throw aiError('busy', 'AI 서버가 잠시 붐비고 있어요(503). 잠시 후 다시 시도해 주세요.', { status: 503, retryable: true });
    if (r.status === 502) throw aiError('config', 'AI 중계 서버 연결을 확인하지 못했어요(502). 잠시 후 다시 시도해 주세요.', { status: 502, retryable: true });
    if (r.status === 400) throw aiError('bad', 'AI 요청 형식 오류(400)' + (msg ? ': ' + msg.slice(0, 120) : '') + '.', { status: 400 });
    throw aiError('busy', '내장 AI 호출에 실패했어요 (HTTP ' + r.status + (msg ? ' · ' + msg.slice(0, 80) : '') + ').', { status: r.status, retryable: r.status >= 500 });
  }

  function extractJsonLoose(txt) {
    let t = String(txt || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(t); } catch (e) { /* fallthrough */ }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(t.slice(a, b + 1)); } catch (e2) { /* fallthrough */ }
    }
    return null;
  }

  /* 프록시 text = Gemini generateContent 원문(JSON 문자열) → 결과 배열 */
  function parseProxyText(text, chunk, model) {
    const env = extractJsonLoose(text);
    if (!env) throw aiError('bad', 'AI 응답을 해석하지 못했어요.');
    if (env.promptFeedback && env.promptFeedback.blockReason) {
      throw aiError('bad', '이 내용은 AI가 카피로 만들 수 없다고 판단했어요. 상품명·특징을 바꿔 다시 시도해 주세요.');
    }
    const c = env.candidates && env.candidates[0];
    const parts = (c && c.content && c.content.parts) || [];
    const answer = parts.map(function (p) { return p && p.text ? p.text : ''; }).join('').trim();
    if (!answer) {
      if (c && (c.finishReason === 'SAFETY' || c.finishReason === 'BLOCKED')) {
        throw aiError('bad', '이 내용은 AI가 카피로 만들 수 없다고 판단했어요. 상품명·특징을 바꿔 다시 시도해 주세요.');
      }
      throw aiError('bad', 'AI가 빈 응답을 반환했어요.');
    }
    const parsed = extractJsonLoose(answer);
    if (!parsed) throw aiError('bad', 'AI 응답을 JSON으로 해석하지 못했어요.');
    const arr = Array.isArray(parsed) ? parsed : (parsed.results || []);
    const mapped = S.localize.mapGeminiResults(arr, chunk, model || 'gemini', 'proxy');
    if (!mapped.length) throw aiError('bad', 'AI가 결과를 비워서 돌려줬어요.');
    return mapped;
  }

  /* 시장 1묶음(최대 4개국)을 내장 AI로 생성 — 실패 시 원인별 오류를 던진다 */
  async function callProxyChunk(input, chunk) {
    const prompt = S.localize.buildPrompt(input, chunk);
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096, responseMimeType: 'application/json' }
    };
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await postProxy(body);
        const payload = readProxyPayload(r);
        if (payload.quota && typeof payload.quota === 'object') quota = payload.quota;
        if (payload.model) lastModel = payload.model;
        return parseProxyText(payload.text, chunk, payload.model || lastModel || 'gemini');
      } catch (e) {
        lastErr = e;
        if (attempt === 0 && e && e.retryable) { await sleep(800); continue; }
        throw e;
      }
    }
    throw lastErr;
  }

  /* 국가 목록을 4개국씩 나눠 프록시 호출 — 일부 묶음이 실패하면 실패한 국가만 템플릿으로 채운다 */
  async function proxyGenerate(input, codes) {
    const out = [];
    const failed = [];
    let error = null;
    const size = Math.max(1, P.chunkSize || 4);
    for (let i = 0; i < codes.length; i += size) {
      const chunk = codes.slice(i, i + size);
      try {
        const mapped = await callProxyChunk(input, chunk);
        mapped.forEach(function (r) { out.push(r); });
      } catch (e) {
        error = e;
        failed.push.apply(failed, chunk);
        failed.push.apply(failed, codes.slice(i + size));
        if (e && (e.kind === 'limit' || e.kind === 'config' || e.kind === 'net' || e.kind === 'timeout')) break;
      }
    }
    if (!out.length && error) throw error;
    return { results: out, failed: failed, error: error };
  }

  /* 통합 생성: BYO 키 → 내장 AI → 템플릿.
     반환 { results, engine:'byo'|'proxy'|'template', model, error, note, byoError, quota } */
  async function generate(input, codes) {
    const all = (codes && codes.length) ? codes.slice() : S.COUNTRIES.map(function (c) { return c.code; });
    const st = (S.app && S.app.getState) ? S.app.getState() : {};
    const g = st.gemini || {};
    let byoError = null;

    if (g.key) {
      try {
        const results = await S.localize.generateWithGemini(input, all, g.key, g.model);
        return { results: results, engine: 'byo', model: g.model || '', error: null, note: '', byoError: null, quota: quota };
      } catch (e) {
        byoError = e;
      }
    }

    try {
      const pr = await proxyGenerate(input, all);
      const byCode = {};
      pr.results.forEach(function (r) { byCode[r.code] = r; });
      if (pr.failed.length) {
        S.localize.generateTemplates(input, pr.failed).forEach(function (r) { if (!byCode[r.code]) byCode[r.code] = r; });
      }
      const results = all.map(function (c) { return byCode[c]; }).filter(Boolean);
      return {
        results: results, engine: 'proxy', model: lastModel || 'gemini',
        error: pr.error || null,
        note: pr.error ? pr.error.message : '',
        byoError: byoError ? byoError.message : null,
        quota: quota
      };
    } catch (e) {
      const results = S.localize.generateTemplates(input, all);
      return {
        results: results, engine: 'template', model: '',
        error: e, note: (e && e.message) ? e.message : String(e),
        byoError: byoError ? byoError.message : null,
        quota: quota
      };
    }
  }

  function quotaInfo() { return quota; }
  function quotaText() {
    if (!quota || !isFinite(Number(quota.left)) || !isFinite(Number(quota.limit))) return '';
    return '오늘 내장 AI ' + quota.left + '/' + quota.limit + '회 남음';
  }
  function engineLabel(engine) {
    if (engine === 'byo') return '내 Gemini API 키(BYO)';
    if (engine === 'proxy') return '내장 AI (키리스)';
    return '템플릿 엔진';
  }

  S.ai = {
    generate: generate,
    proxyGenerate: proxyGenerate,
    quotaInfo: quotaInfo,
    quotaText: quotaText,
    engineLabel: engineLabel,
    lastModel: function () { return lastModel; },
    getClientId: getClientId
  };
})();
