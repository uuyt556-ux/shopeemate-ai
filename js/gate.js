/* 쇼피메이트 AI v1.5.0g — 작업 공간 접근 잠금 게이트 (클라이언트 측 SHA-256 해시 게이트)
   · 공개 유지: 헤더·히어로·요금제·결제/제공/환불 공시·FAQ·법적 모달 4종·푸터 사업자정보
   · 잠금 대상: #wsLockWrap (탭바 + 작업 패널 6종 전체)
   · 평문 비밀번호는 코드·저장소 어디에도 두지 않는다. 입력값은 SALT + ":" + 입력값의
     SHA-256 해시(소문자 hex)를 Web Crypto(crypto.subtle.digest)로 계산해 상수 시간 비교만 한다.
   · 해제 토큰은 해시값 자체를 sessionStorage(기본) 또는 localStorage('이 브라우저에서 기억하기')에
     shopeemate_gate_v1 키로 보관한다. 입력한 비밀번호 원문은 저장하지 않는다.
   · 참고: 이 게이트는 화면 접근 제한용 클라이언트 측 장치이며, 서버 인증(회원가입·결제 검증)과는
     역할이 다르다. 실제 과금·권한 확인은 서버(shopeemate-billing Worker)가 담당한다. */
(function () {
  'use strict';

  var ACCESS_SALT = '8cdefc16e75cae0fa2b5ba2876e797a3';
  var ACCESS_HASH = '9440908d63ef2e80103fc90a61e37719e780f009767624b2e46707cdac9a6b24';
  var STORE_KEY = 'shopeemate_gate_v1';
  var MAX_FAILS = 5;
  var COOLDOWN_MS = 10000;

  var gate = document.getElementById('wsGate');
  var wrap = document.getElementById('wsLockWrap');
  var card = document.getElementById('wsGateCard');
  var form = document.getElementById('wsGateForm');
  var input = document.getElementById('wsGateInput');
  var submitBtn = document.getElementById('wsGateSubmit');
  var remember = document.getElementById('wsGateRemember');
  var msgEl = document.getElementById('wsGateMsg');
  var relockBtn = document.getElementById('btnRelock');

  var unlocked = false;
  var busy = false;
  var fails = 0;
  var cooldownUntil = 0;
  var cooldownTimer = null;

  /* ───────── 해시 유틸 ───────── */
  function toHex(buf) {
    var bytes = new Uint8Array(buf);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }
  function sHa256Hex(text) {
    if (!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest)) {
      return Promise.reject(new Error('crypto.subtle_unavailable'));
    }
    var data = new TextEncoder().encode(String(text));
    return window.crypto.subtle.digest('SHA-256', data).then(toHex);
  }
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= (a.charCodeAt(i) ^ b.charCodeAt(i));
    return diff === 0;
  }
  /* 임의 솔트/해시로도 같은 방식으로 검증 (단위 테스트·재사용용) */
  function verifyWith(salt, expectedHex, rawInput) {
    if (typeof rawInput !== 'string' || rawInput.length === 0) return Promise.resolve(false);
    return sHa256Hex(String(salt) + ':' + rawInput).then(function (hex) {
      return safeEqual(hex, String(expectedHex || '').toLowerCase());
    });
  }
  function verify(rawInput) {
    return verifyWith(ACCESS_SALT, ACCESS_HASH, rawInput);
  }

  /* ───────── 저장소 ───────── */
  function readStored() {
    try { if (window.sessionStorage.getItem(STORE_KEY) === ACCESS_HASH) return 'session'; } catch (e) { /* ignore */ }
    try { if (window.localStorage.getItem(STORE_KEY) === ACCESS_HASH) return 'local'; } catch (e) { /* ignore */ }
    return null;
  }
  function writeStored(kind) {
    try { window.sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    if (kind === 'local') { try { window.localStorage.setItem(STORE_KEY, ACCESS_HASH); } catch (e) { /* ignore */ } }
    else if (kind === 'session') { try { window.sessionStorage.setItem(STORE_KEY, ACCESS_HASH); } catch (e) { /* ignore */ } }
  }
  function clearStored() {
    try { window.sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }

  /* ───────── UI ───────── */
  function setMsg(text, kind) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.className = 'ws-gate-msg' + (text ? (' is-show' + (kind === 'error' ? ' is-error' : kind === 'info' ? ' is-info' : '')) : '');
  }
  function shake() {
    if (!card || !card.classList) return;
    card.classList.remove('is-shake');
    void card.offsetWidth;
    card.classList.add('is-shake');
  }
  function toast(text) {
    try {
      if (window.SM && window.SM.app && typeof window.SM.app.toast === 'function') { window.SM.app.toast(text, 2600); return; }
    } catch (e) { /* ignore */ }
  }
  function applyState() {
    if (gate) { gate.hidden = !!unlocked; gate.setAttribute('aria-hidden', unlocked ? 'true' : 'false'); }
    if (wrap) wrap.hidden = !unlocked;
    document.documentElement.classList.toggle('sm-ws-unlocked', !!unlocked);
    document.documentElement.classList.toggle('sm-ws-locked', !unlocked);
  }
  function scrollToWorkspace() {
    var ws = document.getElementById('workspace');
    if (ws && ws.scrollIntoView) ws.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ───────── 쿨다운 ───────── */
  function cooldownRemaining() {
    return Math.max(0, cooldownUntil - Date.now());
  }
  function setFormDisabled(disabled) {
    if (input) input.disabled = !!disabled;
    if (submitBtn) submitBtn.disabled = !!disabled;
  }
  function startCooldown() {
    cooldownUntil = Date.now() + COOLDOWN_MS;
    setFormDisabled(true);
    if (cooldownTimer) clearInterval(cooldownTimer);
    var tick = function () {
      var left = cooldownRemaining();
      if (left <= 0) {
        clearInterval(cooldownTimer); cooldownTimer = null;
        cooldownUntil = 0; fails = 0;
        setFormDisabled(false);
        setMsg('', 'info');
        if (input) input.focus();
        return;
      }
      setMsg('연속 ' + MAX_FAILS + '회 실패로 잠시 입력이 제한됩니다. ' + Math.ceil(left / 1000) + '초 후 다시 시도할 수 있습니다.', 'error');
    };
    tick();
    cooldownTimer = setInterval(tick, 250);
  }
  function resetCooldown() {
    if (cooldownTimer) { clearInterval(cooldownTimer); cooldownTimer = null; }
    cooldownUntil = 0; fails = 0;
    setFormDisabled(false);
  }

  /* ───────── 상태 전환 ───────── */
  function unlock(kind, opts) {
    resetCooldown();
    unlocked = true;
    writeStored(kind || 'session');
    setMsg('', 'info');
    if (input) input.value = '';
    applyState();
    if (opts && opts.notify) toast('🔓 작업 공간 잠금이 해제되었습니다');
  }
  function lock(opts) {
    resetCooldown();
    unlocked = false;
    clearStored();
    if (input) input.value = '';
    setMsg('', 'info');
    if (remember) remember.checked = false;
    applyState();
    if (opts && opts.notify) toast('🔒 작업 공간을 다시 잠갔습니다');
    if (opts && opts.scroll) scrollToWorkspace();
  }
  /* 잠긴 상태에서 작업 탭·도구로 진입하려 할 때 (app.js switchTab에서 호출) */
  function blocked() {
    if (unlocked) return;
    applyState();
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (input && !input.disabled) input.focus();
    shake();
    toast('🔒 작업 공간은 비밀번호 입력 후 열립니다');
  }

  /* ───────── 제출 ───────── */
  function handleSubmit(e) {
    if (e) e.preventDefault();
    if (unlocked || busy) return;
    if (cooldownRemaining() > 0) { startCooldown(); return; }
    var val = input ? input.value : '';
    if (!val || !val.length) {
      setMsg('비밀번호를 입력해 주세요.', 'error');
      shake();
      if (input) input.focus();
      return;
    }
    busy = true;
    setFormDisabled(true);
    verify(val).then(function (ok) {
      busy = false;
      if (ok) {
        unlock(remember && remember.checked ? 'local' : 'session', { notify: true });
        scrollToWorkspace();
        return;
      }
      fails += 1;
      if (fails >= MAX_FAILS) {
        fails = 0;
        startCooldown();
        shake();
        return;
      }
      setFormDisabled(false);
      setMsg('비밀번호가 일치하지 않습니다. 다시 확인해 주세요.', 'error');
      shake();
      if (input) { input.select(); input.focus(); }
    }).catch(function (err) {
      busy = false;
      setFormDisabled(false);
      if (err && err.message === 'crypto.subtle_unavailable') {
        setMsg('이 브라우저에서는 보안 해시 검증(crypto.subtle)을 사용할 수 없습니다. 최신 브라우저에서 HTTPS 주소로 접속해 주세요.', 'error');
      } else {
        setMsg('확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', 'error');
      }
    });
  }

  /* ───────── 바인딩 ───────── */
  if (form) form.addEventListener('submit', handleSubmit);
  if (input) input.addEventListener('input', function () {
    if (cooldownRemaining() > 0) return;
    if (msgEl && msgEl.textContent) setMsg('', 'info');
  });
  if (relockBtn) relockBtn.addEventListener('click', function () { lock({ notify: true, scroll: true }); });

  /* 초기 상태: 저장된 해제 토큰이 있으면 열고, 없으면 잠근다 */
  unlocked = !!readStored();
  applyState();

  window.SM_GATE = {
    VERSION: '1.5.0g',
    STORE_KEY: STORE_KEY,
    isUnlocked: function () { return !!unlocked; },
    unlock: function (kind) { unlock(kind || 'session'); },
    lock: function () { lock(); },
    blocked: blocked,
    verify: verify,
    verifyWith: verifyWith,
    sha256Hex: sHa256Hex,
    getState: function () {
      return { unlocked: !!unlocked, fails: fails, cooldownRemainingMs: cooldownRemaining(), busy: busy, stored: readStored() };
    }
  };
})();
