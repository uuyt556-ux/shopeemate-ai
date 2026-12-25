/* 쇼피메이트 AI v1.4.0 — 로그인 / 회원가입 화면
   · 이메일 회원가입·로그인은 서버(Cloudflare Worker + D1, SM_BILLING.serverSignup/serverLogin)로 처리
   · 서버에 연결할 수 없을 때만 localStorage 데모 계정으로 대체하고, 화면·토스트에 데모임을 명시
   · Google/카카오 버튼은 '데모 체험' 안내 모달 (실제 OAuth는 2단계 예정)
   · '#login' 해시로 바로 열기, 헤더 '로그인'·모바일 햄버거 메뉴에서 열기
   · 로그인 후 헤더에 프로필 배지 + 로그아웃 버튼 표시 (서버 로그인 / 데모 로그인 구분) */
(function () {
  'use strict';

  var S = window.SM || {};
  var AUTH_KEY = S.AUTH_KEY || 'shopeemate.auth.v1';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var $ = function (id) { return document.getElementById(id); };
  var store = load();

  /* ───────── 저장소 (localStorage · 데모 전용) ───────── */
  function load() {
    var base = { accounts: [], user: null };
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return base;
      var saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.accounts)) {
        base.accounts = saved.accounts.filter(function (a) {
          return a && typeof a.email === 'string' && typeof a.hash === 'string';
        }).map(function (a) {
          return { name: String(a.name || ''), email: String(a.email), hash: String(a.hash) };
        });
      }
      if (saved && saved.user && typeof saved.user.email === 'string') {
        base.user = {
          name: String(saved.user.name || ''),
          email: String(saved.user.email),
          via: String(saved.user.via || 'email'),
          at: String(saved.user.at || '')
        };
      }
      return base;
    } catch (e) { return base; }
  }
  function save() {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ }
  }

  /* 데모용 단방향 해시(FNV-1a) — 실제 보안 인증이 아님을 화면·안내에 명시 */
  function hashPw(pw) {
    var s = 'shopeemate-demo:' + String(pw);
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  function toast(msg, ms) {
    if (S.app && S.app.toast) { S.app.toast(msg, ms); return; }
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-show'); }, ms || 2800);
  }
  function openModal(id) {
    if (S.app && S.app.openModal) { S.app.openModal(id); return; }
    var m = $(id); if (!m) return;
    m.hidden = false; m.classList.add('is-open'); document.body.classList.add('modal-open');
  }
  function closeModal(id) {
    if (S.app && S.app.closeModal) { S.app.closeModal(id); return; }
    var m = $(id); if (!m) return;
    m.classList.remove('is-open'); m.hidden = true;
  }

  function initialOf(user) {
    var src = String((user && (user.name || user.email)) || '?').trim();
    return src ? src.charAt(0).toUpperCase() : '?';
  }

  /* ───────── 화면 상태 반영 (헤더·모바일 메뉴) ───────── */
  function renderAuthState() {
    var user = store.user;
    var on = !!(user && user.email);

    var loginBtn = $('navLoginBtn');
    var cta = $('navCta');
    var badge = $('navUser');
    var logoutBtn = $('navLogoutBtn');
    if (loginBtn) loginBtn.hidden = on;
    if (cta) cta.hidden = on;
    if (badge) badge.hidden = !on;
    if (logoutBtn) logoutBtn.hidden = !on;

    if (on) {
      var name = user.name || user.email;
      if ($('navUserName')) $('navUserName').textContent = name;
      if ($('navUserAvatar')) $('navUserAvatar').textContent = initialOf(user);
      if (badge) badge.setAttribute('title', user.email + (user.via === 'server' ? ' · 서버 로그인' : ' · 데모 로그인'));
    }

    var mLogin = $('btnMobileLogin');
    var mUser = $('btnMobileUser');
    var mLogout = $('btnMobileLogout');
    if (mLogin) mLogin.hidden = on;
    if (mUser) mUser.hidden = !on;
    if (mLogout) mLogout.hidden = !on;
    if (on) {
      if ($('mobileUserName')) $('mobileUserName').textContent = (user.name || user.email) + ' · ' + user.email;
      if ($('mobileUserAvatar')) $('mobileUserAvatar').textContent = initialOf(user);
      if ($('mobileUserSub')) $('mobileUserSub').textContent = user.via === 'server' ? '서버 회원 로그인' : '데모 로그인 · 브라우저 저장';
    }
    document.body.classList.toggle('is-authed', on);
  }

  /* ───────── 로그인 화면 열기/닫기 ───────── */
  function clearMessages() {
    ['loginError', 'signupError', 'resetError', 'resetOk'].forEach(function (id) {
      var el = $(id); if (el) { el.hidden = true; el.textContent = ''; }
    });
  }
  function showPane(name) {
    ['login', 'signup', 'reset'].forEach(function (k) {
      var p = $('authPane' + k.charAt(0).toUpperCase() + k.slice(1));
      if (p) p.hidden = k !== name;
    });
    clearMessages();
  }

  function openLogin(pushHash) {
    var v = $('loginView'); if (!v) return;
    if (window.SM_SPLASH && !window.SM_SPLASH.isDone()) {
      try { window.SM_SPLASH.dismiss('login'); } catch (e) { /* ignore */ }
    }
    var mn = $('mobileNav'); var mb = $('btnNavMenu');
    if (mn && !mn.hidden) {
      mn.hidden = true;
      if (mb) { mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-label', '메뉴 열기'); mb.textContent = '≡'; }
    }
    v.hidden = false;
    document.documentElement.classList.add('auth-open');
    document.body.classList.add('auth-open');
    if (pushHash !== false && location.hash !== '#login') {
      try { history.pushState({ login: true }, '', location.pathname + location.search + '#login'); }
      catch (e) { location.hash = '#login'; }
    }
    showPane('login');
    v.scrollTop = 0;
    /* 대화상자 컨테이너로 포커스 이동 (모바일 키보드가 화면을 가리지 않도록 입력란 자동 포커스는 하지 않음) */
    setTimeout(function () { try { v.focus({ preventScroll: true }); } catch (e) { try { v.focus(); } catch (e2) { /* ignore */ } } }, 30);
  }

  function closeLogin() {
    var v = $('loginView'); if (!v) return;
    v.hidden = true;
    document.documentElement.classList.remove('auth-open');
    document.body.classList.remove('auth-open');
    /* v1.3.0 — #login 해시로 진입한 경우에도 닫으면 스크롤 잠금·강제 표시를 풀어준다 */
    document.documentElement.classList.remove('auth-hash');
    if (location.hash === '#login') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    }
  }

  function goHome() {
    closeLogin();
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  /* ───────── 로그인 / 회원가입 / 재설정 ───────── */
  function showError(id, msg) {
    var el = $(id); if (!el) return;
    el.textContent = msg; el.hidden = false;
  }

  function signIn(user, message) {
    store.user = {
      name: user.name || '', email: user.email, via: user.via || 'email',
      at: new Date().toISOString()
    };
    save();
    renderAuthState();
    closeLogin();
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast(message, 3200);
  }

  function demoAccount(email) {
    for (var i = 0; i < store.accounts.length; i++) { if (store.accounts[i].email === email) return store.accounts[i]; }
    return null;
  }

  /* localStorage 데모 계정 로그인 (서버 연결 불가 또는 이전 데모 계정일 때만) */
  function demoLogin(email, pw, note) {
    var acc = demoAccount(email);
    if (!acc) { showError('loginError', '등록된 계정이 없습니다 — 회원가입으로 먼저 계정을 만들어 주세요.'); return false; }
    if (acc.hash !== hashPw(pw)) { showError('loginError', '비밀번호가 일치하지 않습니다.'); $('loginPassword').focus(); return false; }
    if (window.SM_BILLING && SM_BILLING.clearSessionLocal) SM_BILLING.clearSessionLocal();
    signIn({ name: acc.name, email: acc.email, via: 'demo' }, (note || '') + (acc.name || acc.email) + '님, 데모 계정으로 로그인되었습니다');
    return true;
  }

  var authBusy = false;
  function setAuthBusy(form, busy) {
    authBusy = !!busy;
    var btn = form ? form.querySelector('button[type="submit"]') : null;
    if (!btn) return;
    if (busy) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = '확인 중…'; }
    else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }

  function submitLogin(e) {
    e.preventDefault();
    if (authBusy) return;
    clearMessages();
    var form = e.currentTarget;
    var email = ($('loginEmail').value || '').trim().toLowerCase();
    var pw = $('loginPassword').value || '';
    if (!email) { showError('loginError', '이메일을 입력해 주세요.'); $('loginEmail').focus(); return; }
    if (!EMAIL_RE.test(email)) { showError('loginError', '올바른 이메일 형식으로 입력해 주세요.'); $('loginEmail').focus(); return; }
    if (!pw) { showError('loginError', '비밀번호를 입력해 주세요.'); $('loginPassword').focus(); return; }

    if (window.SM_BILLING && SM_BILLING.serverLogin) {
      setAuthBusy(form, true);
      SM_BILLING.serverLogin(email, pw).then(function (out) {
        setAuthBusy(form, false);
        var u = out.user || {};
        signIn({ name: u.name || '', email: u.email || email, via: 'server' }, (u.name || u.email || email) + '님, 로그인되었습니다');
      }).catch(function (err) {
        setAuthBusy(form, false);
        if (err && err.code === 'network_error') {
          /* 서버에 연결할 수 없을 때만 이 브라우저의 데모 계정으로 대체 */
          demoLogin(email, pw, '서버에 연결할 수 없어 ');
          return;
        }
        /* 서버 계정과 일치하지 않으면 이 브라우저의 이전 데모 계정인지 확인 */
        if (err && (err.code === 'invalid_credentials' || err.status === 401)) {
          var acc = demoAccount(email);
          if (acc && acc.hash === hashPw(pw)) { demoLogin(email, pw, ''); return; }
          showError('loginError', (err && err.message) || '이메일 또는 비밀번호가 일치하지 않습니다.');
          $('loginPassword').focus();
          return;
        }
        showError('loginError', (err && err.message) || '로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
      });
      return;
    }
    demoLogin(email, pw, '');
  }

  function submitSignup(e) {
    e.preventDefault();
    if (authBusy) return;
    clearMessages();
    var form = e.currentTarget;
    var name = ($('signupName').value || '').trim();
    var email = ($('signupEmail').value || '').trim().toLowerCase();
    var pw = $('signupPassword').value || '';
    var pw2 = $('signupPassword2').value || '';
    if (!name) { showError('signupError', '이름을 입력해 주세요.'); $('signupName').focus(); return; }
    if (!email) { showError('signupError', '이메일을 입력해 주세요.'); $('signupEmail').focus(); return; }
    if (!EMAIL_RE.test(email)) { showError('signupError', '올바른 이메일 형식으로 입력해 주세요.'); $('signupEmail').focus(); return; }
    if (pw.length < 8) { showError('signupError', '비밀번호는 8자 이상 입력해 주세요.'); $('signupPassword').focus(); return; }
    if (pw !== pw2) { showError('signupError', '비밀번호가 서로 일치하지 않습니다.'); $('signupPassword2').focus(); return; }

    if (window.SM_BILLING && SM_BILLING.serverSignup) {
      setAuthBusy(form, true);
      SM_BILLING.serverSignup(name, email, pw).then(function (out) {
        setAuthBusy(form, false);
        var u = out.user || {};
        signIn({ name: u.name || name, email: u.email || email, via: 'server' }, '회원가입 완료 — ' + (u.name || name) + '님, 서버 계정으로 로그인되었습니다');
      }).catch(function (err) {
        setAuthBusy(form, false);
        if (err && err.code === 'network_error') {
          /* 서버 연결 불가 시에만 데모 계정 생성 */
          for (var i = 0; i < store.accounts.length; i++) {
            if (store.accounts[i].email === email) { showError('signupError', '이미 가입된 데모 계정입니다 — 로그인하거나 다른 이메일을 사용해 주세요.'); return; }
          }
          var acc = { name: name, email: email, hash: hashPw(pw) };
          store.accounts.push(acc); save();
          if (window.SM_BILLING && SM_BILLING.clearSessionLocal) SM_BILLING.clearSessionLocal();
          signIn({ name: acc.name, email: acc.email, via: 'demo' }, '서버에 연결할 수 없어 데모 계정으로 생성했습니다 — ' + acc.name + '님, 환영합니다');
          return;
        }
        showError('signupError', (err && err.message) || '회원가입 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
      });
      return;
    }
    for (var i = 0; i < store.accounts.length; i++) {
      if (store.accounts[i].email === email) {
        showError('signupError', '이미 가입된 데모 계정입니다 — 로그인하거나 다른 이메일을 사용해 주세요.');
        return;
      }
    }
    var acc = { name: name, email: email, hash: hashPw(pw) };
    store.accounts.push(acc);
    save();
    signIn({ name: acc.name, email: acc.email, via: 'demo' }, '데모 계정 생성 완료 — ' + acc.name + '님, 환영합니다');
  }

  function submitReset(e) {
    e.preventDefault();
    clearMessages();
    var email = ($('resetEmail').value || '').trim().toLowerCase();
    if (!email) { showError('resetError', '이메일을 입력해 주세요.'); $('resetEmail').focus(); return; }
    if (!EMAIL_RE.test(email)) { showError('resetError', '올바른 이메일 형식으로 입력해 주세요.'); $('resetEmail').focus(); return; }
    var ok = $('resetOk');
    if (ok) {
      ok.textContent = '데모 화면에서는 재설정 메일이 실제로 발송되지 않습니다. 실제 인증·메일 발송은 서버 연동 후 활성화됩니다.';
      ok.hidden = false;
    }
    toast('데모 화면에서는 재설정 메일이 실제로 발송되지 않습니다 (실제 인증은 2단계 예정)', 3600);
  }

  /* ───────── 소셜 로그인 → 데모 안내 모달 ───────── */
  var pendingSocial = 'google';

  function openSocialDemo(via) {
    pendingSocial = via;
    var label = via === 'kakao' ? '카카오' : 'Google';
    var viaEl = $('authDemoVia');
    if (viaEl) viaEl.textContent = label;
    var msg = $('authDemoMsg');
    if (msg) {
      msg.textContent = '데모 화면입니다 — 실제 Google/카카오 소셜 로그인(OAuth)은 2단계 예정입니다. 지금 데모 체험으로 바로 시작할까요?';
    }
    openModal('modalAuthDemo');
  }

  function startDemoFromModal() {
    closeModal('modalAuthDemo');
    var via = pendingSocial;
    var label = via === 'kakao' ? '카카오' : 'Google';
    /* 데모 체험은 브라우저 로컬 전용 — 서버 회원 세션이 있으면 해제한다 */
    if (window.SM_BILLING && SM_BILLING.clearSessionLocal) SM_BILLING.clearSessionLocal();
    signIn(
      { name: '데모 체험', email: 'demo@shopeemate.ai', via: 'demo' },
      '데모 체험으로 로그인했습니다 (' + label + ' 실제 인증 아님 · 유료 결제·구독은 서버 회원 로그인 필요)'
    );
  }

  /* 서버 세션 → 헤더 상태 반영 (billing.js 가 세션 검증·로그인 후 호출) */
  function syncServerUser(user) {
    if (user) {
      store.user = { name: user.name || '', email: user.email, via: 'server', at: new Date().toISOString() };
      save(); renderAuthState();
    } else if (store.user && store.user.via === 'server') {
      store.user = null; save(); renderAuthState();
    }
  }

  function logout() {
    var wasServer = !!(store.user && store.user.via === 'server');
    if (wasServer && window.SM_BILLING && SM_BILLING.serverLogout) {
      SM_BILLING.serverLogout().catch(function () {});
    } else if (window.SM_BILLING && SM_BILLING.clearSessionLocal) {
      SM_BILLING.clearSessionLocal();
    }
    store.user = null; save(); renderAuthState();
    var mn = $('mobileNav'); var mb = $('btnNavMenu');
    if (mn && !mn.hidden) {
      mn.hidden = true;
      if (mb) { mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-label', '메뉴 열기'); mb.textContent = '≡'; }
    }
    toast('로그아웃되었습니다');
  }

  /* ───────── 초기화 ───────── */
  function init() {
    /* 새로고침 후에도 서버 회원 세션이 있으면 헤더에 즉시 표시 */
    var bs = (window.SM_BILLING && SM_BILLING.getSession) ? SM_BILLING.getSession() : null;
    if (bs && bs.user && !store.user) {
      store.user = { name: bs.user.name || '', email: bs.user.email, via: 'server', at: new Date().toISOString() };
      save();
    } else if (store.user && store.user.via === 'server' && !bs) {
      store.user = null; save();
    }
    renderAuthState();

    var navLogin = $('navLoginBtn');
    if (navLogin) navLogin.addEventListener('click', function () { openLogin(true); });
    var mLogin = $('btnMobileLogin');
    if (mLogin) mLogin.addEventListener('click', function () { openLogin(true); });
    var mLogout = $('btnMobileLogout');
    if (mLogout) mLogout.addEventListener('click', logout);
    var logoutBtn = $('navLogoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    var home = $('btnAuthHome');
    if (home) home.addEventListener('click', function (e) { e.preventDefault(); goHome(); });

    var fLogin = $('formLogin');
    if (fLogin) fLogin.addEventListener('submit', submitLogin);
    var fSignup = $('formSignup');
    if (fSignup) fSignup.addEventListener('submit', submitSignup);
    var fReset = $('formReset');
    if (fReset) fReset.addEventListener('submit', submitReset);

    var goSignup = $('btnGoSignup');
    if (goSignup) goSignup.addEventListener('click', function () { showPane('signup'); var n = $('signupName'); if (n && window.matchMedia('(min-width: 721px)').matches) n.focus(); });
    var goReset = $('btnGoReset');
    if (goReset) goReset.addEventListener('click', function () { showPane('reset'); var re = $('resetEmail'); if (re && window.matchMedia('(min-width: 721px)').matches) re.focus(); });
    var goLogin1 = $('btnGoLogin');
    if (goLogin1) goLogin1.addEventListener('click', function () { showPane('login'); });
    var goLogin2 = $('btnGoLogin2');
    if (goLogin2) goLogin2.addEventListener('click', function () { showPane('login'); });

    var google = $('btnGoogleLogin');
    if (google) google.addEventListener('click', function () { openSocialDemo('google'); });
    var kakao = $('btnKakaoLogin');
    if (kakao) kakao.addEventListener('click', function () { openSocialDemo('kakao'); });
    var demoStart = $('btnAuthDemoStart');
    if (demoStart) demoStart.addEventListener('click', startDemoFromModal);

    /* 비밀번호 보기/숨기기 토글 */
    Array.prototype.forEach.call(document.querySelectorAll('[data-pw-toggle]'), function (btn) {
      btn.addEventListener('click', function () {
        var input = $(btn.getAttribute('data-pw-toggle'));
        if (!input) return;
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
      });
    });

    /* 입력 시 이전 오류 메시지 숨김 */
    Array.prototype.forEach.call(document.querySelectorAll('.auth-field input'), function (inp) {
      inp.addEventListener('input', function () {
        var form = inp.closest('.auth-pane');
        if (!form) return;
        Array.prototype.forEach.call(form.querySelectorAll('.auth-error'), function (el) { el.hidden = true; });
      });
    });

    /* #login 해시 라우팅 */
    if (location.hash === '#login') openLogin(false);
    window.addEventListener('hashchange', function () {
      if (location.hash === '#login') openLogin(false);
      else if ($('loginView') && !$('loginView').hidden) closeLogin();
    });

    /* Esc 로그인 화면 닫기 (모달이 열려 있을 때는 기존 모달 Esc 우선) */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.modal.is-open')) return;
      var v = $('loginView');
      if (v && !v.hidden) goHome();
    });
  }

  window.SM_AUTH = {
    open: openLogin,
    close: closeLogin,
    logout: logout,
    syncServerUser: syncServerUser,
    getUser: function () { return store.user; },
    isOpen: function () { var v = $('loginView'); return !!(v && !v.hidden); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
