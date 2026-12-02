(() => {
  'use strict';

  /* =========================================================
     1. Theme, Cursor Glow & Scroll Reveal
     ========================================================= */
  const htmlEl = document.documentElement;
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = document.getElementById('themeIcon');
  const cursorGlow = document.getElementById('cursorGlow');

  themeToggle.addEventListener('click', () => {
    const next = htmlEl.dataset.theme === 'dark' ? 'light' : 'dark';
    htmlEl.dataset.theme = next;
    themeIcon.textContent = next === 'dark' ? '◐' : '☀';
  });

  window.addEventListener('pointermove', (e) => {
    cursorGlow.style.left = `${e.clientX}px`;
    cursorGlow.style.top = `${e.clientY}px`;
  }, { passive: true });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

  /* =========================================================
     2. Hero Interactive Neural Particle Field
     ========================================================= */
  const heroCanvas = document.getElementById('heroCanvas');
  const ctx = heroCanvas.getContext('2d');
  const fpsCounter = document.getElementById('fpsCounter');
  const nodeCounter = document.getElementById('nodeCounter');
  const pauseCanvasBtn = document.getElementById('pauseCanvasBtn');
  const shockwaveBtn = document.getElementById('shockwaveBtn');

  let fieldMode = 'constellation';
  let handForceMode = 'attract';
  let paused = false;
  let width = 0;
  let height = 0;
  let particles = [];
  const pointer = { x: -9999, y: -9999, active: false };
  const shockwaves = [];

  // Webcam + MediaPipe 5-Finger Hand Tracking state
  const cameraToggleBtn = document.getElementById('cameraToggleBtn');
  const cameraSelect = document.getElementById('cameraSelect');
  const pipCameraSelect = document.getElementById('pipCameraSelect');
  const camPip = document.getElementById('camPip');
  const webcamVideo = document.getElementById('webcamVideo');
  const handStatus = document.getElementById('handStatus');
  const fingerCounter = document.getElementById('fingerCounter');

  const FINGERTIP_IDS = [4, 8, 12, 16, 20];
  const FINGER_COLORS = ['#38bdf8', '#34d399', '#818cf8', '#fbbf24', '#f472b6'];
  const FINGER_NAMES = ['拇指', '食指', '中指', '無名指', '小指'];
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
  ];

  let camStream = null;
  let handsDetector = null;
  let camRunning = false;
  let selectedDeviceId = '';
  let trackedHands = [];
  let activeFingers = [];
  let lastPinchAt = 0;

  async function refreshCameraList(activeDeviceId = '') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');
    const populate = (sel) => {
      sel.innerHTML = '';
      videoInputs.forEach((d, idx) => {
        const opt = document.createElement('option');
        opt.value = d.deviceId;
        opt.textContent = d.label || `攝影機 ${idx + 1}`;
        if (activeDeviceId && d.deviceId === activeDeviceId) opt.selected = true;
        sel.appendChild(opt);
      });
    };
    populate(cameraSelect);
    populate(pipCameraSelect);
    if (videoInputs.length > 0) {
      cameraSelect.hidden = false;
    }
    return videoInputs;
  }

  function handleCameraSwitch(newDeviceId) {
    selectedDeviceId = newDeviceId;
    cameraSelect.value = newDeviceId;
    pipCameraSelect.value = newDeviceId;
    if (camRunning) {
      startCameraTracking(newDeviceId);
    }
  }

  cameraSelect.addEventListener('change', (e) => handleCameraSwitch(e.target.value));
  pipCameraSelect.addEventListener('change', (e) => handleCameraSwitch(e.target.value));

  document.getElementById('handForceGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#handForceGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    handForceMode = btn.dataset.force;
  });

  async function stopCameraTracking() {
    camRunning = false;
    trackedHands = [];
    activeFingers = [];
    fingerCounter.textContent = '0';
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    webcamVideo.srcObject = null;
    camPip.hidden = true;
    cameraToggleBtn.textContent = '📷 啟動鏡頭五指互動';
  }

  async function startCameraTracking(requestedDeviceId = selectedDeviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      handStatus.textContent = '此瀏覽器不支援攝影機存取';
      camPip.hidden = false;
      return;
    }
    if (typeof window.Hands !== 'function') {
      alert('手部追蹤模型尚未載入完成，請稍候再試。');
      return;
    }
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    cameraToggleBtn.textContent = '⏳ 啟動鏡頭中…';
    try {
      const videoConstraints = requestedDeviceId
        ? { deviceId: { exact: requestedDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
        : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' };

      camStream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false
      });

      const activeTrack = camStream.getVideoTracks()[0];
      const activeSettings = activeTrack && activeTrack.getSettings ? activeTrack.getSettings() : {};
      selectedDeviceId = activeSettings.deviceId || requestedDeviceId || '';
      const videoInputs = await refreshCameraList(selectedDeviceId);

      // If no specific camera was requested and the default picked a virtual camera (e.g. OBS / Virtual / DroidCam),
      // automatically switch to the first physical webcam if one exists.
      if (!requestedDeviceId && activeTrack && /virtual|obs|snap|ndi|manycam|ivcam|droidcam/i.test(activeTrack.label)) {
        const physical = videoInputs.find((d) => d.deviceId && !/virtual|obs|snap|ndi|manycam|ivcam|droidcam/i.test(d.label));
        if (physical) {
          return startCameraTracking(physical.deviceId);
        }
      }

      webcamVideo.srcObject = camStream;
      await webcamVideo.play();
      camPip.hidden = false;
      handStatus.textContent = '載入 MediaPipe 五指模型…';

      if (!handsDetector) {
        handsDetector = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });
        handsDetector.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.55
        });
        handsDetector.onResults((results) => {
          const lmsList = results.multiHandLandmarks || [];
          trackedHands = lmsList;
          const fingers = [];
          lmsList.forEach((lms) => {
            FINGERTIP_IDS.forEach((id, idx) => {
              const lm = lms[id];
              fingers.push({
                x: (1 - lm.x) * width,
                y: lm.y * height,
                color: FINGER_COLORS[idx],
                name: FINGER_NAMES[idx]
              });
            });
            const thumb = lms[4];
            const index = lms[8];
            const pinchDist = Math.hypot(thumb.x - index.x, thumb.y - index.y);
            const now = performance.now();
            if (pinchDist < 0.045 && now - lastPinchAt > 650) {
              lastPinchAt = now;
              triggerShockwave((1 - index.x) * width, index.y * height);
            }
          });
          activeFingers = fingers;
          fingerCounter.textContent = String(fingers.length);
          handStatus.textContent = lmsList.length > 0
            ? `已追蹤 ${lmsList.length} 隻手 · ${fingers.length} 根指尖（捏合觸發脈衝）`
            : '請將手掌舉到鏡頭前…';
        });
      }

      const wasRunning = camRunning;
      camRunning = true;
      cameraToggleBtn.textContent = '⏹ 關閉鏡頭互動';

      if (!wasRunning) {
        let busy = false;
        async function pumpFrame() {
          if (!camRunning) return;
          if (!busy && webcamVideo.readyState >= 2) {
            busy = true;
            try {
              await handsDetector.send({ image: webcamVideo });
            } catch (_) { /* ignore transient frame error */ }
            busy = false;
          }
          requestAnimationFrame(pumpFrame);
        }
        requestAnimationFrame(pumpFrame);
      }
    } catch (err) {
      cameraToggleBtn.textContent = '📷 啟動鏡頭五指互動';
      camPip.hidden = false;
      handStatus.textContent = `鏡頭啟用失敗：${err.message || '請允許攝影機權限'}`;
    }
  }

  cameraToggleBtn.addEventListener('click', () => {
    if (camRunning) stopCameraTracking();
    else startCameraTracking();
  });

  function getAccentHex() {
    return getComputedStyle(htmlEl).getPropertyValue('--accent').trim() || '#38bdf8';
  }
  function getAccent2Hex() {
    return getComputedStyle(htmlEl).getPropertyValue('--accent-2').trim() || '#818cf8';
  }

  function resizeHero() {
    const rect = heroCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    heroCanvas.width = Math.floor(width * dpr);
    heroCanvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = width < 700 ? 75 : 135;
    nodeCounter.textContent = String(targetCount);
    particles = Array.from({ length: targetCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.85,
      vy: (Math.random() - 0.5) * 0.85,
      r: Math.random() * 2 + 1.2,
      phase: i * 0.18
    }));
  }

  function triggerShockwave(x, y) {
    shockwaves.push({ x, y, r: 8, maxR: 260, alpha: 0.85 });
    for (const p of particles) {
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 240) {
        const force = (1 - dist / 240) * 6.5;
        p.vx += (dx / dist) * force;
        p.vy += (dy / dist) * force;
      }
    }
  }

  heroCanvas.addEventListener('pointermove', (e) => {
    const rect = heroCanvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = true;
  });

  heroCanvas.addEventListener('pointerleave', () => {
    pointer.active = false;
  });

  heroCanvas.addEventListener('click', (e) => {
    const rect = heroCanvas.getBoundingClientRect();
    triggerShockwave(e.clientX - rect.left, e.clientY - rect.top);
  });

  shockwaveBtn.addEventListener('click', () => {
    triggerShockwave(width * 0.55, height * 0.45);
  });

  pauseCanvasBtn.addEventListener('click', () => {
    paused = !paused;
    pauseCanvasBtn.textContent = paused ? '繼續' : '暫停';
  });

  document.getElementById('fieldModeGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#fieldModeGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    fieldMode = btn.dataset.mode;
  });

  let lastTime = performance.now();
  let frameAccum = 0;
  let frameCount = 0;

  function renderHero(now) {
    requestAnimationFrame(renderHero);
    const dt = now - lastTime;
    lastTime = now;
    frameAccum += dt;
    frameCount++;
    if (frameAccum >= 500) {
      fpsCounter.textContent = String(Math.min(60, Math.round((frameCount * 1000) / frameAccum)));
      frameAccum = 0;
      frameCount = 0;
    }

    if (paused) return;

    ctx.clearRect(0, 0, width, height);
    const accent = getAccentHex();
    const accent2 = getAccent2Hex();
    const t = now * 0.0012;
    const cx = width * 0.62;
    const cy = height * 0.48;

    for (const p of particles) {
      if (fieldMode === 'vortex') {
        const dx = cx - p.x;
        const dy = cy - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        p.vx += (-dy / dist) * 0.08 + (dx / dist) * 0.018;
        p.vy += (dx / dist) * 0.08 + (dy / dist) * 0.018;
        p.vx *= 0.985;
        p.vy *= 0.985;
      } else if (fieldMode === 'wave') {
        p.vx += Math.cos(t + p.y * 0.012) * 0.04;
        p.vy += Math.sin(t + p.x * 0.012) * 0.04;
        p.vx *= 0.97;
        p.vy *= 0.97;
      } else {
        p.vx *= 0.996;
        p.vy *= 0.996;
        if (Math.hypot(p.vx, p.vy) < 0.25) {
          p.vx += (Math.random() - 0.5) * 0.08;
          p.vy += (Math.random() - 0.5) * 0.08;
        }
      }

      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 140) {
          const push = (1 - dist / 140) * 0.45;
          p.vx += (dx / dist) * push;
          p.vy += (dy / dist) * push;
        }
      }

      // 5-Finger Webcam Force Fields
      for (const f of activeFingers) {
        const dx = p.x - f.x;
        const dy = p.y - f.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 185) {
          const strength = (1 - dist / 185) * 0.72;
          const dir = handForceMode === 'attract' ? -1 : 1;
          p.vx += (dx / dist) * strength * dir;
          p.vy += (dy / dist) * strength * dir;
          // Gentle orbital swirl when attracting so particles dance around fingertips
          if (handForceMode === 'attract' && dist > 18) {
            p.vx += (-dy / dist) * strength * 0.35;
            p.vy += (dx / dist) * strength * 0.35;
          }
        }
      }

      // Clamp max velocity for smooth motion
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 7) {
        p.vx = (p.vx / speed) * 7;
        p.vy = (p.vy / speed) * 7;
      }

      p.x += p.vx;
      p.y += p.vy;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;
    }

    // Connections
    const linkDist = 128;
    for (let i = 0; i < particles.length; i++) {
      const a = particles[i];
      for (let j = i + 1; j < particles.length; j++) {
        const b = particles[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < linkDist) {
          ctx.strokeStyle = accent;
          ctx.globalAlpha = (1 - dist / linkDist) * 0.24;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = p.phase % 2 > 1 ? accent : accent2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hand Skeleton & 5 Fingertip Orbs
    if (trackedHands.length > 0) {
      for (const lms of trackedHands) {
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 2;
        for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
          const a = lms[aIdx];
          const b = lms[bIdx];
          ctx.beginPath();
          ctx.moveTo((1 - a.x) * width, a.y * height);
          ctx.lineTo((1 - b.x) * width, b.y * height);
          ctx.stroke();
        }
      }
      for (const f of activeFingers) {
        const grad = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, 34);
        grad.addColorStop(0, f.color);
        grad.addColorStop(1, 'transparent');
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '600 11px "Noto Sans TC", sans-serif';
        ctx.fillStyle = f.color;
        ctx.fillText(f.name, f.x + 10, f.y - 8);
      }
    }

    // Shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += 7;
      s.alpha *= 0.93;
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      if (s.r > s.maxR || s.alpha < 0.03) shockwaves.splice(i, 1);
    }
    ctx.globalAlpha = 1;
  }

  resizeHero();
  window.addEventListener('resize', resizeHero);
  requestAnimationFrame(renderHero);

  /* =========================================================
     3. Interactive Pathfinding Sandbox (A* / Dijkstra / BFS)
     ========================================================= */
  const ROWS = 13;
  const COLS = 28;
  const START = [6, 3];
  const END = [6, 24];

  const pfGridEl = document.getElementById('pfGrid');
  const pfVisitedEl = document.getElementById('pfVisited');
  const pfLengthEl = document.getElementById('pfLength');
  const pfTimeEl = document.getElementById('pfTime');

  let currentAlgo = 'astar';
  let isDrawing = false;
  let drawMode = 'add';
  let isRunning = false;
  let walls = new Set();
  const cells = [];

  const keyOf = (r, c) => `${r},${c}`;

  function buildGrid() {
    pfGridEl.innerHTML = '';
    cells.length = 0;
    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        const div = document.createElement('div');
        div.className = 'pf-cell';
        div.dataset.r = r;
        div.dataset.c = c;
        if (r === START[0] && c === START[1]) div.classList.add('start');
        if (r === END[0] && c === END[1]) div.classList.add('end');
        pfGridEl.appendChild(div);
        row.push(div);
      }
      cells.push(row);
    }
  }

  function toggleWall(r, c, mode) {
    if ((r === START[0] && c === START[1]) || (r === END[0] && c === END[1])) return;
    const k = keyOf(r, c);
    if (mode === 'add') {
      walls.add(k);
      cells[r][c].classList.add('wall');
    } else {
      walls.delete(k);
      cells[r][c].classList.remove('wall');
    }
  }

  function clearSearchMarks() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        cells[r][c].classList.remove('visited', 'path');
      }
    }
  }

  function generateMaze() {
    if (isRunning) return;
    walls.clear();
    clearSearchMarks();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        cells[r][c].classList.remove('wall');
        if ((r === START[0] && c === START[1]) || (r === END[0] && c === END[1])) continue;
        if (Math.random() < 0.27) {
          walls.add(keyOf(r, c));
          cells[r][c].classList.add('wall');
        }
      }
    }
  }

  pfGridEl.addEventListener('pointerdown', (e) => {
    if (isRunning) return;
    const cell = e.target.closest('.pf-cell');
    if (!cell) return;
    clearSearchMarks();
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    isDrawing = true;
    drawMode = walls.has(keyOf(r, c)) ? 'remove' : 'add';
    toggleWall(r, c, drawMode);
  });

  pfGridEl.addEventListener('pointermove', (e) => {
    if (!isDrawing || isRunning) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el && el.closest ? el.closest('.pf-cell') : null;
    if (!cell) return;
    toggleWall(Number(cell.dataset.r), Number(cell.dataset.c), drawMode);
  });

  window.addEventListener('pointerup', () => { isDrawing = false; });

  document.getElementById('algoGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || isRunning) return;
    document.querySelectorAll('#algoGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentAlgo = btn.dataset.algo;
  });

  document.getElementById('mazeBtn').addEventListener('click', generateMaze);
  document.getElementById('clearGridBtn').addEventListener('click', () => {
    if (isRunning) return;
    walls.clear();
    clearSearchMarks();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) cells[r][c].classList.remove('wall');
    }
    pfVisitedEl.textContent = '0';
    pfLengthEl.textContent = '0';
    pfTimeEl.textContent = '0 ms';
  });

  function solvePath(algo) {
    const t0 = performance.now();
    const startKey = keyOf(...START);
    const endKey = keyOf(...END);
    const open = [{ r: START[0], c: START[1], g: 0, f: 0 }];
    const gScore = new Map([[startKey, 0]]);
    const cameFrom = new Map();
    const visitedOrder = [];
    const closed = new Set();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    const heuristic = (r, c) => Math.abs(r - END[0]) + Math.abs(c - END[1]);

    while (open.length > 0) {
      if (algo !== 'bfs') open.sort((a, b) => a.f - b.f);
      const curr = open.shift();
      const ck = keyOf(curr.r, curr.c);
      if (closed.has(ck)) continue;
      closed.add(ck);
      visitedOrder.push([curr.r, curr.c]);

      if (ck === endKey) {
        const path = [];
        let k = endKey;
        while (cameFrom.has(k)) {
          const [pr, pc] = k.split(',').map(Number);
          path.push([pr, pc]);
          k = cameFrom.get(k);
        }
        path.reverse();
        return { visitedOrder, path, ms: (performance.now() - t0).toFixed(2) };
      }

      for (const [dr, dc] of dirs) {
        const nr = curr.r + dr;
        const nc = curr.c + dc;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        const nk = keyOf(nr, nc);
        if (walls.has(nk) || closed.has(nk)) continue;
        const tentativeG = curr.g + 1;
        if (tentativeG < (gScore.get(nk) ?? Infinity)) {
          gScore.set(nk, tentativeG);
          cameFrom.set(nk, ck);
          const h = algo === 'astar' ? heuristic(nr, nc) : 0;
          open.push({ r: nr, c: nc, g: tentativeG, f: tentativeG + h });
        }
      }
    }
    return { visitedOrder, path: [], ms: (performance.now() - t0).toFixed(2) };
  }

  document.getElementById('runAlgoBtn').addEventListener('click', () => {
    if (isRunning) return;
    clearSearchMarks();
    isRunning = true;
    const { visitedOrder, path, ms } = solvePath(currentAlgo);
    pfTimeEl.textContent = `${ms} ms`;

    let i = 0;
    function stepVisited() {
      const batch = 4;
      for (let b = 0; b < batch && i < visitedOrder.length; b++, i++) {
        const [r, c] = visitedOrder[i];
        if (!((r === START[0] && c === START[1]) || (r === END[0] && c === END[1]))) {
          cells[r][c].classList.add('visited');
        }
      }
      pfVisitedEl.textContent = String(i);
      if (i < visitedOrder.length) {
        requestAnimationFrame(stepVisited);
      } else {
        animatePath(path);
      }
    }

    function animatePath(p) {
      let j = 0;
      pfLengthEl.textContent = String(p.length);
      function stepPath() {
        if (j < p.length) {
          const [r, c] = p[j++];
          if (!(r === END[0] && c === END[1])) {
            cells[r][c].classList.add('path');
          }
          setTimeout(stepPath, 22);
        } else {
          isRunning = false;
        }
      }
      stepPath();
    }
    requestAnimationFrame(stepVisited);
  });

  buildGrid();
  generateMaze();

  /* =========================================================
     4. Web Audio Polyphonic Synth & FFT Visualizer
     ========================================================= */
  const NOTES = [
    { name: 'C4', freq: 261.63, key: 'a' },
    { name: 'D4', freq: 293.66, key: 's' },
    { name: 'E4', freq: 329.63, key: 'd' },
    { name: 'F4', freq: 349.23, key: 'f' },
    { name: 'G4', freq: 392.00, key: 'g' },
    { name: 'A4', freq: 440.00, key: 'h' },
    { name: 'B4', freq: 493.88, key: 'j' },
    { name: 'C5', freq: 523.25, key: 'k' }
  ];

  const pianoKeysEl = document.getElementById('pianoKeys');
  const synthStatus = document.getElementById('synthStatus');
  const audioCanvas = document.getElementById('audioCanvas');
  const aCtx2d = audioCanvas.getContext('2d');

  let audioCtx = null;
  let analyser = null;
  let waveType = 'triangle';
  let arpTimer = null;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  function playNote(note, btnEl) {
    ensureAudio();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = waveType;
    osc.frequency.setValueAtTime(note.freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.65);

    osc.connect(gain);
    gain.connect(analyser);
    osc.start(now);
    osc.stop(now + 0.68);

    synthStatus.textContent = `PLAYING ${note.name} · ${note.freq.toFixed(1)} Hz · ${waveType.toUpperCase()}`;
    if (btnEl) {
      btnEl.classList.add('active');
      setTimeout(() => btnEl.classList.remove('active'), 220);
    }
  }

  const keyButtons = new Map();
  NOTES.forEach((n) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'piano-key';
    btn.innerHTML = `<span class="key-note">${n.name}</span><span class="key-bind">[${n.key.toUpperCase()}]</span>`;
    btn.addEventListener('pointerdown', () => playNote(n, btn));
    pianoKeysEl.appendChild(btn);
    keyButtons.set(n.key, { note: n, btn });
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.target.tagName === 'INPUT') return;
    const entry = keyButtons.get(e.key.toLowerCase());
    if (entry) playNote(entry.note, entry.btn);
  });

  document.getElementById('waveTypeGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#waveTypeGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    waveType = btn.dataset.wave;
  });

  const arpBtn = document.getElementById('arpBtn');
  arpBtn.addEventListener('click', () => {
    if (arpTimer) {
      clearInterval(arpTimer);
      arpTimer = null;
      arpBtn.textContent = '♪ 自動琶音示範';
      return;
    }
    const seq = [0, 2, 4, 7, 4, 2, 5, 4];
    let step = 0;
    arpBtn.textContent = '■ 停止琶音';
    playNote(NOTES[seq[0]], keyButtons.get(NOTES[seq[0]].key).btn);
    step = 1;
    arpTimer = setInterval(() => {
      const n = NOTES[seq[step % seq.length]];
      playNote(n, keyButtons.get(n.key).btn);
      step++;
    }, 230);
  });

  function drawAudioVisualizer() {
    requestAnimationFrame(drawAudioVisualizer);
    const w = audioCanvas.width;
    const h = audioCanvas.height;
    aCtx2d.clearRect(0, 0, w, h);
    const accent = getAccentHex();
    const accent2 = getAccent2Hex();

    if (!analyser) {
      // Idle gentle sine line
      aCtx2d.strokeStyle = accent;
      aCtx2d.globalAlpha = 0.45;
      aCtx2d.lineWidth = 2;
      aCtx2d.beginPath();
      const t = performance.now() * 0.002;
      for (let x = 0; x <= w; x += 6) {
        const y = h / 2 + Math.sin(x * 0.02 + t) * 14 * Math.sin(x / w * Math.PI);
        if (x === 0) aCtx2d.moveTo(x, y);
        else aCtx2d.lineTo(x, y);
      }
      aCtx2d.stroke();
      aCtx2d.globalAlpha = 1;
      return;
    }

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freqData);
    const barCount = 48;
    const barW = w / barCount;
    for (let i = 0; i < barCount; i++) {
      const v = freqData[i] / 255;
      const barH = v * (h * 0.85);
      const grad = aCtx2d.createLinearGradient(0, h, 0, h - barH);
      grad.addColorStop(0, accent2);
      grad.addColorStop(1, accent);
      aCtx2d.fillStyle = grad;
      aCtx2d.fillRect(i * barW + 3, h - barH, barW - 6, barH);
    }

    const timeData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(timeData);
    aCtx2d.strokeStyle = '#ffffff';
    aCtx2d.globalAlpha = 0.7;
    aCtx2d.lineWidth = 1.6;
    aCtx2d.beginPath();
    for (let i = 0; i < timeData.length; i++) {
      const x = (i / (timeData.length - 1)) * w;
      const y = (timeData[i] / 128) * (h / 2);
      if (i === 0) aCtx2d.moveTo(x, y);
      else aCtx2d.lineTo(x, y);
    }
    aCtx2d.stroke();
    aCtx2d.globalAlpha = 1;
  }
  requestAnimationFrame(drawAudioVisualizer);

  /* =========================================================
     5. Live Design System Token Tuner
     ========================================================= */
  const radiusRange = document.getElementById('radiusRange');
  const blurRange = document.getElementById('blurRange');
  const glowRange = document.getElementById('glowRange');
  const radiusVal = document.getElementById('radiusVal');
  const blurVal = document.getElementById('blurVal');
  const glowVal = document.getElementById('glowVal');
  const tokenPreview = document.getElementById('tokenPreview');
  const copyTokensBtn = document.getElementById('copyTokensBtn');

  let currentAccent = '#38bdf8';
  let currentAccent2 = '#818cf8';

  function updateTokens() {
    const r = `${radiusRange.value}px`;
    const b = `${blurRange.value}px`;
    const g = (Number(glowRange.value) / 100).toFixed(2);

    htmlEl.style.setProperty('--accent', currentAccent);
    htmlEl.style.setProperty('--accent-2', currentAccent2);
    htmlEl.style.setProperty('--radius', r);
    htmlEl.style.setProperty('--blur', b);
    htmlEl.style.setProperty('--glow-strength', g);

    radiusVal.textContent = r;
    blurVal.textContent = b;
    glowVal.textContent = `${glowRange.value}%`;

    tokenPreview.textContent = `:root {
  --accent: ${currentAccent};
  --accent-2: ${currentAccent2};
  --radius: ${r};
  --blur: ${b};
  --glow-strength: ${g};
}`;
  }

  document.getElementById('paletteRow').addEventListener('click', (e) => {
    const chip = e.target.closest('.palette-chip');
    if (!chip) return;
    document.querySelectorAll('.palette-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    currentAccent = chip.dataset.accent;
    currentAccent2 = chip.dataset.accent2;
    updateTokens();
  });

  [radiusRange, blurRange, glowRange].forEach((el) => el.addEventListener('input', updateTokens));
  updateTokens();

  copyTokensBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(tokenPreview.textContent);
    copyTokensBtn.textContent = '已複製 ✓';
    setTimeout(() => (copyTokensBtn.textContent = '複製 CSS'), 1400);
  });

  /* =========================================================
     6. Source Code Viewer
     ========================================================= */
  const CODE_SNIPPETS = {
    particles: `// 60 FPS Interactive Neural Particle Field
function triggerShockwave(x, y) {
  shockwaves.push({ x, y, r: 8, maxR: 260, alpha: 0.85 });
  for (const p of particles) {
    const dx = p.x - x;
    const dy = p.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 240) {
      const force = (1 - dist / 240) * 6.5;
      p.vx += (dx / dist) * force;
      p.vy += (dy / dist) * force;
    }
  }
}`,
    astar: `// A* / Dijkstra / BFS Unified Pathfinding Core
const heuristic = (r, c) => Math.abs(r - END[0]) + Math.abs(c - END[1]);

while (open.length > 0) {
  if (algo !== 'bfs') open.sort((a, b) => a.f - b.f);
  const curr = open.shift();
  const ck = keyOf(curr.r, curr.c);
  if (closed.has(ck)) continue;
  closed.add(ck);

  if (ck === endKey) return reconstructPath(cameFrom, endKey);

  for (const [dr, dc] of [[1,0], [-1,0], [0,1], [0,-1]]) {
    const nr = curr.r + dr, nc = curr.c + dc;
    const tentativeG = curr.g + 1;
    if (tentativeG < (gScore.get(nk) ?? Infinity)) {
      gScore.set(nk, tentativeG);
      cameFrom.set(nk, ck);
      const h = algo === 'astar' ? heuristic(nr, nc) : 0;
      open.push({ r: nr, c: nc, g: tentativeG, f: tentativeG + h });
    }
  }
}`,
    synth: `// Zero-Asset Web Audio API Polyphonic Synthesizer
function playNote(note) {
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  osc.type = waveType; // 'triangle' | 'sine' | 'sawtooth' | 'square'
  osc.frequency.setValueAtTime(note.freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.24, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.65);

  osc.connect(gain);
  gain.connect(analyser);
  osc.start(now);
  osc.stop(now + 0.68);
}`
  };

  const codeDisplay = document.getElementById('codeDisplay');
  const copyCodeBtn = document.getElementById('copyCodeBtn');
  codeDisplay.textContent = CODE_SNIPPETS.particles;

  document.getElementById('codeTabGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#codeTabGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    codeDisplay.textContent = CODE_SNIPPETS[btn.dataset.tab];
  });

  copyCodeBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(codeDisplay.textContent);
    copyCodeBtn.textContent = '已複製 ✓';
    setTimeout(() => (copyCodeBtn.textContent = '複製程式碼'), 1400);
  });
})();
