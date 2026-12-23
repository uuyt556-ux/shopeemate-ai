/* 쇼피메이트 AI v1.1.0 — Canvas 기반 1:1 썸네일 · 9:16 숏폼 카드 */
(function () {
  const S = window.SM;
  const FONT = "'Pretendard','Noto Sans KR','Liberation Sans','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

  const NAVY = '#0f1e36', ORANGE = '#f97316', ORANGE_D = '#ea580c', BLUE = '#3b82f6', MUTED = '#64748b', LINE = '#e2e8f0';

  function svgData(svg) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }

  /* 내장 샘플 그래픽 3종 */
  const SAMPLES = [
    {
      label: '감귤',
      src: svgData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7ed"/><stop offset="1" stop-color="#fed7aa"/></linearGradient><radialGradient id="b" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fdba74"/><stop offset="1" stop-color="#f97316"/></radialGradient></defs><rect width="1000" height="700" fill="url(#a)"/><circle cx="880" cy="90" r="150" fill="#ffedd5"/><circle cx="120" cy="620" r="180" fill="#ffedd5"/><ellipse cx="500" cy="600" rx="330" ry="52" fill="#fdba74" opacity=".55"/><circle cx="380" cy="400" r="150" fill="url(#b)"/><circle cx="610" cy="440" r="128" fill="url(#b)"/><circle cx="530" cy="290" r="112" fill="url(#b)"/><ellipse cx="330" cy="345" rx="42" ry="26" fill="#fff" opacity=".35" transform="rotate(-25 330 345)"/><ellipse cx="575" cy="250" rx="30" ry="18" fill="#fff" opacity=".35" transform="rotate(-25 575 250)"/><path d="M530 185 q35 -70 130 -78 q-22 82 -118 96z" fill="#16a34a"/><path d="M530 185 q-15 -40 -60 -55 q10 46 54 62z" fill="#22c55e"/><circle cx="790" cy="300" r="22" fill="#fdba74"/><circle cx="215" cy="205" r="14" fill="#fdba74"/></svg>')
    },
    {
      label: '스킨케어',
      src: svgData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eff6ff"/><stop offset="1" stop-color="#dbeafe"/></linearGradient><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e0f2fe"/></linearGradient></defs><rect width="1000" height="700" fill="url(#a)"/><circle cx="150" cy="130" r="170" fill="#ffffff" opacity=".6"/><circle cx="880" cy="600" r="220" fill="#bfdbfe" opacity=".5"/><ellipse cx="500" cy="610" rx="240" ry="36" fill="#93c5fd" opacity=".45"/><rect x="405" y="225" width="190" height="350" rx="46" fill="url(#c)" stroke="#bfdbfe" stroke-width="6"/><rect x="455" y="150" width="90" height="86" rx="18" fill="#3b82f6"/><rect x="470" y="110" width="60" height="52" rx="14" fill="#1d4ed8"/><rect x="440" y="360" width="120" height="128" rx="18" fill="#eff6ff" stroke="#93c5fd" stroke-width="4"/><circle cx="500" cy="424" r="30" fill="#60a5fa"/><path d="M500 400 q18 -22 40 -18 q-8 26 -40 18z" fill="#22c55e"/><circle cx="700" cy="330" r="26" fill="#93c5fd"/><circle cx="760" cy="420" r="14" fill="#bfdbfe"/><circle cx="285" cy="300" r="18" fill="#bfdbfe"/></svg>')
    },
    {
      label: '랜턴',
      src: svgData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1e36"/><stop offset="1" stop-color="#1e3a5f"/></linearGradient><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff7ed"/><stop offset=".45" stop-color="#fdba74"/><stop offset="1" stop-color="#f97316"/></radialGradient><radialGradient id="h" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fde68a" stop-opacity=".55"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient></defs><rect width="1000" height="700" fill="url(#a)"/><circle cx="500" cy="360" r="330" fill="url(#h)"/><path d="M0 620 L250 470 L420 600 L610 500 L1000 640 L1000 700 L0 700z" fill="#0b1628"/><circle cx="160" cy="90" r="3" fill="#fff"/><circle cx="300" cy="60" r="2.5" fill="#fff"/><circle cx="820" cy="110" r="3" fill="#fff"/><circle cx="700" cy="52" r="2" fill="#fff"/><rect x="392" y="222" width="216" height="290" rx="38" fill="url(#g)" stroke="#fff7ed" stroke-width="6"/><rect x="410" y="176" width="180" height="58" rx="16" fill="#334155"/><rect x="470" y="146" width="60" height="40" rx="12" fill="#475569"/><rect x="430" y="470" width="140" height="30" rx="10" fill="#334155"/><rect x="560" y="250" width="22" height="230" rx="11" fill="#fff" opacity=".28"/><path d="M500 238 L520 268 L480 268z" fill="#fff7ed" opacity=".8"/></svg>')
    }
  ];

  const state = { sampleIdx: 0, img: null, imgIsSample: true };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
      im.src = src;
    });
  }

  async function initSamples() {
    const imgs = [];
    for (const s of SAMPLES) imgs.push(await loadImage(s.src));
    state.sampleImgs = imgs;
    state.img = imgs[state.sampleIdx];
    return imgs;
  }
  function setSample(idx) {
    state.sampleIdx = idx; state.imgIsSample = true;
    state.img = state.sampleImgs ? state.sampleImgs[idx] : null;
  }
  function setImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const src = String(fr.result || '');
        loadImage(src).then(im => { state.img = im; state.imgIsSample = false; resolve(im); }).catch(reject);
      };
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      fr.readAsDataURL(file);
    });
  }

  /* ───── 그리기 헬퍼 ───── */
  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function fillRR(ctx, x, y, w, h, r, fill) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }

  function drawCover(ctx, img, x, y, w, h, r) {
    ctx.save();
    rr(ctx, x, y, w, h, r); ctx.clip();
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) { ctx.restore(); return; }
    // 소스 영역 자르기 대신 스케일·이동으로 cover 처리 (SVG 이미지에서도 안전)
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale, dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  /* 공백 우선, 긴 단어는 글자 단위로 쪼개 줄바꿈 */
  function wrapLines(ctx, text, maxWidth, maxLines) {
    const src = String(text || '').trim();
    if (!src) return [''];
    const tokens = [];
    src.split(/\s+/).forEach(word => {
      if (ctx.measureText(word).width <= maxWidth) { tokens.push({ w: word, sp: true }); return; }
      let cur = '';
      for (const ch of word) {
        if (cur && ctx.measureText(cur + ch).width > maxWidth) { tokens.push({ w: cur, sp: false }); cur = ch; }
        else cur += ch;
      }
      if (cur) tokens.push({ w: cur, sp: false });
    });
    const lines = []; let line = '';
    tokens.forEach(t => {
      const sep = (line && t.sp && !line.endsWith(' ')) ? ' ' : '';
      const test = line + sep + t.w;
      if (ctx.measureText(test).width <= maxWidth) line = test;
      else { if (line) lines.push(line); line = t.w; }
    });
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      const cut = lines.slice(0, maxLines);
      let last = cut[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      cut[maxLines - 1] = last.trimEnd() + '…';
      return cut;
    }
    return lines;
  }

  function drawHeadline(ctx, text, x, y, maxWidth, maxLines, baseSize, lineRatio, color, weight) {
    let size = baseSize;
    let lines = [];
    for (; size >= baseSize * 0.55; size -= 4) {
      ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT;
      lines = wrapLines(ctx, text, maxWidth, maxLines);
      if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxWidth)) break;
    }
    const lh = Math.round(size * (lineRatio || 1.16));
    ctx.fillStyle = color || NAVY; ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return { size, lines, bottom: y + (lines.length - 1) * lh };
  }

  function drawBrand(ctx, x, y, scale) {
    const s = scale || 1;
    // 로고 마크
    const g = ctx.createLinearGradient(x, y, x + 64 * s, y + 64 * s);
    g.addColorStop(0, '#ff8a3d'); g.addColorStop(1, ORANGE);
    fillRR(ctx, x, y, 64 * s, 64 * s, 18 * s, g);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(x + 16 * s, y + 33 * s); ctx.lineTo(x + 49 * s, y + 16 * s);
    ctx.lineTo(x + 38 * s, y + 47 * s); ctx.lineTo(x + 31 * s, y + 36 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = NAVY; ctx.textBaseline = 'middle';
    ctx.font = '800 ' + Math.round(32 * s) + 'px ' + FONT;
    ctx.fillText('쇼피메이트 AI', x + 80 * s, y + 24 * s);
    ctx.fillStyle = MUTED; ctx.font = '500 ' + Math.round(21 * s) + 'px ' + FONT;
    ctx.fillText('원철프로그램연구소', x + 82 * s, y + 52 * s);
  }

  function drawBadge(ctx, text, right, top, s) {
    const t = String(text || '').trim();
    if (!t) return;
    const sc = s || 1;
    ctx.font = '800 ' + Math.round(36 * sc) + 'px ' + FONT;
    const tw = ctx.measureText(t).width;
    const w = tw + 64 * sc, h = 72 * sc;
    const x = right - w;
    fillRR(ctx, x, top, w, h, h / 2, ORANGE);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(t, x + 32 * sc, top + h / 2 + 2 * sc);
  }

  /* ───── 1:1 썸네일 (1080×1080) ───── */
  function renderSquare(canvas, data) {
    const ctx = canvas.getContext('2d');
    const W = 1080, H = 1080;
    // 배경
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fff7ed'); bg.addColorStop(0.5, '#ffffff'); bg.addColorStop(1, '#eff6ff');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 장식
    ctx.fillStyle = 'rgba(249,115,22,.10)'; ctx.beginPath(); ctx.arc(1010, 60, 190, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(59,130,246,.08)'; ctx.beginPath(); ctx.arc(40, 1040, 170, 0, Math.PI * 2); ctx.fill();

    drawBrand(ctx, 64, 44, 1);
    drawBadge(ctx, data.badge, 1016, 42, 1);

    // 상품 이미지
    const ix = 64, iy = 132, iw = 952, ih = 478;
    ctx.save();
    ctx.shadowColor = 'rgba(15,30,54,.18)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14;
    fillRR(ctx, ix, iy, iw, ih, 40, '#fff');
    ctx.restore();
    if (state.img) drawCover(ctx, state.img, ix + 8, iy + 8, iw - 16, ih - 16, 34);
    else fillRR(ctx, ix + 8, iy + 8, iw - 16, ih - 16, 34, '#f1f5f9');

    // 헤드라인
    const hl = drawHeadline(ctx, data.headline, 64, 706, 760, 2, 62, 1.16, NAVY, 800);

    // 가격
    ctx.font = '900 96px ' + FONT; ctx.fillStyle = ORANGE; ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(data.price || ''), 64, 932);
    // 서브 카피
    if (data.sub) {
      ctx.font = '500 31px ' + FONT; ctx.fillStyle = MUTED;
      const sub = wrapLines(ctx, data.sub, 950, 1)[0];
      ctx.fillText(sub, 66, 986);
    }
    // CTA
    ctx.font = '700 30px ' + FONT;
    const ctaText = 'Shop Now →';
    const cw = ctx.measureText(ctaText).width + 64;
    fillRR(ctx, W - 64 - cw, 886, cw, 68, 34, NAVY);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(ctaText, W - 64 - cw + 32, 886 + 35);

    // 하단 바
    ctx.fillStyle = LINE; ctx.fillRect(64, 1020, W - 128, 2);
    ctx.font = '500 22px ' + FONT; ctx.fillStyle = '#94a3b8'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('쇼피메이트 AI · 8개국 쇼피 셀러 도구', 64, 1054);
    return hl;
  }

  /* ───── 9:16 숏폼 카드 (1080×1920) ───── */
  function renderTall(canvas, data) {
    const ctx = canvas.getContext('2d');
    const W = 1080, H = 1920;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fff7ed'); bg.addColorStop(0.35, '#ffffff'); bg.addColorStop(1, '#eff6ff');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(249,115,22,.10)'; ctx.beginPath(); ctx.arc(1040, 80, 240, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(59,130,246,.08)'; ctx.beginPath(); ctx.arc(20, 1800, 260, 0, Math.PI * 2); ctx.fill();

    drawBrand(ctx, 72, 76, 1.25);
    drawBadge(ctx, data.badge, 1010, 76, 1.25);

    // 상품 이미지
    const ix = 70, iy = 210, iw = 940, ih = 880;
    ctx.save();
    ctx.shadowColor = 'rgba(15,30,54,.20)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 18;
    fillRR(ctx, ix, iy, iw, ih, 52, '#fff');
    ctx.restore();
    if (state.img) drawCover(ctx, state.img, ix + 10, iy + 10, iw - 20, ih - 20, 44);
    else fillRR(ctx, ix + 10, iy + 10, iw - 20, ih - 20, 44, '#f1f5f9');

    // 헤드라인
    drawHeadline(ctx, data.headline, 72, 1216, 936, 2, 84, 1.15, NAVY, 800);

    // 가격
    ctx.font = '900 132px ' + FONT; ctx.fillStyle = ORANGE; ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(data.price || ''), 72, 1536);
    if (data.sub) {
      ctx.font = '500 42px ' + FONT; ctx.fillStyle = MUTED;
      ctx.fillText(wrapLines(ctx, data.sub, 930, 1)[0], 74, 1616);
    }

    // CTA + 10s 뱃지
    ctx.font = '800 46px ' + FONT;
    const ctaText = 'Shop Now  →';
    const cw = ctx.measureText(ctaText).width + 96;
    fillRR(ctx, 72, 1668, cw, 112, 56, ORANGE);
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(ctaText, 72 + 48, 1668 + 58);

    ctx.beginPath(); ctx.arc(902, 1724, 86, 0, Math.PI * 2); ctx.fillStyle = '#ffedd5'; ctx.fill();
    ctx.fillStyle = ORANGE_D; ctx.font = '900 62px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('10s', 902, 1728); ctx.textAlign = 'left';

    // 10초 타임라인
    const bx = 72, by = 1822, bw = 936, bh = 14;
    fillRR(ctx, bx, by, bw, bh, 7, '#e2e8f0');
    fillRR(ctx, bx, by, bw * 0.35, bh, 7, ORANGE);
    ctx.beginPath(); ctx.arc(bx + bw * 0.35, by + 7, 16, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = ORANGE; ctx.stroke();
    ctx.font = '600 28px ' + FONT; ctx.fillStyle = '#94a3b8'; ctx.textBaseline = 'middle';
    ctx.fillText('0s', bx, by + 44);
    ctx.textAlign = 'right'; ctx.fillText('10s', bx + bw, by + 44); ctx.textAlign = 'left';

    ctx.font = '500 24px ' + FONT; ctx.fillStyle = '#94a3b8'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('쇼피메이트 AI · 10초 숏폼 광고 카드 (2단계 AI 영상 애드온 예고)', 72, 1902);
  }

  function renderAll(data) {
    const sq = document.getElementById('cvSquare');
    const tl = document.getElementById('cvTall');
    const out = {};
    if (sq) out.square = renderSquare(sq, data);
    if (tl) out.tall = renderTall(tl, data);
    return out;
  }

  function canvasToBlob(canvas) {
    return new Promise(resolve => {
      if (canvas.toBlob) canvas.toBlob(b => resolve(b), 'image/png');
      else resolve(null);
    });
  }

  async function downloadPng(canvas, filename) {
    const blob = await canvasToBlob(canvas);
    const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { if (blob) URL.revokeObjectURL(url); a.remove(); }, 2500);
  }

  S.creative = { SAMPLES, initSamples, setSample, setImageFromFile, renderAll, downloadPng, state };
})();
