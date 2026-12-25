/* 쇼피메이트 AI v1.3.0 — 실시간 환율 (open.er-api.com · KRW 기준)
 * - 8개국 통화(SGD·MYR·PHP·VND·THB·TWD·BRL·MXN)를 1현지통화 = X KRW 로 환산해 제공
 * - localStorage 6시간 캐시(SM.FX_KEY) → 앱이 켜질 때 캐시 즉시 반영, 오래됐으면 백그라운드 갱신
 * - 실패(네트워크·타임아웃·형식 오류) 시 저장된 실시간 환율 → 없으면 내장 기본 환율(2026-12-23)로 폴백
 * - 화면 갱신은 window 이벤트 'sm:fxchange' 로 알린다 (app.js 가 받아 배지·설정에 반영) */
(function () {
  'use strict';
  const S = window.SM;
  const CFG = S.FX_CONFIG;

  let cache = null;      // { base, rates:{SG:1027.75,...}, fetchedAt, lastUpdateUtc, source }
  let status = 'idle';   // idle | loading | live | cached | stale | fallback
  let error = '';
  let inflight = null;

  function readCache() {
    try {
      const raw = localStorage.getItem(S.FX_KEY);
      if (!raw) return null;
      const c = JSON.parse(raw);
      if (!c || typeof c !== 'object' || !c.rates || typeof c.rates !== 'object' || !c.fetchedAt) return null;
      const rates = {};
      S.COUNTRIES.forEach(co => {
        const v = Number(c.rates[co.code]);
        if (isFinite(v) && v > 0) rates[co.code] = v;
      });
      if (Object.keys(rates).length !== S.COUNTRIES.length) return null;
      return { base: c.base || 'KRW', rates, fetchedAt: c.fetchedAt, lastUpdateUtc: c.lastUpdateUtc || '', source: c.source || CFG.source };
    } catch (e) { return null; }
  }
  function writeCache(c) {
    try { localStorage.setItem(S.FX_KEY, JSON.stringify(c)); } catch (e) { /* 저장 공간 부족 등 무시 */ }
  }
  function isFresh(c) {
    if (!c || !c.fetchedAt) return false;
    const t = new Date(c.fetchedAt).getTime();
    return isFinite(t) && (Date.now() - t) < CFG.ttlMs;
  }
  function roundRate(v) {
    const n = Number(v);
    if (!isFinite(n) || n <= 0) return null;
    const d = n >= 100 ? 2 : (n >= 1 ? 3 : 5);
    return Number(n.toFixed(d));
  }
  function fmtKst(iso) {
    try {
      const d = new Date(iso);
      if (!isFinite(d.getTime())) return '';
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
      }).format(d);
    } catch (e) { return ''; }
  }

  async function fetchLive() {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) { /* ignore */ } }, CFG.timeoutMs);
    let res, txt;
    try {
      const init = { method: 'GET', cache: 'no-store' };
      if (ctrl) init.signal = ctrl.signal;
      res = await fetch(CFG.url, init);
      txt = await res.text();
    } catch (e) {
      clearTimeout(timer);
      const aborted = e && (e.name === 'AbortError' || /abort/i.test(String(e.message || '')));
      throw new Error(aborted ? '시간 초과 (' + Math.round(CFG.timeoutMs / 1000) + '초)' : '네트워크 오류');
    }
    clearTimeout(timer);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let data;
    try { data = JSON.parse(txt); } catch (e) { throw new Error('응답 형식 오류'); }
    if (!data || data.result !== 'success' || !data.rates) throw new Error('환율 응답 오류');
    const rates = {};
    S.COUNTRIES.forEach(function (c) {
      const r = Number(data.rates[c.currency]);
      const krw = roundRate(r > 0 ? 1 / r : NaN);
      if (!krw) throw new Error(c.currency + ' 환율 없음');
      rates[c.code] = krw;
    });
    return {
      base: data.base_code || 'KRW',
      rates: rates,
      lastUpdateUtc: data.time_last_update_utc || '',
      nextUpdateUtc: data.time_next_update_utc || '',
      fetchedAt: new Date().toISOString(),
      source: CFG.source
    };
  }

  function describe() {
    const src = CFG.source;
    if (status === 'loading') return '실시간 환율을 불러오는 중…';
    if (status === 'live') return '실시간 환율 · ' + src + ' · ' + fmtKst(cache.fetchedAt) + ' 갱신';
    if (status === 'cached') return '실시간 환율(캐시) · ' + src + ' · ' + fmtKst(cache.fetchedAt) + ' 갱신';
    if (status === 'stale') return '저장된 실시간 환율 사용 중 · 갱신 실패(' + error + ') · ' + fmtKst(cache.fetchedAt) + ' 기준';
    if (status === 'fallback') return '기본 환율 사용 중 · 실시간 갱신 실패(' + error + ') · ' + CFG.fallbackAsOf + ' 기준';
    return '환율 확인 중…';
  }
  function info() {
    return {
      status: status,
      live: status === 'live' || status === 'cached' || status === 'stale',
      hasCache: !!cache,
      error: error,
      text: describe(),
      cache: cache,
      fetchedAt: cache ? cache.fetchedAt : '',
      source: cache ? cache.source : CFG.source
    };
  }
  function emit() {
    try { window.dispatchEvent(new CustomEvent('sm:fxchange', { detail: info() })); } catch (e) { /* ignore */ }
  }

  function refresh(force) {
    if (!force && cache && isFresh(cache)) {
      status = 'cached'; error = ''; emit();
      return Promise.resolve(info());
    }
    if (inflight) return inflight;
    status = 'loading'; emit();
    inflight = fetchLive().then(function (c) {
      cache = c; writeCache(c); status = 'live'; error = ''; inflight = null; emit();
      return info();
    }).catch(function (e) {
      error = (e && e.message) ? e.message : String(e);
      status = cache ? 'stale' : 'fallback';
      inflight = null; emit();
      return info();
    });
    return inflight;
  }

  /* 앱 시작: 캐시가 있으면 즉시 사용(오래됐으면 갱신 시도), 없으면 실시간 호출 */
  function init() {
    cache = readCache();
    if (cache && isFresh(cache)) { status = 'cached'; emit(); return Promise.resolve(info()); }
    if (cache) { status = 'stale'; error = ''; emit(); }
    return refresh(true);
  }

  function baseText() {
    if (cache) return '환율 기준 ' + fmtKst(cache.fetchedAt) + ' (' + CFG.source + ')';
    return '기본 환율 기준 ' + CFG.fallbackAsOf;
  }

  S.fx = {
    init: init,
    refresh: refresh,
    info: info,
    baseText: baseText,
    cachedRates: function () { return cache ? Object.assign({}, cache.rates) : null; },
    fmtKst: fmtKst
  };
})();
