/* 쇼피메이트 AI v1.3.0 — 상용 편의 기능
 *  · 법적 모달 4종(이용약관·개인정보처리방침·환불규정·고객센터/FAQ) 열기 (data-open-modal 공용)
 *  · 첫 방문 3단계 빠른 시작 가이드 (스플래시 종료 후 1회 표시 · 다시 보지 않기 · 다시 보기)
 *  · 데이터 백업(JSON) / 복원(JSON) / 초기화 — Gemini API 키는 백업에서 제외 */
(function () {
  'use strict';
  const S = window.SM;
  const $ = (id) => document.getElementById(id);

  /* 백업 대상: localStorage 의 shopeemate.* 키 (Gemini 키는 보안상 제외) */
  const BACKUP_KEYS = [
    ['settings', S.SETTINGS_KEY], ['inputs', S.INPUTS_KEY], ['ops', S.OPS_KEY], ['billing', S.BILLING_KEY],
    ['auth', S.AUTH_KEY], ['fx', S.FX_KEY], ['onboarding', S.ONBOARD_KEY], ['clientId', S.CLIENT_KEY],
    ['templates', S.TEMPLATE_KEY] /* v1.5.0 — AI 현지화 설명 템플릿 */
  ];
  let confirmCb = null;

  function toast(msg, ms) { if (S.app && S.app.toast) S.app.toast(msg, ms); }
  function openModal(id) {
    if (S.app && S.app.openModal) { S.app.openModal(id); return; }
    const m = $(id); if (!m) return;
    m.hidden = false; m.classList.add('is-open'); document.body.classList.add('modal-open');
  }
  function closeModal(id) { if (S.app && S.app.closeModal) S.app.closeModal(id); }

  /* ───────── 법적 모달 공용 열기 ───────── */
  function bindLegalButtons() {
    document.addEventListener('click', function (e) {
      const b = e.target.closest('[data-open-modal]');
      if (!b) return;
      e.preventDefault();
      openModal(b.getAttribute('data-open-modal'));
    });
  }

  /* ───────── 공용 확인 모달 ───────── */
  function showConfirm(opts) {
    const t = $('confirmTitle'), sub = $('confirmSub'), body = $('confirmBody'), ok = $('confirmOk');
    if (!t || !body || !ok) {
      if (window.confirm(opts.body || opts.title) && opts.onOk) opts.onOk();
      return;
    }
    t.textContent = opts.title || '확인';
    if (sub) { sub.hidden = !opts.sub; sub.textContent = opts.sub || ''; }
    body.textContent = opts.body || '';
    ok.textContent = opts.okLabel || '확인';
    ok.className = 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary');
    confirmCb = opts.onOk || null;
    openModal('modalConfirm');
  }
  function bindConfirm() {
    const ok = $('confirmOk');
    if (ok) ok.addEventListener('click', function () {
      const cb = confirmCb; confirmCb = null;
      closeModal('modalConfirm');
      if (cb) setTimeout(cb, 140);
    });
  }

  /* ───────── 첫 방문 3단계 가이드 ───────── */
  function onboardSeen() {
    try {
      const raw = localStorage.getItem(S.ONBOARD_KEY);
      if (!raw) return false;
      const o = JSON.parse(raw);
      return !!(o && o.done);
    } catch (e) { return false; }
  }
  function setOnboardDone() {
    try { localStorage.setItem(S.ONBOARD_KEY, JSON.stringify({ done: true, at: new Date().toISOString() })); } catch (e) { /* ignore */ }
  }
  function openOnboarding() { openModal('modalOnboarding'); }
  function bindOnboarding() {
    const never = $('btnOnboardNever');
    if (never) never.addEventListener('click', function () {
      setOnboardDone(); closeModal('modalOnboarding');
      toast('빠른 시작 가이드를 다시 보지 않습니다 — 푸터의 「3단계 빠른 시작 가이드」에서 언제든 다시 볼 수 있어요', 3400);
    });
    const start = $('btnOnboardStart');
    if (start) start.addEventListener('click', function () {
      setOnboardDone(); closeModal('modalOnboarding');
      if (S.app && S.app.switchTab) S.app.switchTab('margin');
      const w = $('workspace'); if (w && w.scrollIntoView) w.scrollIntoView({ behavior: 'smooth' });
      toast('1단계부터 시작해 보세요 — 상품 정보를 입력하면 8개국 마진이 바로 계산됩니다', 3200);
    });
    document.addEventListener('click', function (e) {
      const go = e.target.closest('[data-onboard-go]');
      if (!go) return;
      setOnboardDone(); closeModal('modalOnboarding');
      const tab = go.getAttribute('data-onboard-go');
      if (S.app && S.app.switchTab) S.app.switchTab(tab);
      const w = $('workspace'); if (w && w.scrollIntoView) w.scrollIntoView({ behavior: 'smooth' });
    });
    ['btnGuideAgain', 'btnFooterGuide', 'btnHelpGuide'].forEach(function (id) {
      const b = $(id);
      if (b) b.addEventListener('click', function () { closeModal('modalHelp'); openOnboarding(); });
    });
    /* 스플래시가 끝난 뒤 첫 방문이면 자동 표시 (#login 진입 제외) */
    window.addEventListener('sm:splashdone', function (e) {
      const reason = e && e.detail && e.detail.reason;
      if (reason === 'hash-login') return;
      if (location.hash === '#login') return;
      if (onboardSeen()) return;
      setTimeout(function () {
        if (document.querySelector('.modal.is-open')) return;
        if (window.SM_AUTH && window.SM_AUTH.isOpen && window.SM_AUTH.isOpen()) return;
        openOnboarding();
      }, 420);
    });
  }

  /* ───────── 데이터 백업 · 복원 · 초기화 ───────── */
  function collectData() {
    const data = {};
    BACKUP_KEYS.forEach(function (pair) {
      try {
        const raw = localStorage.getItem(pair[1]);
        if (raw === null) return;
        try { data[pair[0]] = JSON.parse(raw); } catch (e) { data[pair[0]] = raw; }
      } catch (e) { /* ignore */ }
    });
    return data;
  }
  function lastBackupText() {
    try {
      const raw = localStorage.getItem(S.LAST_BACKUP_KEY);
      if (!raw) return '마지막 백업: 없음';
      const o = JSON.parse(raw);
      return '마지막 백업: ' + (o.at ? new Date(o.at).toLocaleString('ko-KR') : '알 수 없음');
    } catch (e) { return '마지막 백업: 없음'; }
  }
  function renderBackupState() {
    const el = $('backupState');
    if (el) el.textContent = lastBackupText() + ' · Gemini API 키는 백업에 포함되지 않습니다';
  }
  function backupJson() {
    const payload = {
      app: 'shopeemate-ai', version: S.VERSION, exportedAt: new Date().toISOString(),
      note: '쇼피메이트 AI 작업 데이터 백업 · Gemini API 키는 보안상 포함되지 않습니다.',
      data: collectData()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const filename = 'shopeemate-backup-v' + S.VERSION + '-' + stamp + '.json';
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1800);
    try { localStorage.setItem(S.LAST_BACKUP_KEY, JSON.stringify({ at: new Date().toISOString() })); } catch (e) { /* ignore */ }
    renderBackupState();
    const n = Object.keys(payload.data).length;
    toast('데이터를 JSON으로 백업했습니다 — ' + filename + ' (' + n + '개 항목)', 3600);
    return payload;
  }
  function restoreFromObject(obj) {
    if (!obj || obj.app !== 'shopeemate-ai' || !obj.data || typeof obj.data !== 'object') {
      throw new Error('쇼피메이트 AI 백업 파일이 아닙니다 (app·data 항목 확인 실패)');
    }
    let n = 0;
    BACKUP_KEYS.forEach(function (pair) {
      const v = obj.data[pair[0]];
      if (v === undefined) return;
      localStorage.setItem(pair[1], typeof v === 'string' ? v : JSON.stringify(v));
      n++;
    });
    return n;
  }
  function bindBackup() {
    const btnBackup = $('btnBackupJson');
    if (btnBackup) btnBackup.addEventListener('click', function () { try { backupJson(); } catch (e) { toast('백업에 실패했습니다: ' + (e && e.message ? e.message : e), 3600); } });

    const restoreInput = $('restoreFile');
    if (restoreInput) restoreInput.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const fr = new FileReader();
      fr.onload = function () {
        let obj;
        try { obj = JSON.parse(String(fr.result || '')); }
        catch (err) { toast('백업 파일을 읽지 못했습니다 — 올바른 JSON 파일이 아닙니다', 3600); return; }
        if (!obj || obj.app !== 'shopeemate-ai' || !obj.data) {
          toast('쇼피메이트 AI 백업 파일이 아닙니다 (app: shopeemate-ai 확인 실패)', 3800); return;
        }
        const keys = Object.keys(obj.data).filter(function (k) { return BACKUP_KEYS.some(function (p) { return p[0] === k; }); });
        if (!keys.length) { toast('백업 파일에 복원할 데이터가 없습니다', 3400); return; }
        const exportAt = obj.exportedAt ? new Date(obj.exportedAt).toLocaleString('ko-KR') : '시각 정보 없음';
        showConfirm({
          title: '⬆ 데이터 복원',
          sub: file.name + ' · ' + exportAt + ' 백업' + (obj.version ? ' · v' + obj.version : ''),
          body: '이 브라우저의 쇼피메이트 데이터 ' + keys.length + '개 항목(' + keys.join(', ') + ')을 백업 파일 내용으로 덮어씁니다. 복원 후 화면이 새로고침됩니다. 계속할까요?',
          okLabel: '복원하기',
          onOk: function () {
            try {
              const n = restoreFromObject(obj);
              toast('데이터 ' + n + '개 항목을 복원했습니다 — 화면을 새로고침합니다', 2200);
              setTimeout(function () { location.reload(); }, 700);
            } catch (err) {
              toast('복원에 실패했습니다: ' + (err && err.message ? err.message : err), 3600);
            }
          }
        });
      };
      fr.readAsText(file, 'utf-8');
    });

    const btnReset = $('btnResetData');
    if (btnReset) btnReset.addEventListener('click', function () {
      showConfirm({
        title: '🗑 데이터 초기화',
        sub: '되돌릴 수 없습니다',
        body: '이 브라우저에 저장된 쇼피메이트 AI 데이터(설정·입력값·매입가·캠페인·부스팅·플래시딜·데모 계정·환율 캐시·Gemini 키·온보딩 상태)를 모두 삭제하고 초기 상태로 되돌립니다. 먼저 「데이터 백업(JSON)」을 받아 두는 것을 권장합니다.',
        okLabel: '모두 삭제하고 초기화',
        danger: true,
        onOk: function () {
          try {
            const del = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.indexOf('shopeemate.') === 0) del.push(k);
            }
            del.forEach(function (k) { localStorage.removeItem(k); });
            toast('데이터를 초기화했습니다 — 화면을 새로고침합니다', 2200);
            setTimeout(function () { location.reload(); }, 700);
          } catch (err) {
            toast('초기화에 실패했습니다: ' + (err && err.message ? err.message : err), 3600);
          }
        }
      });
    });

    renderBackupState();
  }

  function bindHelp() {
    const copyBtn = $('btnHelpCopyEmail');
    if (copyBtn) copyBtn.addEventListener('click', async function () {
      const ok = (S.app && S.app.copyText) ? await S.app.copyText('uuyt556@gmail.com') : false;
      toast(ok ? '문의 이메일 uuyt556@gmail.com 을 복사했습니다 ✓' : '문의 이메일: uuyt556@gmail.com', 3200);
    });
  }

  function init() {
    bindLegalButtons();
    bindConfirm();
    bindOnboarding();
    bindBackup();
    bindHelp();
  }

  S.extras = {
    init: init,
    openOnboarding: openOnboarding,
    backupJson: backupJson,
    showConfirm: showConfirm,
    onboardSeen: onboardSeen
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
