/* 쇼피메이트 AI v1.3.0 — 첫 화면 스플래시 인트로
   공식 로고 → 블루 1줄 → 볼드 2줄 → 서브 문구 순서로 페이드인/업 후
   3.5초 뒤 부드럽게 페이드아웃되어 메인 화면으로 자동 전환됩니다.
   (v1.3.0: 페이드인 1.1s 종료 후에도 충분히 읽히도록 2.5초 → 3.5초로 조정,
    하단 진행 바 애니메이션도 3.5s로 동기화)
   (v1.3.0: #login 해시로 진입하면 스플래시를 건너뛰고 로그인 화면을 바로 표시)
   · 매 로드 시 표시(대표님이 링크를 열 때마다 바로 확인 가능)
   · '건너뛰기' 버튼 · 인트로 영역 클릭/탭 · Esc 키로 즉시 닫기
   · prefers-reduced-motion: reduce 환경에서는 애니메이션 없이 3초 정적 표시 후 닫힘 */
(function () {
  'use strict';

  var AUTO_MS = 3500;      /* 자동 전환: 3.5초 후 페이드아웃 시작 (요구: 메인 첫 화면 3초 정도 노출) */
  var LEAVE_MS = 440;      /* 페이드아웃 길이 (CSS .splash transition 0.42s + 여유 20ms) */
  var REDUCE_MS = 3000;    /* 모션 최소화 환경: 애니메이션 없이 3초 정적 표시 후 닫힘 */

  var splash = document.getElementById('appSplash');
  if (!splash) return;

  /* v1.3.0 — #login 해시로 진입: 스플래시 없이 로그인 화면을 바로 보여준다 */
  if (location.hash === '#login') {
    splash.hidden = true;
    splash.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('splash-open');
    document.body.classList.remove('splash-open');
    window.SM_SPLASH = {
      dismiss: function () {},
      isDone: function () { return true; },
      autoMs: 0
    };
    try {
      window.dispatchEvent(new CustomEvent('sm:splashdone', { detail: { reason: 'hash-login' } }));
    } catch (err) { /* 구형 브라우저 무시 */ }
    return;
  }

  var skipBtn = document.getElementById('splashSkip');
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var timer = null;
  var leaveTimer = null;
  var done = false;

  function cleanup() {
    clearTimeout(timer);
    clearTimeout(leaveTimer);
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('splash-open');
    document.body.classList.remove('splash-open');
    splash.hidden = true;
    splash.setAttribute('aria-hidden', 'true');
  }

  function dismiss(reason) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    splash.classList.add('is-leaving');
    splash.setAttribute('aria-hidden', 'true');
    if (skipBtn) skipBtn.setAttribute('tabindex', '-1');
    leaveTimer = setTimeout(cleanup, reduce ? 0 : LEAVE_MS);
    try {
      window.dispatchEvent(new CustomEvent('sm:splashdone', { detail: { reason: reason || 'auto' } }));
    } catch (err) { /* 구형 브라우저 무시 */ }
  }

  function onKey(e) {
    if (e.key === 'Escape') dismiss('esc');
  }

  /* 인트로 영역 어디를 눌러도 즉시 메인으로 (건너뛰기 버튼 포함) */
  splash.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#splashSkip')) { dismiss('skip'); return; }
    dismiss('tap');
  });
  document.addEventListener('keydown', onKey);

  /* 스크롤 잠금 (혹시 body 클래스가 빠져 있어도 확실히) */
  document.documentElement.classList.add('splash-open');
  document.body.classList.add('splash-open');

  timer = setTimeout(function () { dismiss('auto'); }, reduce ? REDUCE_MS : AUTO_MS);

  /* 외부 제어·검증용 핸들 (QA 스크립트에서 상태 확인 가능) */
  window.SM_SPLASH = {
    dismiss: dismiss,
    isDone: function () { return done; },
    autoMs: reduce ? REDUCE_MS : AUTO_MS
  };
})();
