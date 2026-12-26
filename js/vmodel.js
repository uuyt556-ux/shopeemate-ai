/* 쇼피메이트 AI v1.4.2 — 가상 모델 컷 (초상권 0원 · AI 생성 가상 모델)
 * - assets/models/manifest.json 의 핫스팟 좌표(1024 기준 → 1080 렌더 ×1.0547)에
 *   업로드한 상품 사진(또는 내장 샘플)을 자동 배치 + 둥근 모서리 · 그림자 · 테두리 보정으로 합성
 * - 수동 미세 조정: 크기 · 좌우/위아래 위치 · 둥근 모서리 · 그림자 · 테두리
 * - 결과 이미지 우하단에 「✦ AI 생성 가상 모델」 안내 배지 소형 표기(투명성)
 * - 합성은 브라우저 Canvas에서만 처리 — 서버 전송 없음 · API 비용 0원 */
(function () {
  const S = window.SM;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const FONT = "'Pretendard','Noto Sans KR','Liberation Sans','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

  const OUT = 1080;          /* 출력 해상도 1080×1080 PNG */
  const BASE = 1024;         /* manifest 좌표 기준 원본 크기 */
  const K = OUT / BASE;      /* 1.0546875 */
  const MAX_SIZE = 1024;
  const AI_TEXT = '✦ AI 생성 가상 모델';
  const ADJ_DEFAULT = { scale: 100, dx: 0, dy: 0, radius: 22, shadow: 100, border: 6 };
  const ADJ_RANGE = {
    scale: [60, 150], dx: [-120, 120], dy: [-120, 120],
    radius: [0, 80], shadow: [0, 100], border: [0, 14]
  };

  /* manifest.json 을 못 불러왔을 때(오프라인·file:// 등)를 위한 내장 폴백 — 배포 manifest 와 같은 좌표 */
  const FALLBACK = {
    version: 'v1', ai_notice: 'AI 생성 가상 모델',
    cuts: [
      { id: 'kr-woman-beauty', web: 'model-kr-woman-beauty.webp', thumb: 'thumb-model-kr-woman-beauty.webp', title: '한국 여성 뷰티 컷', short: '한국 여성 뷰티', persona: '20대 후반 한국 여성 · 스킨케어/화장품', use_for: '스킨케어·화장품', bg_hex: '#F3EDE6',
        hotspots: [{ id: 'product_float', label: '손바닥 위에 상품 띄우기', box: [95, 285, 295, 475], fit: 'contain' }, { id: 'inset_topleft', label: '좌상단 상품 인셋(정사각)', box: [40, 60, 340, 360], fit: 'cover' }] },
      { id: 'kr-man-casual', web: 'model-kr-man-casual.webp', thumb: 'thumb-model-kr-man-casual.webp', title: '한국 남성 캐주얼 컷', short: '한국 남성 캐주얼', persona: '30대 초반 한국 남성 · 캐주얼/생활용품', use_for: '생활용품·소형가전', bg_hex: '#EFEEEC',
        hotspots: [{ id: 'product_float', label: '왼손 위에 상품 띄우기', box: [505, 490, 705, 690], fit: 'contain' }, { id: 'inset_topleft', label: '좌상단 상품 인셋(정사각)', box: [40, 60, 340, 360], fit: 'cover' }] },
      { id: 'sea-woman-fashion', web: 'model-sea-woman-fashion.webp', thumb: 'thumb-model-sea-woman-fashion.webp', title: '동남아 여성 패션·뷰티 컷', short: '동남아 여성 패션', persona: '20대 동남아 여성 · 패션/뷰티(쇼피 타깃)', use_for: '쇼피 SEA 타깃', bg_hex: '#F5E2DD',
        hotspots: [{ id: 'inset_topright', label: '우상단 상품 인셋(세로형)', box: [805, 50, 1005, 330], fit: 'contain' }, { id: 'card_bottomleft', label: '좌하단 텍스트/쿠폰 카드', box: [40, 760, 340, 990], fit: 'cover' }] },
      { id: 'hand-product-stage', web: 'model-hand-product-stage.webp', thumb: 'thumb-model-hand-product-stage.webp', title: '얼굴 없는 손·제품 거치대', short: '얼굴 없는 손·거치대', persona: '손만 등장 · 모든 상품 공용 베이스', use_for: '모든 상품 공용', bg_hex: '#E8E2D8',
        hotspots: [{ id: 'podium_top', label: '원형 거치대 위에 세우기', box: [392, 460, 632, 720], fit: 'contain' }, { id: 'podium_front', label: '받침대 앞면 라벨', box: [300, 780, 700, 850], fit: 'cover' }] }
    ]
  };

  const state = {
    manifest: null, loading: null, fetchError: '',
    imgs: {}, imgErr: {},
    cutId: 'kr-woman-beauty', hotspotId: 'product_float',
    adj: Object.assign({}, ADJ_DEFAULT),
    product: null, productIsUpload: false,
    rendered: false, renderCount: 0, seq: 0, bound: false,
    lastError: '', lastDraw: null
  };

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function fillRR(ctx, x, y, w, h, r, fill) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
  function clampAdj(key, v) {
    const r = ADJ_RANGE[key]; const n = Number(v);
    if (!isFinite(n)) return ADJ_DEFAULT[key];
    return Math.max(r[0], Math.min(r[1], n));
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      im.src = src;
    });
  }
  function modelUrl(file) { return new URL('assets/models/' + file, document.baseURI).href; }

  function cuts() { return (state.manifest && state.manifest.cuts) || []; }
  function currentCut() { return cuts().find(c => c.id === state.cutId) || cuts()[0] || null; }
  function currentHotspot(cut) {
    const c = cut || currentCut(); if (!c) return null;
    return (c.hotspots || []).find(h => h.id === state.hotspotId) || (c.hotspots || [])[0] || null;
  }
  function hotspotKind(h) {
    if (!h) return 'float';
    if (h.id === 'product_float') return 'float';
    if (h.id === 'podium_top') return 'podium';
    if (h.id === 'podium_front') return 'band';
    if (h.id === 'card_bottomleft') return 'card';
    return 'inset';
  }
  /* 1024 기준 manifest box → 1080 렌더 좌표 + 사용자 미세 조정(크기·이동) */
  function adjustedBox(h, adj) {
    const b = h.box || [392, 460, 632, 720];
    const x0 = b[0] * K, y0 = b[1] * K, x1 = b[2] * K, y1 = b[3] * K;
    const w0 = x1 - x0, h0 = y1 - y0;
    const s = (adj.scale || 100) / 100;
    const bw = w0 * s, bh = h0 * s;
    const cx = x0 + w0 / 2 + (adj.dx || 0);
    const cy = y0 + h0 / 2 + (adj.dy || 0);
    return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, cx, cy };
  }

  /* ───────── 합성 그리기 ───────── */
  function drawGuide(ctx, box, kind) {
    const r = Math.min(28, box.w / 4, box.h / 4);
    ctx.save();
    fillRR(ctx, box.x, box.y, box.w, box.h, r, 'rgba(255,255,255,.42)');
    rr(ctx, box.x, box.y, box.w, box.h, r);
    ctx.setLineDash([14, 10]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,30,54,.55)'; ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#0f1e36'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fs = Math.max(18, Math.min(30, Math.round(box.w * 0.095)));
    ctx.font = '800 ' + fs + 'px ' + FONT;
    ctx.fillText('상품 사진', box.cx, box.cy - fs * 0.62);
    ctx.font = '600 ' + Math.round(fs * 0.72) + 'px ' + FONT;
    ctx.fillStyle = 'rgba(15,30,54,.72)';
    ctx.fillText('자동 합성 자리', box.cx, box.cy + fs * 0.52);
    ctx.restore();
  }

  /* 상품 사진 합성 — 핫스팟 종류별 자동 배치 + 둥근 모서리 · 그림자 · 테두리 보정 */
  function drawProduct(ctx, img, hs, adj) {
    const kind = hotspotKind(hs);
    const box = adjustedBox(hs, adj);
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const r = Math.min(adj.radius || 0, box.w / 2, box.h / 2);
    const sh = Math.max(0, Math.min(1, (adj.shadow == null ? 100 : adj.shadow) / 100));
    const bd = Math.max(0, adj.border || 0);
    const shadowColor = 'rgba(15,23,42,' + (0.42 * sh).toFixed(3) + ')';

    function castShadow(radius) {
      if (sh <= 0) return;
      ctx.save();
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#ffffff';
      rr(ctx, box.x, box.y, box.w, box.h, radius); ctx.fill();
      ctx.restore();
    }
    function border() {
      if (bd <= 0) return;
      ctx.save();
      rr(ctx, box.x - bd / 2, box.y - bd / 2, box.w + bd, box.h + bd, Math.max(0, r + bd / 2));
      ctx.lineWidth = bd; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      /* 밝은 배경에서도 테두리가 보이도록 바깥쪽 얇은 헤어라인 */
      rr(ctx, box.x - bd - 0.75, box.y - bd - 0.75, box.w + bd * 2 + 1.5, box.h + bd * 2 + 1.5, Math.max(0, r + bd));
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(15,23,42,.13)'; ctx.stroke();
      ctx.restore();
    }

    if (kind === 'float' || kind === 'podium') {
      /* 손바닥 위 · 거치대 위: contain + 하단 정렬(상품 밑면을 box 하단에) */
      const inner = { x: box.x + bd, y: box.y + bd, w: Math.max(8, box.w - bd * 2), h: Math.max(8, box.h - bd * 2) };
      const s = Math.min(inner.w / iw, inner.h / ih);
      const dw = iw * s, dh = ih * s;
      const px = inner.x + (inner.w - dw) / 2;
      const py = inner.y + inner.h - dh; /* 하단 정렬 */
      const pr = Math.max(0, r - bd * 0.5);

      if (kind === 'podium' && sh > 0) {
        /* 받침대 윗면에 닿는 타원 그림자 한 겹 */
        const ex = px + dw / 2, ey = py + dh - 2;
        const rx = Math.max(dw * 0.46, 24), ry = Math.max(9, dw * 0.055);
        ctx.save();
        ctx.translate(ex, ey); ctx.scale(rx / ry, 1);
        const g = ctx.createRadialGradient(0, 0, ry * 0.15, 0, 0, ry);
        g.addColorStop(0, 'rgba(15,23,42,' + (0.42 * sh).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(15,23,42,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ry, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (sh > 0) {
        ctx.save();
        ctx.shadowColor = shadowColor; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
        ctx.fillStyle = '#ffffff';
        rr(ctx, px, py, dw, dh, pr); ctx.fill();
        ctx.restore();
      }
      ctx.save();
      rr(ctx, px, py, dw, dh, pr); ctx.clip();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(px, py, dw, dh);
      ctx.drawImage(img, px, py, dw, dh);
      ctx.restore();
      if (bd > 0) {
        ctx.save();
        rr(ctx, px - bd / 2, py - bd / 2, dw + bd, dh + bd, Math.max(0, pr + bd / 2));
        ctx.lineWidth = bd; ctx.strokeStyle = '#ffffff'; ctx.stroke();
        rr(ctx, px - bd - 0.75, py - bd - 0.75, dw + bd * 2 + 1.5, dh + bd * 2 + 1.5, Math.max(0, pr + bd));
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(15,23,42,.13)'; ctx.stroke();
        ctx.restore();
      }
      return { kind, x: px, y: py, w: dw, h: dh };
    }

    if (kind === 'inset') {
      /* 인셋 카드: 흰 카드 + contain(또는 cover) 상품 이미지 + 둥근 모서리 + 그림자 + 흰 테두리 */
      const fitCover = (hs.fit === 'cover');
      const inner = { x: box.x + bd, y: box.y + bd, w: Math.max(8, box.w - bd * 2), h: Math.max(8, box.h - bd * 2) };
      const ir = Math.max(0, r - bd);
      castShadow(r);
      ctx.save();
      rr(ctx, box.x, box.y, box.w, box.h, r); ctx.clip();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(box.x, box.y, box.w, box.h);
      rr(ctx, inner.x, inner.y, inner.w, inner.h, ir); ctx.clip();
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
      if (fitCover) {
        const s = Math.max(inner.w / iw, inner.h / ih);
        const dw = iw * s, dh = ih * s;
        ctx.drawImage(img, inner.x + (inner.w - dw) / 2, inner.y + (inner.h - dh) / 2, dw, dh);
      } else {
        const s = Math.min(inner.w / iw, inner.h / ih);
        const dw = iw * s, dh = ih * s;
        ctx.drawImage(img, inner.x + (inner.w - dw) / 2, inner.y + (inner.h - dh) / 2, dw, dh);
      }
      ctx.restore();
      if (bd > 0) {
        ctx.save();
        rr(ctx, box.x, box.y, box.w, box.h, r);
        ctx.lineWidth = bd; ctx.strokeStyle = '#ffffff'; ctx.stroke();
        rr(ctx, box.x - 0.75, box.y - 0.75, box.w + 1.5, box.h + 1.5, r + 0.75);
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(15,23,42,.13)'; ctx.stroke();
        ctx.restore();
      }
      return { kind, x: box.x, y: box.y, w: box.w, h: box.h };
    }

    /* card / band: 상품 이미지를 영역에 꽉 채워(cover) 라운드 카드로 */
    castShadow(r);
    ctx.save();
    rr(ctx, box.x, box.y, box.w, box.h, r); ctx.clip();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(box.x, box.y, box.w, box.h);
    const s = Math.max(box.w / iw, box.h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.drawImage(img, box.x + (box.w - dw) / 2, box.y + (box.h - dh) / 2, dw, dh);
    ctx.restore();
    border();
    return { kind, x: box.x, y: box.y, w: box.w, h: box.h };
  }

  /* 「✦ AI 생성 가상 모델」 안내 배지 — 우하단에 작게(투명성·저작권 안심) */
  function drawAiBadge(ctx, W, H) {
    const txt = AI_TEXT;
    ctx.save();
    ctx.font = '700 21px ' + FONT;
    const tw = ctx.measureText(txt).width;
    const bh = 42, bw = Math.round(tw + 32);
    const bx = W - 22 - bw, by = H - 22 - bh;
    fillRR(ctx, bx, by, bw, bh, bh / 2, 'rgba(255,255,255,.88)');
    rr(ctx, bx, by, bw, bh, bh / 2);
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(15,30,54,.16)'; ctx.stroke();
    ctx.fillStyle = '#475569'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, bx + 16, by + bh / 2 + 1);
    ctx.restore();
    state.lastBadge = { x: bx, y: by, w: bw, h: bh, text: txt };
  }

  /* 화면 밖(에러 시) 안내용 배경 */
  function drawFallback(ctx, msg) {
    const W = OUT, H = OUT;
    ctx.save();
    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#64748b'; ctx.font = '700 34px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(msg || '가상 모델 컷을 불러오지 못했습니다', W / 2, H / 2);
    ctx.restore();
  }

  async function ensureCutImage(cut) {
    if (state.imgs[cut.id]) return state.imgs[cut.id];
    const im = await loadImage(modelUrl(cut.web));
    state.imgs[cut.id] = im;
    return im;
  }

  let renderTimer = null;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => { renderTimer = null; render().catch(() => {}); }, 16);
  }

  async function render() {
    const cv = $('cvVm'); if (!cv) return;
    const m = state.manifest; if (!m) return;
    const cut = currentCut(); if (!cut) return;
    const mySeq = ++state.seq;
    const ctx = cv.getContext('2d');
    let modelImg = null;
    try { modelImg = await ensureCutImage(cut); }
    catch (e) { state.imgErr[cut.id] = String((e && e.message) || e); }
    if (mySeq !== state.seq) return; /* 더 최신 렌더가 시작됨 */

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, OUT, OUT);
    if (!modelImg) {
      drawFallback(ctx, '가상 모델 컷 이미지를 불러오지 못했습니다');
      state.lastError = state.imgErr[cut.id] || 'image load error';
      return;
    }
    ctx.fillStyle = cut.bg_hex || '#f3ede6'; ctx.fillRect(0, 0, OUT, OUT);
    ctx.drawImage(modelImg, 0, 0, OUT, OUT);

    const hs = currentHotspot(cut);
    let drawn = null;
    if (hs) {
      if (state.product) {
        try { drawn = drawProduct(ctx, state.product, hs, state.adj); }
        catch (e) { state.lastError = String((e && e.message) || e); }
      } else {
        drawGuide(ctx, adjustedBox(hs, state.adj), hotspotKind(hs));
      }
    }
    drawAiBadge(ctx, OUT, OUT);
    state.rendered = true; state.renderCount++; state.lastError = '';
    state.lastDraw = drawn;
    updateStatus(cut, hs);
  }

  /* ───────── UI ───────── */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function showMsg(msg, isErr) {
    const el = $('vmMsg'); if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-err', !!isErr);
  }
  function updateStatus(cut, hs) {
    const el = $('vmStatus'); if (!el) return;
    el.textContent = cut.short + (hs ? ' · ' + hs.label : '') + ' · 1080×1080 PNG';
  }
  function buildCuts() {
    const wrap = $('vmCuts'); if (!wrap) return;
    wrap.innerHTML = cuts().map(c =>
      '<button type="button" class="vm-cut' + (c.id === state.cutId ? ' is-active' : '') + '" data-vm-cut="' + esc(c.id) + '" role="radio" aria-checked="' + (c.id === state.cutId) + '" title="' + esc(c.title + ' — ' + c.persona) + '">' +
        '<span class="vm-cut-thumb"><img src="' + esc(modelUrl(c.thumb)) + '" alt="" width="256" height="256" loading="lazy"></span>' +
        '<strong>' + esc(c.short || c.title) + '</strong>' +
        '<small>' + esc(c.use_for || c.persona || '') + '</small>' +
        '<span class="vm-cut-tick" aria-hidden="true">✓</span>' +
      '</button>').join('');
  }
  function buildHotspots() {
    const wrap = $('vmHotspots'); if (!wrap) return;
    const cut = currentCut(); if (!cut) { wrap.innerHTML = ''; return; }
    const list = cut.hotspots || [];
    if (!list.some(h => h.id === state.hotspotId)) state.hotspotId = list[0] ? list[0].id : '';
    wrap.innerHTML = list.map(h =>
      '<button type="button" class="vm-chip' + (h.id === state.hotspotId ? ' is-active' : '') + '" data-vm-hotspot="' + esc(h.id) + '" aria-pressed="' + (h.id === state.hotspotId) + '" title="' + esc(h.note || '') + '">' + esc(h.label) + '</button>').join('');
  }
  function syncSliders() {
    Object.keys(ADJ_RANGE).forEach(key => {
      const el = $('vm' + key.charAt(0).toUpperCase() + key.slice(1));
      if (!el) return;
      el.value = String(state.adj[key]);
      const out = $(el.id + 'Out');
      if (out) out.textContent = key === 'scale' || key === 'shadow' ? state.adj[key] + '%' : state.adj[key] + 'px';
    });
  }
  function syncActive() {
    $$('.vm-cut').forEach(b => {
      const on = b.getAttribute('data-vm-cut') === state.cutId;
      b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $$('.vm-chip').forEach(b => {
      const on = b.getAttribute('data-vm-hotspot') === state.hotspotId;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function buildUi() {
    buildCuts(); buildHotspots(); syncSliders(); syncActive();
    showMsg('');
  }

  function setCut(id) {
    if (!cuts().some(c => c.id === id)) return;
    state.cutId = id;
    state.hotspotId = '';
    state.adj.dx = 0; state.adj.dy = 0; state.adj.scale = 100;
    buildHotspots(); syncSliders(); syncActive();
    scheduleRender();
  }
  function setHotspot(id) {
    state.hotspotId = id;
    syncActive();
    scheduleRender();
  }
  function setAdj(key, value) {
    if (!(key in ADJ_RANGE)) return;
    state.adj[key] = clampAdj(key, value);
    syncSliders();
    scheduleRender();
  }
  function resetAdj() {
    state.adj = Object.assign({}, ADJ_DEFAULT);
    syncSliders();
    scheduleRender();
  }
  /* 반자동 소싱 3종 변형과 같은 '내 상품 사진'(업로드 또는 내장 샘플)을 공유 */
  function setProduct(img, isUpload) {
    if (state.product === img) { if (typeof isUpload === 'boolean') state.productIsUpload = isUpload; return; }
    state.product = img || null;
    if (typeof isUpload === 'boolean') state.productIsUpload = isUpload;
    scheduleRender();
  }

  async function download() {
    const btn = $('btnVmDownload');
    const cut = currentCut();
    if (!cut) { showMsg('가상 모델 컷을 불러오지 못해 저장할 수 없습니다.', true); return; }
    try {
      await render();
      const cv = $('cvVm');
      await S.creative.downloadPng(cv, 'shopeemate-vmodel-' + cut.id + '.png');
      const msg = '가상 모델 컷 PNG(1080×1080)를 저장했습니다 — ' + cut.short;
      showMsg(msg, false);
      if (S.app && S.app.toast) S.app.toast(msg, 3000);
    } catch (e) {
      showMsg('저장에 실패했습니다: ' + ((e && e.message) || e), true);
    }
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;
    const panel = $('vmPanel'); if (!panel) return;
    panel.addEventListener('click', (e) => {
      const cut = e.target.closest('[data-vm-cut]');
      if (cut) { setCut(cut.getAttribute('data-vm-cut')); return; }
      const hs = e.target.closest('[data-vm-hotspot]');
      if (hs) { setHotspot(hs.getAttribute('data-vm-hotspot')); return; }
      if (e.target.closest('#btnVmReset')) { resetAdj(); if (S.app && S.app.toast) S.app.toast('가상 모델 컷 조정을 초기화했습니다', 1800); return; }
      if (e.target.closest('#btnVmDownload')) { download(); return; }
    });
    panel.addEventListener('input', (e) => {
      const key = e.target && e.target.getAttribute && e.target.getAttribute('data-vm-adj');
      if (key) setAdj(key, e.target.value);
    });
  }

  async function load() {
    if (state.manifest) return state.manifest;
    if (state.loading) return state.loading;
    state.loading = fetch(modelUrl('manifest.json'), { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(m => {
        if (!m || !Array.isArray(m.cuts) || !m.cuts.length) throw new Error('빈 manifest');
        state.manifest = m; state.fetchError = '';
        return m;
      })
      .catch(e => {
        state.fetchError = String((e && e.message) || e);
        state.manifest = JSON.parse(JSON.stringify(FALLBACK)); /* 내장 폴백으로 계속 동작 */
        return state.manifest;
      })
      .then(m => {
        state.loading = null;
        buildUi();
        render().catch(() => {});
        return m;
      });
    return state.loading;
  }

  async function init() {
    if (!$('vmPanel')) return;
    bind();
    await load();
  }

  S.vmodel = {
    init, load, render, scheduleRender, setCut, setHotspot, setAdj, resetAdj, setProduct, download,
    getState: () => state,
    getCuts: cuts,
    getCurrentCut: currentCut,
    getCurrentHotspot: () => currentHotspot(),
    OUT, K, ADJ_DEFAULT
  };
})();
