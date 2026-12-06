/* Maor · the key ceremony. The winner is supplied by the raffle engine.
   This module presents a saved result; it never draws, saves or changes keys. */
(function (global) {
  'use strict';
  const doc = document;
  const TAU = Math.PI * 2;
  const motionQuery = global.matchMedia('(prefers-reduced-motion: reduce)');
  let state = null, frame = 0, last = 0, serial = 0;
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const mix = (a, b, p) => a + (b - a) * p;
  const smooth = p => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  const easeOut = p => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  const copy = {
    he: { gathering: 'המפתחות מתאספים', opening: 'איזה מפתח יפתח את האוצר?', trying: 'המפתח מתקרב למנעול', locked: 'התיבה עדיין נעולה', searching: 'ממשיכים לחפש את מפתח האור', converging: 'האור מתכנס למפתח אחד', final: 'רגע אחד של אור…', turning: 'המפתח מסתובב…', found: 'המפתח הזוכה נמצא', count: n => n.toLocaleString('he-IL') + ' מפתחות בהגרלה', only: 'מפתח אחד משתתף', key: 'מפתח', preview: 'תצוגת הנפשה' },
    ru: { gathering: 'КЛЮЧИ СОБИРАЮТСЯ', opening: 'КАКОЙ КЛЮЧ ОТКРОЕТ СОКРОВИЩЕ?', trying: 'КЛЮЧ ПРИБЛИЖАЕТСЯ К ЗАМКУ', locked: 'СУНДУК ЕЩЁ ЗАКРЫТ', searching: 'ИЩЕМ КЛЮЧ СВЕТА', converging: 'СВЕТ СОБИРАЕТСЯ В ОДИН КЛЮЧ', final: 'ОДНО МГНОВЕНИЕ СВЕТА…', turning: 'КЛЮЧ ПОВОРАЧИВАЕТСЯ…', found: 'СЧАСТЛИВЫЙ КЛЮЧ НАЙДЕН', count: n => 'Ключей в розыгрыше: ' + n.toLocaleString('ru-RU'), only: 'Участвует один ключ', key: 'Ключ', preview: 'Предпросмотр анимации' }
  };

  function make(tag, className, parent) {
    const node = doc.createElement(tag);
    node.className = className;
    if (parent) parent.append(node);
    return node;
  }
  function hash(value) {
    let h = 2166136261;
    for (const c of value) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function text(value) { return String(value == null ? '' : value).slice(0, 100); }
  function stopped() { return !state || state.paused || doc.hidden || doc.body.classList.contains('motion-paused'); }
  function reduced() { return motionQuery.matches || !!(state && state.reduced); }
  function setStatus(label, id, name, locked) {
    if (!state) return;
    const signature = [label, id, name, locked].join('|');
    if (signature === state.statusSignature) return;
    state.statusSignature = signature;
    state.statusLabel.textContent = label || '';
    state.statusId.textContent = id || '';
    state.statusName.textContent = name || '';
    state.statusId.hidden = !id;
    state.statusName.hidden = !name;
    state.status.classList.toggle('is-locked', !!locked);
  }

  function chooseCandidates(keys, winnerKeyId) {
    const remaining = keys.filter(key => key.id !== winnerKeyId);
    const count = Math.min(6, remaining.length);
    if (!count) return [];
    // This order is decorative and reproducible. It has no effect on the result.
    const start = hash(winnerKeyId + ':' + keys.length) % remaining.length;
    return Array.from({ length: count }, (_, i) => remaining[(start + Math.floor(i * remaining.length / count)) % remaining.length]);
  }

  function play(options) {
    const input = options || {};
    const keys = [], seen = new Set();
    for (const key of Array.isArray(input.keys) ? input.keys : []) {
      if (!key || !key.id) continue;
      const clean = { id: text(key.id), name: text(key.name), donorId: text(key.donorId) };
      if (seen.has(clean.id)) continue;
      seen.add(clean.id); keys.push(clean);
    }
    const winnerKeyId = text(input.winner && input.winner.keyId);
    const winnerKey = keys.find(key => key.id === winnerKeyId);
    if (!winnerKey) throw new Error('The saved winning key must belong to the frozen raffle list.');
    const stage = doc.getElementById('winnerStage');
    const chest = doc.getElementById('winnerChest');
    if (!stage || !chest) throw new Error('The treasure ceremony stage is unavailable.');
    cancel();
    serial++;
    const attempts = chooseCandidates(keys, winnerKeyId);
    const intro = attempts.length ? 1800 : 800;
    const durations = attempts.map((key, index) => 1050 + Math.round(900 * Math.pow((index + 1) / attempts.length, 1.65)));
    const attemptStarts = [];
    let cursor = intro;
    durations.forEach(duration => { attemptStarts.push(cursor); cursor += duration; });
    const gatherStart = cursor, gatherDuration = attempts.length ? 1900 : 900;
    const winnerStart = gatherStart + gatherDuration, winnerDuration = 2450;
    const unlockAt = winnerStart + winnerDuration;
    const ambient = make('div', 'draw-ambient', stage);
    ambient.id = 'drawCeremony';
    ambient.setAttribute('aria-hidden', 'true');
    const canvas = make('canvas', 'draw-particles', ambient);
    const fleetHost = make('div', 'draw-fleet', ambient);
    const overlay = make('div', 'draw-overlay', stage);
    overlay.setAttribute('aria-hidden', 'true');
    const lockHalo = make('div', 'draw-lock-halo', overlay);
    lockHalo.innerHTML = '<i></i><i></i><i></i><span>✦</span>';
    const hero = make('div', 'draw-hero-key', overlay);
    hero.innerHTML = global.TreasureArt.key('draw-hero-' + serial);
    const status = make('div', 'draw-status', stage);
    status.id = 'drawStatus';
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    const statusLabel = make('p', 'draw-status-label', status);
    const statusId = make('strong', 'draw-status-id', status); statusId.dir = 'ltr';
    const statusName = make('p', 'draw-status-name', status); statusName.dir = 'auto';
    const poolCaption = make('p', 'draw-pool-caption', status);
    const trace = make('div', 'draw-trace', status);
    const traceFill = make('span', '', trace);
    const lang = input.lang === 'ru' ? 'ru' : 'he', words = copy[lang];
    const fleetSize = Math.min(keys.length, 18);
    const fleet = Array.from({ length: fleetSize }, (_, i) => {
      const key = keys[Math.floor(i * keys.length / fleetSize)];
      const node = make('div', 'draw-orbit-key', fleetHost);
      node.innerHTML = global.TreasureArt.key('draw-fleet-' + serial + '-' + i);
      const label = make('span', '', node); label.dir = 'ltr'; label.textContent = key.id;
      return { node: node, id: key.id, index: i };
    });
    const points = Array.from({ length: 150 }, (_, i) => {
      const a = i * 2.39996323;
      let x, y;
      if (i < 86) { const r = i % 2 ? 25 : 16; x = 35 + Math.cos(a) * r; y = 33 + Math.sin(a) * r; }
      else if (i < 126) { x = 58 + (i - 86) / 39 * 109; y = i % 2 ? 29 : 39; }
      else { x = [142, 152, 161, 169][i % 4]; y = 27 + ((i * 13) % 25); }
      return { a: a, radius: .55 + ((i * 31) % 100) / 160, keyX: x / 180, keyY: y / 72, size: .7 + i % 4 * .42, phase: (i * 17 % 100) / 100 };
    });
    state = {
      stage, chest, ambient, overlay, canvas, ctx: canvas.getContext('2d'), fleetHost, fleet, hero, lockHalo, status, statusLabel, statusId, statusName, poolCaption, traceFill, points,
      keys, winnerKey, attempts, durations, attemptStarts, intro, gatherStart, gatherDuration, winnerStart, winnerDuration, unlockAt,
      duration: unlockAt + 2600, elapsed: 0, currentAttempt: -1, phase: 'intro', statusSignature: '',
      words, lang, paused: !!input.paused, reduced: !!input.reduced, preview: !!input.preview,
      onUnlock: typeof input.onUnlock === 'function' ? input.onUnlock : function () {}, unlocked: false, lastPaint: -100,
      width: 0, height: 0, geometry: null, ctxScale: 1
    };
    poolCaption.textContent = keys.length === 1 ? words.only : words.count(keys.length);
    stage.classList.add('draw-ceremony');
    stage.classList.remove('draw-revealed');
    stage.dataset.drawPhase = 'intro';
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
    measure();
    setStatus(words.gathering, '', '', false);
    global.TreasureGala?.setDrama?.({ phase: 'gather', progress: 0 });
    if (reduced()) {
      ambient.hidden = true; overlay.hidden = true; status.hidden = true;
      finishUnlock();
      if (state) { state.phase = 'complete'; stage.dataset.drawPhase = 'complete'; }
      return true;
    }
    render(0);
    sync();
    return true;
  }

  function measure() {
    if (!state) return;
    const s = state, stageRect = s.stage.getBoundingClientRect(), chestRect = s.chest.getBoundingClientRect();
    const person = s.stage.querySelector('.winner-person');
    const personRect = person ? person.getBoundingClientRect() : null;
    const title = doc.getElementById('winnerPrize');
    const titleRect = title ? title.getBoundingClientRect() : null;
    s.width = Math.max(1, stageRect.width); s.height = Math.max(1, stageRect.height);
    // Both treasure images use the same contained 1774×887 canvas and lock.
    const imageW = Math.min(chestRect.width, chestRect.height * 2), imageH = imageW / 2;
    const imageLeft = chestRect.left - stageRect.left + (chestRect.width - imageW) / 2;
    const imageTop = chestRect.top - stageRect.top + (chestRect.height - imageH) / 2;
    const lockX = imageLeft + imageW * .469, lockY = imageTop + imageH * .423;
    const small = s.width <= 600;
    const keyW = clamp(s.width * .18, small ? 118 : 175, 245);
    const titleBottom = titleRect ? titleRect.bottom - stageRect.top : 100;
    const statusY = personRect ? personRect.top - stageRect.top + 6 : Math.min(s.height * .73, imageTop + imageH + 10);
    s.geometry = {
      lockX, lockY, imageLeft, imageTop, imageW, imageH, keyW, keyH: keyW * .4,
      fleetX: s.width / 2, fleetY: imageTop + imageH * .55,
      fleetRX: Math.max(s.width * .36, imageW * .62), fleetRY: Math.max(74, Math.min(imageH * .72, s.height * .24)),
      gatherX: lockX - keyW * .12, gatherY: lockY + Math.min(imageH * .47, 105),
      statusY: clamp(statusY, titleBottom + 150, s.height - 155), titleBottom,
      flyLeft: -keyW * .25, flyRight: s.width + keyW * .25
    };
    s.hero.style.width = keyW + 'px';
    s.lockHalo.style.left = lockX + 'px'; s.lockHalo.style.top = lockY + 'px';
    s.status.style.top = s.geometry.statusY + 'px';
    s.ctxScale = Math.min(global.devicePixelRatio || 1, 1.5);
    s.canvas.width = Math.round(s.width * s.ctxScale); s.canvas.height = Math.round(s.height * s.ctxScale);
    if (s.ctx) s.ctx.setTransform(s.ctxScale, 0, 0, s.ctxScale, 0, 0);
    const orbitSize = small ? 76 : clamp(s.width * .078, 88, 125);
    for (const entry of s.fleet) entry.node.style.width = orbitSize + 'px';
    if (s.geometry) render(s.elapsed);
  }

  function positionHero(x, y, angle, scale, opacity, turn) {
    const s = state, g = s.geometry;
    s.hero.style.left = (x - g.keyW * .94) + 'px';
    s.hero.style.top = (y - g.keyH * .47) + 'px';
    s.hero.style.transform = 'rotate(' + angle.toFixed(3) + 'deg) rotateX(' + (turn || 0).toFixed(3) + 'deg) scale(' + scale.toFixed(4) + ')';
    s.hero.style.opacity = clamp(opacity, 0, 1).toFixed(3);
  }
  function bezier(a, b, c, d, p) { const q = 1 - p; return q * q * q * a + 3 * q * q * p * b + 3 * q * p * p * c + p * p * p * d; }
  function setPhase(phase) {
    if (state.phase === phase) return;
    state.phase = phase; state.stage.dataset.drawPhase = phase;
  }

  function render(elapsed) {
    const s = state;
    if (!s || !s.geometry) return;
    const g = s.geometry, seconds = elapsed / 1000;
    s.traceFill.style.transform = 'scaleX(' + clamp(elapsed / s.unlockAt, 0, 1).toFixed(4) + ')';
    const fleetFade = elapsed < s.gatherStart ? 1 : 1 - smooth((elapsed - s.gatherStart) / 700);
    for (const entry of s.fleet) {
      const angle = entry.index / s.fleet.length * TAU + seconds * (.44 - Math.min(elapsed / s.unlockAt, 1) * .22);
      const depth = (Math.sin(angle) + 1) / 2;
      const x = g.fleetX + Math.cos(angle) * g.fleetRX;
      const y = g.fleetY + Math.sin(angle) * g.fleetRY;
      const inFront = depth > .52;
      const at = s.currentAttempt >= 0 ? s.attempts[s.currentAttempt]?.id : null;
      const centerBand = 1 - smooth((Math.abs(x - s.width / 2) - Math.min(s.width * .23, 220)) / 90);
      const statusBand = smooth((y - g.statusY + 55) / 35) * (1 - smooth((y - g.statusY - 110) / 45));
      const copyClearance = 1 - centerBand * statusBand * .88;
      entry.node.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-50%,-50%) rotate(' + (Math.sin(angle * 2) * 17 - 8).toFixed(2) + 'deg) scale(' + (.58 + depth * .39).toFixed(3) + ')';
      entry.node.style.opacity = (fleetFade * copyClearance * (entry.id === at ? .09 : .17 + depth * .47) * smooth(elapsed / 1100)).toFixed(3);
      entry.node.style.zIndex = inFront ? '2' : '0';
    }
    s.chest.style.setProperty('--draw-shake', '0px');
    s.lockHalo.style.opacity = '0';
    s.lockHalo.style.setProperty('--lock-pulse', '1');
    s.hero.classList.remove('is-final');
    if (elapsed < s.intro) {
      setPhase('intro');
      positionHero(g.lockX, g.lockY, 0, 1, 0, 0);
      setStatus(s.words.gathering, '', '', false);
      global.TreasureGala?.setDrama?.({ phase: 'gather', progress: elapsed / s.intro });
    } else if (elapsed < s.gatherStart) {
      let index = 0;
      for (let i = 0; i < s.attemptStarts.length; i++) if (elapsed >= s.attemptStarts[i]) index = i;
      s.currentAttempt = index;
      const key = s.attempts[index], p = clamp((elapsed - s.attemptStarts[index]) / s.durations[index], 0, 1);
      const side = index % 2 ? 1 : -1;
      const startX = side < 0 ? g.flyLeft : g.flyRight;
      const startY = g.lockY + (index % 2 ? 80 : 130);
      const endX = g.lockX, endY = g.lockY;
      if (p < .44) {
        setPhase('approach');
        const q = easeOut(p / .44);
        const x = bezier(startX, mix(startX, endX, .24), endX - side * 85, endX, q);
        const y = bezier(startY, startY + 45, endY - 38, endY, q);
        positionHero(x, y, mix(side * 28, -2, q), mix(.7, 1, q), Math.min(1, p * 10), 0);
        setStatus(s.words.trying, key.id, key.name, false);
      } else if (p < .73) {
        setPhase('locked');
        const q = (p - .44) / .29;
        const struggle = Math.sin(q * Math.PI * 5) * Math.sin(q * Math.PI);
        positionHero(endX + struggle * 1.7, endY, struggle * 11, 1, 1, Math.abs(struggle) * 18);
        s.chest.style.setProperty('--draw-shake', (struggle * 2.3).toFixed(2) + 'px');
        s.lockHalo.style.opacity = (.3 + Math.sin(q * Math.PI) * .5).toFixed(3);
        s.lockHalo.style.setProperty('--lock-pulse', (1 + q * .6).toFixed(3));
        setStatus(s.words.locked, key.id, key.name, true);
      } else {
        setPhase('recoil');
        const q = smooth((p - .73) / .27);
        positionHero(mix(endX, endX - side * Math.min(s.width * .27, 360), q), endY + q * 135, mix(-2, side * 36, q), mix(1, .52, q), 1 - q, 0);
        setStatus(s.words.locked, key.id, key.name, true);
      }
      global.TreasureGala?.setDrama?.({ phase: 'attempt', progress: p });
    } else if (elapsed < s.winnerStart) {
      setPhase('converging'); s.currentAttempt = -1;
      const p = clamp((elapsed - s.gatherStart) / s.gatherDuration, 0, 1);
      positionHero(g.gatherX, g.gatherY, -27, 1.1, smooth((p - .55) / .45), 0);
      s.hero.classList.add('is-final');
      setStatus(s.words.converging, '', '', false);
      global.TreasureGala?.setDrama?.({ phase: 'gather', progress: p });
    } else if (elapsed < s.unlockAt) {
      const p = clamp((elapsed - s.winnerStart) / s.winnerDuration, 0, 1);
      s.hero.classList.add('is-final');
      if (p < .48) {
        setPhase('final-approach');
        const q = smooth(p / .48);
        positionHero(mix(g.gatherX, g.lockX, q), bezier(g.gatherY, g.gatherY - 8, g.lockY - 26, g.lockY, q), mix(-27, 0, q), mix(1.1, 1, q), 1, 0);
        setStatus(s.words.final, '', '', false);
      } else {
        setPhase('turning');
        const q = smooth((p - .48) / .52);
        positionHero(g.lockX, g.lockY, q * 82, mix(1, .42, q), 1 - smooth((q - .7) / .3), Math.sin(q * Math.PI) * 26);
        s.lockHalo.style.opacity = (q * .9).toFixed(3);
        s.lockHalo.style.setProperty('--lock-pulse', (1 + q * 1.9).toFixed(3));
        setStatus(s.words.turning, '', '', false);
      }
      global.TreasureGala?.setDrama?.({ phase: 'suspense', progress: p });
    } else {
      if (!s.unlocked) finishUnlock();
      if (state !== s) return;
      setPhase(elapsed >= s.duration ? 'complete' : 'revealed');
      const p = clamp((elapsed - s.unlockAt) / 2600, 0, 1);
      positionHero(g.lockX, g.lockY, 82, .42, 0, 0);
      s.status.style.opacity = '0';
      s.lockHalo.style.opacity = Math.max(0, 1 - p * 2).toFixed(3);
      s.lockHalo.style.setProperty('--lock-pulse', (2.9 + p * 3).toFixed(3));
      global.TreasureGala?.setDrama?.({ phase: 'winner', progress: p });
    }
    if (elapsed - s.lastPaint >= 1000 / 30 || elapsed === 0) { paint(elapsed); s.lastPaint = elapsed; }
  }

  function particleTarget(point) {
    const g = state.geometry, angle = -27 / 180 * Math.PI;
    const x = (point.keyX - .94) * g.keyW * 1.1;
    const y = (point.keyY - .47) * g.keyH * 1.1;
    return [g.gatherX + x * Math.cos(angle) - y * Math.sin(angle), g.gatherY + x * Math.sin(angle) + y * Math.cos(angle)];
  }
  function star(ctx, x, y, r, alpha) {
    ctx.fillStyle = 'rgba(255,235,185,' + alpha + ')';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    if (r > 1.5) {
      ctx.strokeStyle = 'rgba(255,235,185,' + alpha * .45 + ')'; ctx.lineWidth = .65;
      ctx.beginPath(); ctx.moveTo(x - r * 3.5, y); ctx.lineTo(x + r * 3.5, y); ctx.moveTo(x, y - r * 3.5); ctx.lineTo(x, y + r * 3.5); ctx.stroke();
    }
  }
  function paint(elapsed) {
    const s = state, ctx = s.ctx, g = s.geometry;
    if (!ctx) return;
    ctx.clearRect(0, 0, s.width, s.height);
    if (elapsed >= s.gatherStart && elapsed < s.winnerStart + 180) {
      const p = clamp((elapsed - s.gatherStart) / s.gatherDuration, 0, 1), q = easeOut(p);
      for (const particle of s.points) {
        const target = particleTarget(particle);
        const radius = Math.max(s.width, s.height) * particle.radius;
        const a = particle.a + (1 - q) * 1.1;
        const startX = s.width / 2 + Math.cos(a) * radius, startY = s.height / 2 + Math.sin(a) * radius * .65;
        const x = mix(startX, target[0], q), y = mix(startY, target[1], q);
        const opacity = Math.sin(Math.PI * Math.min(p, .85)) * .88 + (p > .8 ? .12 : 0);
        const trail = Math.max(0, 1 - p) * 23;
        ctx.strokeStyle = 'rgba(247,205,121,' + opacity * .28 + ')'; ctx.lineWidth = .7;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * trail, y + Math.sin(a) * trail); ctx.stroke();
        star(ctx, x, y, particle.size, opacity);
      }
    }
    if (s.phase === 'locked') {
      const seed = s.currentAttempt + 1;
      for (let i = 0; i < 13; i++) {
        const t = ((elapsed * .0014 + i * .17) % 1);
        const a = i * 2.4 + seed;
        const radius = 9 + t * 38;
        star(ctx, g.lockX + Math.cos(a) * radius, g.lockY + Math.sin(a) * radius * .7, .8 + i % 3 * .4, (1 - t) * .67);
      }
    }
    if (elapsed >= s.unlockAt) {
      const p = clamp((elapsed - s.unlockAt) / 2400, 0, 1), q = easeOut(p);
      const burst = ctx.createRadialGradient(g.lockX, g.lockY, 0, g.lockX, g.lockY, Math.max(1, 70 + q * s.width * .35));
      burst.addColorStop(0, 'rgba(255,233,178,' + Math.max(0, .24 * (1 - p)) + ')'); burst.addColorStop(.4, 'rgba(242,192,87,' + Math.max(0, .08 * (1 - p)) + ')'); burst.addColorStop(1, 'rgba(242,192,87,0)');
      ctx.fillStyle = burst; ctx.fillRect(0, 0, s.width, s.height);
      for (let i = 0; i < 95; i++) {
        const a = i * 2.39996, distance = (80 + i % 17 * 21) * q;
        const x = g.lockX + Math.cos(a) * distance * 1.4, y = g.lockY + Math.sin(a) * distance * .85 + p * p * 100;
        star(ctx, x, y, .7 + i % 4 * .48, Math.max(0, 1 - p) * .86);
      }
    }
  }

  function finishUnlock() {
    const s = state;
    if (!s || s.unlocked) return;
    s.unlocked = true;
    s.stage.classList.add('draw-revealed');
    s.stage.dataset.drawPhase = 'revealed';
    s.status.hidden = true;
    global.TreasureGala?.setDrama?.({ phase: 'winner', progress: 0 });
    s.onUnlock();
  }
  function tick(ts) {
    frame = 0;
    if (!state || stopped()) { last = 0; return; }
    if (reduced()) {
      const current = state;
      current.ambient.hidden = true; current.overlay.hidden = true; current.status.hidden = true;
      finishUnlock();
      if (state === current) { current.phase = 'complete'; current.stage.dataset.drawPhase = 'complete'; }
      return;
    }
    const delta = last ? Math.min(ts - last, 70) : 0; last = ts;
    state.elapsed += delta;
    if (state.stage.hidden) { cancel(); return; }
    render(state.elapsed);
    if (state && state.phase !== 'complete') frame = requestAnimationFrame(tick);
    else last = 0;
  }
  function sync() {
    if (!state) return;
    const pause = stopped();
    state.stage.classList.toggle('draw-motion-paused', pause);
    if (pause) { cancelAnimationFrame(frame); frame = 0; last = 0; }
    else if (!frame && state.phase !== 'complete') frame = requestAnimationFrame(tick);
  }
  function setPaused(value) { if (state) { state.paused = !!value; sync(); } }
  function cancel() {
    cancelAnimationFrame(frame); frame = 0; last = 0;
    if (!state) return;
    const previous = state; state = null;
    previous.stage.classList.remove('draw-ceremony', 'draw-revealed', 'draw-motion-paused');
    delete previous.stage.dataset.drawPhase;
    previous.chest.style.removeProperty('--draw-shake');
    previous.ambient.remove(); previous.overlay.remove(); previous.status.remove();
    global.TreasureGala?.setDrama?.({ phase: 'idle', progress: 0 });
  }
  global.addEventListener('resize', measure, { passive: true });
  doc.addEventListener('visibilitychange', sync);
  motionQuery.addEventListener('change', sync);
  global.TreasureDraw = Object.freeze({
    play, cancel, setPaused,
    getState: () => state ? { active: state.phase !== 'complete', phase: state.phase, elapsed: Math.round(state.elapsed), duration: state.duration, paused: stopped(), reduced: reduced(), participatingKeys: state.keys.length, attemptedKeys: state.attempts.map(key => key.id), unlockCalled: state.unlocked, framePending: !!frame } : { active: false, phase: 'idle' }
  });
})(window);
