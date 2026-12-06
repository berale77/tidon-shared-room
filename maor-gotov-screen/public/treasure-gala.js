/* Maor · original gold-orbit motion design for the live event screen.
   Decorative only: this module never changes donations, keys or draw results. */
(function (global) {
  'use strict';
  if (global.TreasureGala) return;

  const doc = document;
  const reducedQuery = global.matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  let mounted = false, paused = false, frame = 0, last = 0, lastPaint = 0;
  let clock = 0, awardClock = 0, entranceClock = 0, revealClock = 0;
  let activeAward = null, queue = [], revealPhase = '', paints = 0;
  let dramaPhase = 'idle', dramaProgress = 0, dramaClock = 0, dramaStrength = 0, dramaTarget = 0;
  let canvas, ctx, ambientHost, winnerScene, awardEl, awardKey, awardName, awardHeading, awardDetail, awardDemo, awardKeyId;
  let awardCanvas, awardCtx;
  let width = 0, height = 0, dpr = 1, prizeBox = null, heroBox = null, observer;
  const particles = Array.from({ length: 72 }, (_, i) => ({
    x: ((i * 73 + 19) % 211) / 211,
    y: ((i * 47 + 11) % 173) / 173,
    size: .65 + (i % 5) * .28,
    speed: .12 + (i % 7) * .018,
    phase: i * 1.618,
    flare: i % 13 === 0
  }));
  /* Deterministic decorative points follow the existing key art's bow, stem and teeth.
     These are visual particles only and never participate in a raffle selection. */
  const keyOutline = [];
  for (let i = 0; i < 44; i++) {
    const a = i / 44 * TAU;
    keyOutline.push([35 + Math.cos(a) * 26, 33 + Math.sin(a) * 26]);
  }
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * TAU;
    keyOutline.push([35 + Math.cos(a) * 17, 33 + Math.sin(a) * 17]);
  }
  for (let i = 0; i < 30; i++) keyOutline.push([60 + (i % 15) / 14 * 108, i < 15 ? 28 : 40]);
  [[143,40,143,53],[143,53,152,53],[152,53,152,40],[164,40,164,50],[164,50,174,50],[174,50,174,27]].forEach(line => {
    for (let i = 0; i < 4; i++) keyOutline.push([line[0] + (line[2] - line[0]) * i / 3, line[1] + (line[3] - line[1]) * i / 3]);
  });

  function make(tag, className, parent) {
    const el = doc.createElement(tag);
    if (className) el.className = className;
    if (parent) parent.append(el);
    return el;
  }
  function isReduced() { return reducedQuery.matches; }
  function isStopped() { return paused || doc.body.classList.contains('motion-paused') || doc.hidden; }
  function hasModal() { return !!doc.querySelector('dialog[open]'); }
  function canAward() { return (!isStopped() || (isReduced() && !doc.hidden)) && !hasModal() && !revealPhase; }
  function text(value, max) { return String(value == null ? '' : value).slice(0, max || 160); }
  function langIsRussian() { return doc.documentElement.lang === 'ru'; }

  function orbitMarkup(prefix) {
    return '<svg class="gala-orbit-svg" viewBox="0 0 600 600" aria-hidden="true">' +
      '<defs><linearGradient id="' + prefix + '-metal" x1=".04" y1=".1" x2=".95" y2=".9">' +
      '<stop stop-color="#6c4521"/><stop offset=".18" stop-color="#d6a64f"/><stop offset=".32" stop-color="#fff5ce"/>' +
      '<stop offset=".47" stop-color="#a57734"/><stop offset=".66" stop-color="#e5b961"/><stop offset=".79" stop-color="#fff7df"/>' +
      '<stop offset="1" stop-color="#a56d2c"/></linearGradient></defs>' +
      '<g class="gala-medallion-facets" fill="none" stroke="url(#' + prefix + '-metal)">' +
      '<path d="M300 24 576 300 300 576 24 300Z" stroke-width=".8" opacity=".3"/>' +
      '<path d="M300 44 556 300 300 556 44 300Z" stroke-width=".55" opacity=".2"/>' +
      '<path d="M300 24 335 92 508 265 576 300 506 280 321 95Z M24 300 92 334 265 508 300 576 277 506 93 322Z" fill="#f3d9a8" stroke="none" opacity=".055"/></g>' +
      '<g class="gala-orbit gala-orbit-a"><circle cx="300" cy="300" r="236" fill="none" stroke="url(#' + prefix + '-metal)" stroke-width="2.3"/>' +
      '<path d="M300 64A236 236 0 0 1 524 226" fill="none" stroke="#fff0c1" stroke-width="3" stroke-linecap="round"/>' +
      '<circle class="gala-orbit-star" cx="524" cy="226" r="4" fill="#fff7d9"/></g>' +
      '<g class="gala-orbit gala-orbit-b"><ellipse cx="300" cy="300" rx="268" ry="224" fill="none" stroke="url(#' + prefix + '-metal)" stroke-width="1.7" stroke-dasharray="1040 170"/></g>' +
      '<g class="gala-orbit gala-orbit-c"><ellipse cx="300" cy="300" rx="252" ry="268" fill="none" stroke="url(#' + prefix + '-metal)" stroke-width="1" stroke-dasharray="780 150 280 400"/>' +
      '<circle cx="300" cy="32" r="2.6" fill="#fff4d0"/></g>' +
      '<circle cx="300" cy="300" r="216" fill="none" stroke="#e8b65b" stroke-width=".65" opacity=".23"/>' +
      '</svg>';
  }

  function mount() {
    if (mounted || !doc.body) return;
    mounted = true;
    ambientHost = doc.querySelector('.ambient') || doc.body;
    canvas = make('canvas', 'gala-backdrop', ambientHost);
    canvas.id = 'galaBackdrop';
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d', { alpha: true });

    awardEl = make('section', 'gala-award', doc.body);
    awardEl.id = 'galaAward';
    awardEl.hidden = true;
    awardEl.setAttribute('aria-hidden', 'true');
    const inner = make('div', 'gala-award-inner', awardEl);
    awardDemo = make('span', 'gala-award-demo', inner);
    awardHeading = make('p', 'gala-award-heading', inner);
    const medallion = make('div', 'gala-award-medallion', inner);
    medallion.innerHTML = orbitMarkup('maor-award-orbit');
    make('div', 'gala-key-halo', medallion);
    awardKey = make('div', 'gala-award-key', medallion);
    awardCanvas = make('canvas', 'gala-award-particles', medallion);
    awardCanvas.width = 600;
    awardCanvas.height = 600;
    awardCanvas.setAttribute('aria-hidden', 'true');
    awardCtx = awardCanvas.getContext('2d', { alpha: true });
    awardName = make('h2', 'gala-award-name', inner);
    awardName.dir = 'auto';
    awardKeyId = make('p', 'gala-award-keyid', inner);
    awardKeyId.dir = 'ltr';
    awardDetail = make('p', 'gala-award-detail', inner);
    const winner = doc.getElementById('winnerStage');
    if (winner) {
      winnerScene = make('div', 'gala-winner-scene', winner);
      winnerScene.setAttribute('aria-hidden', 'true');
      make('div', 'gala-reveal-bloom', winnerScene);
      make('div', 'gala-reveal-horizon', winnerScene);
    }

    doc.body.classList.add('gala-ready');
    global.addEventListener('resize', resize, { passive: true });
    doc.addEventListener('visibilitychange', sync);
    reducedQuery.addEventListener('change', sync);
    observer = new MutationObserver(sync);
    observer.observe(doc.body, { attributes: true, subtree: true, attributeFilter: ['class', 'open', 'hidden'] });
    resize();
    sync();
    enter();
  }

  function resize() {
    if (!mounted) return;
    width = Math.max(1, global.innerWidth);
    height = Math.max(1, global.innerHeight);
    dpr = Math.min(global.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const stage = doc.querySelector('.prize-stage');
    prizeBox = stage ? stage.getBoundingClientRect() : { left: 0, top: height * .21, width: width * .46, height: height * .69 };
    const small = width <= 850;
    awardEl.style.setProperty('--award-left', (small ? 16 : prizeBox.left) + 'px');
    awardEl.style.setProperty('--award-top', (small ? Math.max(108, height * .14) : prizeBox.top - 4) + 'px');
    awardEl.style.setProperty('--award-width', (small ? width - 32 : prizeBox.width) + 'px');
    awardEl.style.setProperty('--award-height', (small ? Math.min(height * .72, 600) : prizeBox.height + 8) + 'px');
    measureHero();
    paint();
  }

  function measureHero() {
    if (!revealPhase) { heroBox = null; return; }
    const chest = doc.getElementById('winnerChest');
    const title = doc.getElementById('winnerPrize');
    const number = doc.getElementById('winningKeyNumber');
    if (!chest || !title || !number) return;
    const chestRect = chest.getBoundingClientRect();
    const titleRect = title.getBoundingClientRect();
    const numberRect = number.getBoundingClientRect();
    const top = Math.max(16, titleRect.bottom + 12);
    const bottom = Math.max(top + 50, Math.min(height - 40, numberRect.top - 24));
    const cx = chestRect.left + chestRect.width / 2;
    const cy = Math.max(top + 24, Math.min(bottom - 24, chestRect.top + chestRect.height / 2));
    const artWidth = Math.min(chestRect.width, chestRect.height * 2), artHeight = artWidth / 2;
    heroBox = { cx: cx, cy: cy, top: top, bottom: bottom, rx: Math.min(width * .405, chestRect.width * .67 + 32), ry: Math.max(20, Math.min(cy - top, bottom - cy) - 10),
      lockX: chestRect.left + (chestRect.width - artWidth) / 2 + artWidth * .469,
      lockY: chestRect.top + (chestRect.height - artHeight) / 2 + artHeight * .423 };
    if (winnerScene) {
      winnerScene.style.setProperty('--gala-hero-x', cx + 'px');
      winnerScene.style.setProperty('--gala-hero-y', cy + 'px');
    }
  }

  function sync() {
    if (!mounted) return;
    const stopped = isStopped();
    doc.body.classList.toggle('gala-motion-stopped', stopped);
    doc.body.classList.toggle('gala-reduced', isReduced());
    doc.body.classList.toggle('gala-modal-open', hasModal());
    if (stopped && !(isReduced() && !doc.hidden)) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    } else {
      if (!activeAward) showNext();
      schedule();
    }
  }

  function schedule() {
    const staticAward = isReduced() && !doc.hidden && (activeAward || queue.length);
    if (!frame && (!isStopped() || staticAward) && (!isReduced() || staticAward)) frame = requestAnimationFrame(tick);
  }

  function tick(ts) {
    frame = 0;
    if (doc.hidden || (isStopped() && !isReduced())) { last = 0; return; }
    const delta = last ? Math.min(ts - last, 80) : 0;
    last = ts;
    clock += delta;
    if (entranceClock > 0) {
      entranceClock = Math.max(0, entranceClock - delta);
      if (!entranceClock) doc.body.classList.remove('gala-entering');
    }
    if (revealPhase) revealClock += delta;
    if (dramaPhase !== 'idle') dramaClock += delta;
    dramaStrength += (dramaTarget - dramaStrength) * Math.min(1, delta / 480);
    if (activeAward && !hasModal()) {
      awardClock += delta;
      if (awardClock >= (isReduced() ? 3000 : 4550)) awardEl.classList.add('is-leaving');
      if (awardClock >= (isReduced() ? 3400 : 5200)) {
        activeAward = null;
        awardEl.hidden = true;
        awardEl.classList.remove('is-active', 'is-leaving');
        showNext();
      }
    } else if (!activeAward) showNext();
    if (!isReduced() && ts - lastPaint >= 1000 / 30) {
      paint();
      if (activeAward && !hasModal()) paintAward();
      lastPaint = ts;
    }
    if (!isReduced() || activeAward || queue.length || entranceClock || revealPhase) schedule();
    else last = 0;
  }

  function metallicStroke(path, opacity, lineWidth, warm) {
    if (!ctx) return;
    const gradient = ctx.createLinearGradient(0, height * .1, width * .68, height);
    gradient.addColorStop(0, 'rgba(125,77,28,' + opacity * .55 + ')');
    gradient.addColorStop(.24, 'rgba(241,195,102,' + opacity + ')');
    gradient.addColorStop(.42, 'rgba(255,244,204,' + opacity + ')');
    gradient.addColorStop(.59, 'rgba(155,102,40,' + opacity * .6 + ')');
    gradient.addColorStop(.78, 'rgba(255,223,150,' + opacity + ')');
    gradient.addColorStop(1, 'rgba(182,121,42,' + opacity * .55 + ')');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    if (warm) { ctx.shadowBlur = 9; ctx.shadowColor = '#e2ac4e77'; }
    ctx.stroke(path);
    ctx.shadowBlur = 0;
  }

  function glow(x, y, radius, alpha, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, 'rgba(' + (color || '255,220,143') + ',' + alpha + ')');
    g.addColorStop(.2, 'rgba(' + (color || '255,220,143') + ',' + alpha * .32 + ')');
    g.addColorStop(1, 'rgba(' + (color || '255,220,143') + ',0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function star(x, y, size, alpha) {
    glow(x, y, size * 7, alpha * .35);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = 'rgba(255,239,192,' + alpha + ')';
    ctx.lineWidth = .75;
    ctx.beginPath();
    ctx.moveTo(-size * 2.8, 0); ctx.lineTo(size * 2.8, 0);
    ctx.moveTo(0, -size * 2.8); ctx.lineTo(0, size * 2.8);
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, size * .5, 0, TAU);
    ctx.fillStyle = 'rgba(255,249,221,' + alpha + ')';
    ctx.fill();
  }

  function drawSilk(t, hero) {
    const count = hero ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const y = height * (.08 + i * .145) + Math.sin(t * .17 + i) * height * .035;
      const bend = Math.sin(t * .12 + i * .8) * height * .11;
      const band = ctx.createLinearGradient(0, y - 45, 0, y + 50);
      band.addColorStop(0, 'rgba(56,76,151,0)');
      band.addColorStop(.48, 'rgba(71,92,170,' + (hero ? .09 : .045) + ')');
      band.addColorStop(.56, 'rgba(139,151,213,' + (hero ? .135 : .075) + ')');
      band.addColorStop(1, 'rgba(20,40,95,0)');
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.moveTo(-100, y - 38);
      ctx.bezierCurveTo(width * .32, y + bend - 38, width * .7, y - bend - 38, width + 100, y - 15);
      ctx.lineTo(width + 100, y + 45);
      ctx.bezierCurveTo(width * .7, y - bend + 36, width * .32, y + bend + 36, -100, y + 34);
      ctx.closePath(); ctx.fill();
    }
    /* A broad, translucent plane catches the light like bevelled glass. */
    for (let i = 0; i < 2; i++) {
      const offset = (t * .018 + i * .57) % 1.5 - .35;
      const x = offset * width;
      const sheen = ctx.createLinearGradient(x, 0, x + width * .18, height);
      sheen.addColorStop(0, 'rgba(145,166,224,0)');
      sheen.addColorStop(.48, 'rgba(152,175,227,' + (hero ? .018 : .009) + ')');
      sheen.addColorStop(.5, 'rgba(225,229,245,' + (hero ? .052 : .025) + ')');
      sheen.addColorStop(.56, 'rgba(96,129,197,' + (hero ? .025 : .012) + ')');
      sheen.addColorStop(1, 'rgba(145,166,224,0)');
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.moveTo(x - width * .12, 0); ctx.lineTo(x + width * .06, 0);
      ctx.lineTo(x + width * .44, height); ctx.lineTo(x + width * .22, height);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawFacets(t, hero) {
    if (width <= 850 && !hero) return;
    const box = prizeBox || { left: 0, top: height * .2, width: width * .45, height: height * .7 };
    const cx = hero && heroBox ? heroBox.cx : box.left + box.width * .47;
    const cy = hero && heroBox ? heroBox.cy : box.top + box.height * .5;
    const rx = hero && heroBox ? Math.min(width * .47, heroBox.rx * 1.06) : box.width * .54;
    const ry = hero && heroBox ? heroBox.ry * .98 : box.height * .49;
    const octagon = [[0,-1],[.72,-.44],[1,0],[.72,.44],[0,1],[-.72,.44],[-1,0],[-.72,-.44]];
    ctx.save();
    if (hero && heroBox) { ctx.beginPath();ctx.rect(0, heroBox.top, width, heroBox.bottom - heroBox.top);ctx.clip(); }
    for (let layer = 0; layer < 2; layer++) {
      const scale = 1 - layer * .07;
      const points = octagon.map(p => [cx + p[0] * rx * scale, cy + p[1] * ry * scale]);
      const path = new Path2D();
      points.forEach((p,i) => { if(i) path.lineTo(p[0],p[1]);else path.moveTo(p[0],p[1]); });
      path.closePath();
      metallicStroke(path, (hero ? .25 : .17) * (layer ? .5 : 1), layer ? .55 : .8, false);
      if (!layer) {
        points.forEach((p,i) => {
          const next = points[(i+1)%points.length];
          const shine = .018 + (.5 + .5*Math.sin(t*.25-i*.8)) * (hero ? .052 : .022);
          const gradient = ctx.createLinearGradient(p[0],p[1],next[0],next[1]);
          gradient.addColorStop(0,'rgba(176,193,227,0)');
          gradient.addColorStop(.52,'rgba(232,216,173,'+shine+')');
          gradient.addColorStop(1,'rgba(238,222,184,0)');
          ctx.fillStyle = gradient;
          ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(next[0],next[1]);
          ctx.lineTo(cx+(next[0]-cx)*.91,cy+(next[1]-cy)*.91);
          ctx.lineTo(cx+(p[0]-cx)*.91,cy+(p[1]-cy)*.91);ctx.closePath();ctx.fill();
        });
      }
    }
    const at = ((t * .036) % 1) * octagon.length, index = Math.floor(at), fraction = at - index;
    const p = octagon[index], next = octagon[(index+1)%octagon.length];
    const px = cx + (p[0]+(next[0]-p[0])*fraction)*rx;
    const py = cy + (p[1]+(next[1]-p[1])*fraction)*ry;
    star(px, py, hero ? 2.5 : 1.7, hero ? .56 : .33);
    ctx.restore();
  }

  function drawRibbons(t, hero) {
    const yBase = hero ? height * .85 : height * .88;
    const amplitude = Math.min(height * .12, 95);
    const mobile = width <= 850;
    for (let j = 0; j < 5; j++) {
      const path = new Path2D();
      for (let i = 0; i <= 105; i++) {
        const x = (i / 105) * (width + 200) - 100;
        const n = x / width;
        const y = yBase + Math.sin(n * 7.3 + t * .31 + j * .035) * amplitude +
          Math.sin(n * 3.2 - t * .15) * amplitude * .53 + (j - 2) * 4;
        if (!i) path.moveTo(x, y); else path.lineTo(x, y);
      }
      metallicStroke(path, (hero ? .76 : mobile ? .32 : .56) * (j === 2 ? 1 : .53), j === 2 ? 1.9 : .75, j === 2);
    }
    const nx = ((t * .048) % 1.25) - .1;
    const sx = nx * width;
    const sy = yBase + Math.sin(nx * 7.3 + t * .31 + .07) * amplitude + Math.sin(nx * 3.2 - t * .15) * amplitude * .53;
    star(sx, sy, hero ? 3.2 : 2.3, .65);
  }

  function taperedArc(point, start, span, thickness, alpha) {
    const sides = [[], []];
    for (let i = 0; i <= 42; i++) {
      const a = start + i / 42 * span;
      const p = point(a), next = point(a + .001);
      const dx = next[0] - p[0], dy = next[1] - p[1];
      const length = Math.hypot(dx, dy) || 1;
      const w = (.08 + Math.pow(Math.sin(i / 42 * Math.PI), 1.4)) * thickness;
      sides[0].push([p[0] - dy / length * w, p[1] + dx / length * w]);
      sides[1].push([p[0] + dy / length * w, p[1] - dx / length * w]);
    }
    const path = new Path2D();
    sides[0].concat(sides[1].reverse()).forEach((p, i) => { if (i) path.lineTo(p[0], p[1]); else path.moveTo(p[0], p[1]); });
    path.closePath();
    const from = point(start), to = point(start + span);
    const gradient = ctx.createLinearGradient(from[0], from[1], to[0], to[1]);
    gradient.addColorStop(0, 'rgba(125,77,26,' + alpha * .5 + ')');
    gradient.addColorStop(.24, 'rgba(214,165,73,' + alpha + ')');
    gradient.addColorStop(.48, 'rgba(255,244,197,' + alpha + ')');
    gradient.addColorStop(.6, 'rgba(216,166,69,' + alpha + ')');
    gradient.addColorStop(1, 'rgba(145,91,29,' + alpha * .55 + ')');
    ctx.fillStyle = gradient;
    ctx.fill(path);
  }

  function lens(x, y, radius, alpha) {
    const gradient = ctx.createLinearGradient(x - radius, y, x + radius, y);
    gradient.addColorStop(0, 'rgba(255,223,160,0)');
    gradient.addColorStop(.43, 'rgba(255,223,160,' + alpha * .15 + ')');
    gradient.addColorStop(.5, 'rgba(255,248,219,' + alpha + ')');
    gradient.addColorStop(.57, 'rgba(255,223,160,' + alpha * .15 + ')');
    gradient.addColorStop(1, 'rgba(255,223,160,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - .5, radius * 2, 1);
  }

  function drawOrbits(t, hero) {
    const mobile = width <= 850;
    if (mobile && !hero) return;
    const box = prizeBox || { left: 0, top: height * .2, width: width * .45, height: height * .7 };
    const cx = hero ? (heroBox ? heroBox.cx : width * .5) : box.left + box.width * .47;
    const cy = hero ? (heroBox ? heroBox.cy : height * .46) : box.top + box.height * .49;
    const baseR = hero ? (heroBox ? heroBox.rx : Math.min(width * .33, height * .38)) : Math.min(box.width * .49, box.height * .55);
    if (hero && heroBox) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, heroBox.top, width, heroBox.bottom - heroBox.top);
      ctx.clip();
    }
    const intro = hero && revealPhase === 'start' ? 1 + .18 * Math.max(0, 1 - revealClock / 2900) : 1;
    const speed = hero ? .23 : .13;
    for (let j = 0; j < 3; j++) {
      const tilt = Math.sin(t * .12 + j * 1.9) * (hero ? .045 : .17);
      const rx = Math.min(hero ? width * .46 : width, baseR * (1 + j * .055) * intro);
      const ry = (hero && heroBox ? heroBox.ry : baseR * (hero ? .65 : Math.min(1.38, box.height / box.width))) * (1 - j * .03);
      const verticalExtent = Math.hypot(rx * Math.sin(tilt), ry * .96 * Math.cos(tilt)) * 1.014;
      const verticalScale = hero && heroBox ? Math.min(1, heroBox.ry / verticalExtent) : 1;
      const angle = t * speed * (j % 2 ? -.68 : 1) + j * 2.1;
      const span = j === 0 ? TAU * .92 : TAU * .77;
      const point = a => {
        const uneven = 1 + .014 * Math.sin(a * 3 + t * .1 + j);
        const px = Math.cos(a) * rx * uneven;
        const py = Math.sin(a) * ry * (.86 + Math.cos(t * .13 + j) * .1) * uneven;
        return [cx + px * Math.cos(tilt) - py * Math.sin(tilt), cy + (px * Math.sin(tilt) + py * Math.cos(tilt)) * verticalScale];
      };
      const path = new Path2D();
      for (let i = 0; i <= 100; i++) {
        const p = point(angle + i / 100 * span);
        if (i) path.lineTo(p[0], p[1]); else path.moveTo(p[0], p[1]);
      }
      metallicStroke(path, (hero ? .75 : .48) - j * .1, j ? .85 : 1.6, j === 0 && hero);
      taperedArc(point, angle + .22, j === 1 ? 1.15 : .86, hero ? 3.6 - j * .65 : 2.8 - j * .45, hero ? .92 : .78);
      if (j === 0 || hero) {
        const p = point(angle + span);
        star(p[0], p[1], hero ? 3.4 : 2.1, hero ? .86 : .62);
        lens(p[0], p[1], hero ? 120 : 70, hero ? .8 : .55);
      }
      const highlight = new Path2D();
      for (let i = 0; i <= 28; i++) {
        const p = point(angle + .18 + i / 28 * .45);
        if (i) highlight.lineTo(p[0], p[1]); else highlight.moveTo(p[0], p[1]);
      }
      metallicStroke(highlight, hero ? .9 : .65, j ? 1.4 : 2.2, false);
    }
    if (hero && heroBox) ctx.restore();
  }

  function drawDust(t, hero) {
    particles.forEach((p, i) => {
      if (width <= 850 && !hero && i > 40) return;
      const x = (p.x * width + Math.sin(t * p.speed + p.phase) * 19 + width) % width;
      const y = (p.y * height - t * (2 + i % 3) + height * 8) % height;
      const alpha = .13 + (.5 + .5 * Math.sin(t * .85 + p.phase)) * .36;
      const quiet = !hero && x > width * .48 && y > height * .23 && y < height * .82 ? .2 : 1;
      if (p.flare) star(x, y, p.size, alpha * quiet);
      else {
        ctx.fillStyle = 'rgba(255,218,141,' + alpha * quiet + ')';
        ctx.beginPath(); ctx.arc(x, y, p.size, 0, TAU); ctx.fill();
      }
    });
  }

  function drawDrama(t) {
    if (!revealPhase || !heroBox || dramaStrength < .01 || isReduced()) return;
    const cx = heroBox.lockX, cy = heroBox.lockY;
    const gathering = dramaPhase === 'gather' || dramaPhase === 'suspense';
    ctx.save();
    ctx.beginPath();ctx.rect(0, heroBox.top, width, heroBox.bottom - heroBox.top);ctx.clip();
    if (gathering) {
      const duration = dramaPhase === 'suspense' ? 2100 : 2700;
      for (let i=0;i<36;i++) {
        const u=(dramaClock/duration+i*.071)%1;
        const a=i*2.39996+u*.48;
        const distance=(1-Math.pow(u,.82))*(heroBox.rx*(.82+(i%5)*.11));
        const x=cx+Math.cos(a)*distance;
        const y=cy+Math.sin(a)*distance*.38;
        const alpha=Math.sin(u*Math.PI)*.65*dramaStrength;
        const tail=12*(1-u);
        ctx.strokeStyle='rgba(239,201,125,'+alpha*.45+')';ctx.lineWidth=.75;
        ctx.beginPath();ctx.moveTo(x+Math.cos(a)*tail,y+Math.sin(a)*tail*.38);ctx.lineTo(x,y);ctx.stroke();
        if(i%8===0)star(x,y,1.8,alpha);else{ctx.fillStyle='rgba(255,230,174,'+alpha+')';ctx.beginPath();ctx.arc(x,y,.8+i%3*.45,0,TAU);ctx.fill();}
      }
    }
    const pulse=.5+.5*Math.sin(t*.7);
    glow(cx,cy,Math.min(width,height)*(.29+dramaStrength*.09),(.035+pulse*.025)*dramaStrength);
    /* Long, restrained stage beams remain behind the chest and never cross title copy. */
    for(let i=0;i<8;i++) {
      const a=i/8*TAU+Math.sin(t*.09)*.04;
      const length=heroBox.rx*1.35;
      const endX=cx+Math.cos(a)*length, endY=cy+Math.sin(a)*length*.3;
      const grad=ctx.createLinearGradient(cx,cy,endX,endY);
      grad.addColorStop(0,'rgba(250,220,158,0)');
      grad.addColorStop(.58,'rgba(250,220,158,'+(.055*dramaStrength)+')');
      grad.addColorStop(1,'rgba(250,220,158,0)');
      ctx.strokeStyle=grad;ctx.lineWidth=1+(i%2);
      ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(endX,endY);ctx.stroke();
    }
    ctx.restore();
  }

  function drawRevealBurst() {
    if (revealPhase !== 'open' || revealClock > 3400) return;
    const progress = revealClock / 3400;
    const eased = 1 - Math.pow(1 - progress, 3);
    const cx = heroBox ? heroBox.cx : width * .5, cy = heroBox ? heroBox.cy : height * .47;
    glow(cx, cy, Math.min(width, height) * .56, .22 * Math.sin(progress * Math.PI));
    for (let i = 0; i < 72; i++) {
      const a = i * 2.39996;
      const dist = (75 + (i % 12) * 31) * eased;
      const x = cx + Math.cos(a) * dist * 1.6;
      const y = cy + Math.sin(a) * dist * .85 - progress * 50;
      const alpha = Math.max(0, 1 - progress) * (.5 + i % 3 * .13);
      if (i % 7 === 0) star(x, y, 2.1, alpha);
      else { ctx.beginPath(); ctx.arc(x, y, 1 + i % 3 * .55, 0, TAU); ctx.fillStyle = 'rgba(255,227,160,' + alpha + ')'; ctx.fill(); }
    }
  }

  function paint() {
    if (!ctx || !width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const t = isReduced() ? 8 : clock / 1000;
    const hero = !!revealPhase;
    drawSilk(t, hero);
    drawFacets(t, hero);
    drawOrbits(t, hero);
    drawRibbons(t, hero);
    drawDust(t, hero);
    drawDrama(t);
    if (!isReduced()) drawRevealBurst();
    paints++;
  }

  function paintAward() {
    if(!awardCtx)return;
    const ac=awardCtx;ac.clearRect(0,0,600,600);
    if(!activeAward||isReduced())return;
    const time=awardClock/1000,rotation=-24*Math.PI/180,scale=600*.58/180;
    const fade=time<1.6?1:Math.max(0,1-(time-1.6)/.75);
    if(fade>0){
      keyOutline.forEach((point,i)=>{
        const delay=.06+(i%17)*.009;
        const u=Math.max(0,Math.min(1,(time-delay)/1.45));
        if(u<=0)return;
        const eased=1-Math.pow(1-u,3);
        const px=(point[0]-90)*scale,py=(point[1]-36)*scale;
        const tx=300+px*Math.cos(rotation)-py*Math.sin(rotation);
        const ty=300+px*Math.sin(rotation)+py*Math.cos(rotation);
        const angle=i*2.399963,reach=256+(i%7)*12;
        const startX=300+Math.cos(angle)*reach,startY=300+Math.sin(angle)*reach;
        const curve=Math.sin(u*Math.PI)*32;
        const x=startX+(tx-startX)*eased+Math.cos(angle+1.6)*curve;
        const y=startY+(ty-startY)*eased+Math.sin(angle+1.6)*curve;
        const alpha=Math.min(1,u*7)*fade*(.48+(i%4)*.13);
        ac.strokeStyle='rgba(244,202,112,'+alpha*.35+')';ac.lineWidth=.8;
        ac.beginPath();ac.moveTo(x+(startX-tx)*(1-eased)*.055,y+(startY-ty)*(1-eased)*.055);ac.lineTo(x,y);ac.stroke();
        ac.fillStyle='rgba(255,236,183,'+alpha+')';
        ac.beginPath();ac.arc(x,y,1.1+(i%4)*.32,0,TAU);ac.fill();
      });
    }
    if(time>1.3){
      for(let i=0;i<12;i++){
        const a=i/12*TAU+time*.23,rad=222+Math.sin(time+i)*8;
        const x=300+Math.cos(a)*rad,y=300+Math.sin(a)*rad;
        const alpha=Math.min(1,time-1.3)*(.16+.22*(.5+.5*Math.sin(time*1.4+i)));
        ac.fillStyle='rgba(255,230,174,'+alpha+')';ac.beginPath();ac.arc(x,y,i%4===0?2:1,0,TAU);ac.fill();
      }
    }
  }

  function showNext() {
    if (activeAward || !queue.length || !canAward()) return;
    const payload = queue.shift();
    activeAward = payload;
    awardClock = 0;
    resize();
    const ru = langIsRussian();
    awardHeading.textContent = text(payload.heading || (payload.count > 1 ? (ru ? 'НОВЫЕ КЛЮЧИ СВЕТА' : 'מפתחות חדשים של אור') : (ru ? 'ЕЩЁ ОДИН КЛЮЧ СВЕТА' : 'עוד מפתח של אור')));
    awardName.textContent = text(payload.name, 90);
    awardKeyId.textContent = text(payload.keyLabel);
    awardKeyId.hidden = !payload.keyLabel;
    awardDetail.textContent = text(payload.detail || (ru ? 'Спасибо за ваш свет' : 'תודה על האור שהוספתם'));
    awardDemo.textContent = text(payload.demoLabel, 100);
    awardDemo.hidden = !payload.demoLabel;
    awardKey.innerHTML = global.TreasureArt ? global.TreasureArt.key('gala-new-key-' + Date.now()) : '';
    paintAward();
    awardEl.classList.remove('is-active', 'is-leaving');
    awardEl.hidden = false;
    void awardEl.offsetWidth;
    awardEl.classList.add('is-active');
    schedule();
  }

  function award(payload) {
    mount();
    const item = payload || {};
    if (!text(item.name, 90)) return;
    queue.push({ name: text(item.name, 90), keyLabel: text(item.keyLabel), count: Math.max(1, Number(item.count) || 1), heading: text(item.heading), detail: text(item.detail), demoLabel: text(item.demoLabel) });
    if (queue.length > 4) queue.shift();
    showNext();
    schedule();
  }

  function clear() {
    queue = [];
    activeAward = null;
    awardClock = 0;
    if (awardEl) { awardEl.hidden = true; awardEl.classList.remove('is-active', 'is-leaving'); }
    if (awardCtx) awardCtx.clearRect(0,0,600,600);
  }

  function setDrama(options) {
    mount();
    const phase=options&&options.phase;
    if(!['idle','gather','attempt','suspense','winner'].includes(phase))return;
    if(phase!==dramaPhase){
      dramaPhase=phase;dramaClock=0;
      doc.body.dataset.galaDrama=phase;
    }
    dramaProgress=Math.max(0,Math.min(1,Number(options.progress)||0));
    dramaTarget=({idle:0,gather:.55,attempt:.42,suspense:1,winner:1.15})[phase]*(.85+.15*dramaProgress);
    if(isReduced()){dramaStrength=dramaTarget;paint();}
    schedule();
  }

  function reveal(options) {
    mount();
    const phase = options && options.phase;
    if (phase === 'close') {
      revealPhase = '';
      revealClock = 0;
      setDrama({phase:'idle'});
      if (winnerScene) winnerScene.classList.remove('is-opening', 'is-open');
      ambientHost.append(canvas);
      canvas.classList.remove('gala-backdrop--winner');
      doc.body.classList.remove('gala-winner-active', 'gala-static-reveal');
      resize();
      showNext();
    } else if (phase === 'start') {
      clear();
      revealPhase = 'start';
      revealClock = 0;
      setDrama({phase:'gather'});
      if (winnerScene) { winnerScene.classList.remove('is-open'); winnerScene.classList.add('is-opening'); winnerScene.prepend(canvas); }
      canvas.classList.add('gala-backdrop--winner');
      doc.body.classList.remove('gala-static-reveal');
      doc.body.classList.add('gala-winner-active');
      measureHero();
      paint();
    } else if (phase === 'open') {
      revealPhase = 'open';
      revealClock = 0;
      setDrama({phase:'winner'});
      if (winnerScene) { winnerScene.classList.remove('is-opening'); winnerScene.classList.add('is-open'); }
      doc.body.classList.toggle('gala-static-reveal', isStopped() || isReduced());
      measureHero();
      paint();
    }
    schedule();
  }

  function setPaused(value) {
    paused = !!value;
    sync();
  }

  function enter() {
    mount();
    if (isReduced() || isStopped()) return;
    entranceClock = 3000;
    doc.body.classList.remove('gala-entering');
    void doc.body.offsetWidth;
    doc.body.classList.add('gala-entering');
    schedule();
  }

  global.TreasureGala = Object.freeze({
    mount: mount, setPaused: setPaused, enter: enter, award: award, clear: clear, reveal: reveal, setDrama: setDrama,
    getState: function () { return { mounted: mounted, paused: isStopped(), reduced: isReduced(), active: !!activeAward, queued: queue.length, phase: revealPhase, paints: paints, framePending: !!frame, heroBounds: heroBox && Object.assign({}, heroBox), drama:{phase:dramaPhase,progress:dramaProgress} }; }
  });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})(window);
