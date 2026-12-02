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

  /* =========================================================
     7. Social Worker License Exam Studio (社工師國考衝刺工作台)
     ========================================================= */
  const SW_QUESTIONS = [
    {
      id: 'q1',
      subject: '社會工作',
      q: '根據 NASW 社會工作倫理守則與 Reamer 的倫理抉擇原則，當「案主自決權」與「保護生命免受立即嚴重傷害」發生衝突時，社工師應優先考量何者？',
      options: ['A. 案主自決權絕對優先', 'B. 保護生命與基本生存安全優先', 'C. 機構行政效率優先', 'D. 案主隱私保密絕對優先'],
      answer: 1,
      explain: 'Reamer 倫理抉擇順位第 1 順位為「保護生命、健康與基本生存需求」，高於案主自決、保密與遵守機構規定。'
    },
    {
      id: 'q2',
      subject: '社會工作',
      q: 'Saleebey 所倡導的「優勢觀點（Strengths Perspective）」強調社工師在評估案主時應秉持下列何種核心立場？',
      options: ['A. 以 DSM 診斷標籤作為處遇核心', 'B. 每個個人、家庭與社區皆具備潛能、韌性與資源', 'C. 社工師是唯一專家，案主只需配合醫囑', 'D. 聚焦案主過去的創傷與病理缺陷'],
      answer: 1,
      explain: '優勢觀點反對過度病理化，認為創傷雖造成痛苦，但也蘊含韌性與機會，並強調案主是自己生命經驗的專家。'
    },
    {
      id: 'q3',
      subject: '人類行為與社會環境',
      q: '根據 Erikson 心理社會發展八階段理論，青少年期（約 12–18 歲）的主要發展任務與危機為何？',
      options: ['A. 勤奮進取 vs. 自卑', 'B. 自我統合（認同）vs. 角色混淆', 'C. 親密 vs. 孤立', 'D. 生產力 vs. 停滯'],
      answer: 1,
      explain: '青少年期核心危機為「自我統合 vs. 角色混淆（Identity vs. Role Confusion）」，順利發展將獲得「忠誠（Fidelity）」美德。'
    },
    {
      id: 'q4',
      subject: '人類行為與社會環境',
      q: 'Bronfenbrenner 生態系統論中，兒童父母的「職場工時與加班制度」雖未直接包含兒童本人，卻間接影響親子互動品質，此屬於哪一層系統？',
      options: ['A. 微視系統（Microsystem）', 'B. 中介系統（Mesosystem）', 'C. 外部系統（Exosystem）', 'D. 鉅視系統（Macrosystem）'],
      answer: 2,
      explain: '外部系統（Exosystem）指個體並未直接參與其中，但其運作會間接影響個體所處微視系統的環境（如父母工作場所、社區醫療政策）。'
    },
    {
      id: 'q5',
      subject: '人類行為與社會環境',
      q: '依附理論（Bowlby & Ainsworth）在陌生情境實驗中，若幼兒在母親離開時極度焦慮，母親回來時卻又想親近又推開抗拒，屬於何種依附類型？',
      options: ['A. 安全依附', 'B. 逃避型依附', 'C. 矛盾／焦慮抗拒型依附', 'D. 混亂型依附'],
      answer: 2,
      explain: '矛盾／焦慮抗拒型（Ambivalent/Resistant）因主要照顧者回應不一致，使幼兒呈現高度分離焦慮且重聚時難以安撫。'
    },
    {
      id: 'q6',
      subject: '社會工作直接服務',
      q: '在焦點解決短期治療（SFBT）中，「奇蹟問句（Miracle Question）」的主要功能為何？',
      options: ['A. 深入挖掘案主童年潛意識創傷', 'B. 協助案主具體描繪問題解決後的正向願景與可觀察目標', 'C. 測試案主是否具備現實感', 'D. 要求案主列出所有失敗經驗'],
      answer: 1,
      explain: '奇蹟問句引導案主跳脫問題框架，將抽象期待轉化為具體、微小、可執行的行為改變指標。'
    },
    {
      id: 'q7',
      subject: '社會工作直接服務',
      q: '根據 Tuckman 的團體發展五階段模型，成員開始出現意見分歧、權力競爭與對領導者挑戰，處於哪一個階段？',
      options: ['A. 形成期（Forming）', 'B. 風暴期（Storming）', 'C. 規範期（Norming）', 'D. 執行期（Performing）'],
      answer: 1,
      explain: 'Tuckman 五階段為：形成期 → 風暴期（衝突與權力協商）→ 規範期（凝聚力建立）→ 執行期 → 結束期（Adjourning）。'
    },
    {
      id: 'q8',
      subject: '社會工作直接服務',
      q: '任務中心模式（Task-Centered Practice）最顯著的實務特徵為何？',
      options: ['A. 無期限的深度精神分析', 'B. 短期、結構化、與案主共同簽訂具體可執行的任務契約', 'C. 完全不設處遇時間限制', 'D. 僅適用於嚴重精神病患'],
      answer: 1,
      explain: '任務中心模式（Reid & Epstein）強調短期（通常 8–12 次）、聚焦案主自陳的標的行為，透過明確任務推動改變。'
    },
    {
      id: 'q9',
      subject: '社會工作研究方法',
      q: '關於測量工具的「信度（Reliability）」與「效度（Validity）」關係，下列敘述何者正確？',
      options: ['A. 高信度必定代表高效度', 'B. 高效度必定具備高信度（信度是效度的必要非充分條件）', 'C. 信度與效度彼此完全獨立', 'D. 質性研究完全不需要討論嚴謹度'],
      answer: 1,
      explain: '測得「準」（效度）一定先測得「穩」（信度）；但測得穩（如永遠偏左的體重計）不一定準。故信度是效度的必要非充分條件。'
    },
    {
      id: 'q10',
      subject: '社會工作研究方法',
      q: '在單一系統設計（Single-System Design）中，能同時檢驗處遇介入效果與撤除後是否回復基線、具較強內在效度的是哪一種設計？',
      options: ['A. B 設計', 'B. AB 設計', 'C. ABAB 倒返設計（Reversal Design）', 'D. 橫斷面調查設計'],
      answer: 2,
      explain: 'ABAB 設計透過「基線 A → 介入 B → 撤除 A → 再介入 B」排除外生變數干擾，但實務上需考量撤除處遇是否符合倫理。'
    },
    {
      id: 'q11',
      subject: '社會工作研究方法',
      q: '欲研究「無家者夜間露宿的真實生活經驗與生存策略」，最適合採用下列哪一種抽樣方法？',
      options: ['A. 簡單隨機抽樣', 'B. 系統抽樣', 'C. 滾雪球抽樣（Snowball Sampling）', 'D. 分層比例抽樣'],
      answer: 2,
      explain: '面對隱藏性或難以取得完整母體清冊的弱勢族群，質性研究常採非機率抽樣中的滾雪球抽樣或立意抽樣。'
    },
    {
      id: 'q12',
      subject: '社會工作管理',
      q: '在方案邏輯模式（Logic Model）中，接受親子課程後「家長教養壓力分數顯著下降」，屬於哪一個層次的指標？',
      options: ['A. 投入（Inputs）', 'B. 產出（Outputs）', 'C. 成效（Outcomes）', 'D. 預算（Budget）'],
      answer: 2,
      explain: '產出（Outputs）指服務量（如辦理 10 場、服務 200 人次）；成效（Outcomes）指服務對象在知識、態度、行為或處境上的實際改變。'
    },
    {
      id: 'q13',
      subject: '社會工作管理',
      q: 'Kadushin 提出社會工作督導的三大核心功能為下列何者？',
      options: ['A. 募款、行銷、稽核', 'B. 行政、教育、支持', 'C. 立法、司法、監察', 'D. 診斷、開藥、復健'],
      answer: 1,
      explain: 'Kadushin 經典督導三功能：行政功能（確保服務品質與政策落實）、教育功能（提升專業知能）、支持功能（舒緩耗竭與情緒壓力）。'
    },
    {
      id: 'q14',
      subject: '社會政策與社會立法',
      q: '依《兒童及少年福利與權益保障法》第 53 條，社工人員執行業務時知悉兒少有遭受遺棄或身心虐待情事，至遲應於多少時間內向直轄市、縣（市）主管機關通報？',
      options: ['A. 12 小時內', 'B. 24 小時內', 'C. 48 小時內', 'D. 72 小時內'],
      answer: 1,
      explain: '兒少權法第 53 條規定責任通報人員知悉後應立即通報，至遲不得超過 24 小時（家暴法、性侵害犯罪防治法、老人福利法責任通報亦多為 24 小時）。'
    },
    {
      id: 'q15',
      subject: '社會政策與社會立法',
      q: '依台灣《家庭暴力防治法》，保護令分為哪三種類型？',
      options: ['A. 臨時、中期、永久保護令', 'B. 通常、暫時、緊急保護令', 'C. 行政、民事、刑事保護令', 'D. 檢察官、警察、社工保護令'],
      answer: 1,
      explain: '家暴法規定保護令分為「通常保護令」（效期最長 2 年可延長）、「暫時保護令」及「緊急保護令」（檢察官、警察機關或直轄市縣市主管機關聲請，法院 4 小時內核發）。'
    }
  ];

  const SW_FLASHCARDS = [
    { subject: '社會工作', front: 'Reamer 倫理抉擇 6 大順位（必背口訣）', back: '1. 保護生命與基本生存\n2. 保障基本福祉（免於傷害）\n3. 案主自決與自由\n4. 遵守法律與機構規範\n5. 提升生活品質\n6. 真誠與完全揭露\n※ 原則：基本生存安全 > 案主自決 > 保密與法規' },
    { subject: '社會工作', front: 'Biestek 專業關係 7 大原則', back: '1. 個別化（Individualization）\n2. 有目的的情感表達\n3. 有控制的情緒涉入\n4. 接納（Acceptance）\n5. 非評斷態度（Nonjudgmental）\n6. 案主自決（Self-determination）\n7. 保密（Confidentiality）' },
    { subject: '人類行為與社會環境', front: 'Erikson 心理社會發展 8 階段', back: '1. 嬰兒期：信任 vs. 不信任\n2. 幼兒期：自主 vs. 羞怯懷疑\n3. 學齡前：主動 vs. 罪惡感\n4. 學齡期：勤奮 vs. 自卑\n5. 青少年：自我統合 vs. 角色混淆\n6. 成年早期：親密 vs. 孤立\n7. 成年中期：生產力 vs. 停滯\n8. 老年期：自我統整 vs. 絕望' },
    { subject: '人類行為與社會環境', front: 'Bronfenbrenner 生態系統 5 層次', back: '• 微視系統（Micro）：家庭、學校、同儕\n• 中介系統（Meso）：微視系統間的互動（如親師溝通）\n• 外部系統（Exo）：間接影響（如父母職場、社區資源）\n• 鉅視系統（Macro）：文化價值、意識形態、社會制度\n• 時間系統（Chrono）：生命歷程與歷史變遷' },
    { subject: '社會工作直接服務', front: '危機處遇 6 步驟（Roberts 7 階段精要）', back: '1. 立即安全與致命性評估\n2. 快速建立信任關係\n3. 釐清核心誘發事件與問題\n4. 處理情緒與提供支持\n5. 探索可行替代方案與資源\n6. 擬定具體行動計畫與後續追蹤' },
    { subject: '社會工作直接服務', front: '動機式晤談（MI）核心精神 PACE & OARS', back: '精神 PACE：夥伴關係、接納、慈悲、喚起\n技巧 OARS：\n• Open questions 開放式提問\n• Affirmations 肯定\n• Reflections 反映式傾聽\n• Summaries 摘要' },
    { subject: '社會工作直接服務', front: '社區工作三大模式（Rothman）', back: '1. 地方發展模式（Locality Development）：自助、共識、培育領袖\n2. 社會計畫模式（Social Planning）：專家主導、理性分析、解決特定問題\n3. 社會行動模式（Social Action）：倡議、抗爭、改變權力結構與資源分配' },
    { subject: '社會工作研究方法', front: '4 種測量尺度（NOIR）', back: '• 名目尺度（Nominal）：分類無順序（性別、宗教）\n• 順序尺度（Ordinal）：有高低無等距（滿意度李克特）\n• 等距尺度（Interval）：有等距無絕對零點（攝氏溫度、IQ）\n• 比率尺度（Ratio）：有絕對零點可做乘除（收入、年齡）' },
    { subject: '社會工作研究方法', front: '質性研究嚴謹度 4 標準（Lincoln & Guba）', back: '• 可信性（Credibility）↔ 對應量化內在效度\n• 可遷移性（Transferability）↔ 對應外在效度\n• 可靠性（Dependability）↔ 對應信度\n• 可確認性（Confirmability）↔ 對應客觀性' },
    { subject: '社會工作研究方法', front: '實驗設計內在效度常見威脅', back: '歷史（外部事件）、成熟（自然成長）、測驗效應、工具變化、統計迴歸、選擇偏差、樣本流失（實驗折損）。\n※ 真實驗設計透過「隨機分派 + 控制組 + 前後測」控制上述威脅。' },
    { subject: '社會工作管理', front: '方案邏輯模式 4 大元素', back: '投入（Inputs：人力經費設備）\n→ 活動（Activities：課程、會談）\n→ 產出（Outputs：服務人次、場次）\n→ 成效（Outcomes：案主知能/行為/處境改變）' },
    { subject: '社會工作管理', front: 'SWOT 分析矩陣', back: '內部條件：優勢（Strengths）、劣勢（Weaknesses）\n外部環境：機會（Opportunities）、威脅（Threats）\n常用於非營利組織策略規劃與方案評估。' },
    { subject: '社會政策與社會立法', front: 'Esping-Andersen 福利體制三分法', back: '1. 自由主義體制（美、加、澳）：低去商品化、資產調查、市場為主\n2. 保守組合主義（德、法）：依職業地位分層、重視家庭\n3. 社會民主體制（北歐）：高去商品化、普及式福利、國家主導' },
    { subject: '社會政策與社會立法', front: '社會救助法：低收入戶 vs. 中低收入戶', back: '• 低收入戶：家庭總收入平均每人每月在「最低生活費」以下，且動產及不動產不超過公告限額。\n• 中低收入戶：平均每人每月在最低生活費 1.5 倍以下，且動產/不動產不超過公告限額。\n※ 最低生活費＝最近一年每人可支配所得中位數 60%。' },
    { subject: '社會政策與社會立法', front: '兒少權法 & 家暴法 關鍵時限速記', back: '• 責任通報：知悉後至遲 24 小時內\n• 緊急安置兒少：不得超過 72 小時（必要時聲請法院繼續安置，每次最長 3 個月）\n• 緊急保護令：法院受理後 4 小時內核發\n• 通常保護令：有效期間最長 2 年，可聲請延長' },
    { subject: '社會政策與社會立法', front: '社會工作師法：執業登記與繼續教育', back: '• 執業執照每 6 年更新一次\n• 應完成規定之繼續教育積分（含專業課程、品質、倫理、相關法規）\n• 保密義務：因業務知悉他人秘密，無故不得洩漏。' }
  ];

  const SW_SUBJECTS_DEFAULT = [
    { name: '社會工作', score: 66, progress: 55 },
    { name: '人類行為與社會環境', score: 64, progress: 50 },
    { name: '社會工作直接服務', score: 68, progress: 60 },
    { name: '社會工作研究方法', score: 58, progress: 40 },
    { name: '社會工作管理', score: 62, progress: 45 },
    { name: '社會政策與社會立法', score: 65, progress: 50 }
  ];

  // Tab switching
  document.getElementById('swTabGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#swTabGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const target = btn.dataset.swtab;
    document.querySelectorAll('.sw-pane').forEach((pane) => {
      const match = pane.id === `swPane-${target}`;
      pane.hidden = !match;
      pane.classList.toggle('active', match);
    });
  });

  // Countdown Timer (persisted)
  const swExamDateInput = document.getElementById('swExamDate');
  const swDaysLeftEl = document.getElementById('swDaysLeft');
  const savedDate = localStorage.getItem('sw_exam_date') || '2027-02-06';
  swExamDateInput.value = savedDate;

  function updateCountdown() {
    const target = new Date(`${swExamDateInput.value}T00:00:00`);
    const now = new Date();
    const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
    swDaysLeftEl.textContent = isNaN(diff) ? '-- 天' : (diff >= 0 ? `倒數 ${diff} 天` : `已過 ${Math.abs(diff)} 天`);
    localStorage.setItem('sw_exam_date', swExamDateInput.value);
  }
  swExamDateInput.addEventListener('change', updateCountdown);
  updateCountdown();

  // Quiz Engine
  let swFilter = 'all';
  let swWrongOnly = false;
  let swIndex = 0;
  let swWrongSet = new Set(JSON.parse(localStorage.getItem('sw_wrong_ids') || '[]'));
  let swStats = JSON.parse(localStorage.getItem('sw_quiz_stats') || '{"answered":0,"correct":0,"streak":0}');

  const swQSubject = document.getElementById('swQSubject');
  const swQText = document.getElementById('swQText');
  const swOptionsEl = document.getElementById('swOptions');
  const swExplainEl = document.getElementById('swExplain');
  const swQProgress = document.getElementById('swQProgress');
  const swAccuracy = document.getElementById('swAccuracy');
  const swStreak = document.getElementById('swStreak');
  const swWrongCount = document.getElementById('swWrongCount');
  const swWrongOnlyBtn = document.getElementById('swWrongOnlyBtn');

  function getFilteredQuestions() {
    return SW_QUESTIONS.filter((item) => {
      if (swFilter !== 'all' && item.subject !== swFilter) return false;
      if (swWrongOnly && !swWrongSet.has(item.id)) return false;
      return true;
    });
  }

  function saveQuizState() {
    localStorage.setItem('sw_wrong_ids', JSON.stringify([...swWrongSet]));
    localStorage.setItem('sw_quiz_stats', JSON.stringify(swStats));
  }

  function renderQuiz() {
    const pool = getFilteredQuestions();
    swWrongCount.textContent = String(swWrongSet.size);
    const acc = swStats.answered > 0 ? Math.round((swStats.correct / swStats.answered) * 100) : 0;
    swAccuracy.textContent = `${acc}%`;
    swStreak.textContent = String(swStats.streak);

    if (pool.length === 0) {
      swQSubject.textContent = swWrongOnly ? '錯題本已清空 🎉' : '無符合題目';
      swQText.textContent = swWrongOnly ? '太棒了！目前沒有待複習的錯題，可切回全部題庫繼續練習。' : '請選擇其他科目。';
      swOptionsEl.innerHTML = '';
      swExplainEl.hidden = true;
      swQProgress.textContent = '0/0';
      return;
    }

    if (swIndex >= pool.length) swIndex = 0;
    if (swIndex < 0) swIndex = pool.length - 1;
    const q = pool[swIndex];
    swQProgress.textContent = `${swIndex + 1}/${pool.length}`;
    swQSubject.textContent = q.subject;
    swQText.textContent = q.q;
    swExplainEl.hidden = true;
    swOptionsEl.innerHTML = '';

    q.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sw-opt-btn';
      btn.textContent = optText;
      btn.addEventListener('click', () => {
        const allBtns = swOptionsEl.querySelectorAll('.sw-opt-btn');
        allBtns.forEach((b, i) => {
          b.disabled = true;
          if (i === q.answer) b.classList.add('correct');
        });
        swStats.answered++;
        if (idx === q.answer) {
          swStats.correct++;
          swStats.streak++;
          swWrongSet.delete(q.id);
          swExplainEl.innerHTML = `<strong>✅ 答對了！</strong> ${q.explain}`;
        } else {
          btn.classList.add('wrong');
          swStats.streak = 0;
          swWrongSet.add(q.id);
          swExplainEl.innerHTML = `<strong>❌ 已收錄至錯題本。</strong> 正確答案：${q.options[q.answer]}<br/>${q.explain}`;
        }
        swExplainEl.hidden = false;
        saveQuizState();
        swWrongCount.textContent = String(swWrongSet.size);
        swAccuracy.textContent = `${Math.round((swStats.correct / swStats.answered) * 100)}%`;
        swStreak.textContent = String(swStats.streak);
      });
      swOptionsEl.appendChild(btn);
    });
  }

  document.getElementById('swSubjectFilter').addEventListener('change', (e) => {
    swFilter = e.target.value;
    swIndex = 0;
    renderQuiz();
  });

  swWrongOnlyBtn.addEventListener('click', () => {
    swWrongOnly = !swWrongOnly;
    swWrongOnlyBtn.classList.toggle('btn-primary', swWrongOnly);
    swWrongOnlyBtn.classList.toggle('btn-glass', !swWrongOnly);
    swIndex = 0;
    renderQuiz();
  });

  document.getElementById('swResetQuizBtn').addEventListener('click', () => {
    swWrongSet.clear();
    swStats = { answered: 0, correct: 0, streak: 0 };
    swWrongOnly = false;
    swWrongOnlyBtn.classList.remove('btn-primary');
    swWrongOnlyBtn.classList.add('btn-glass');
    saveQuizState();
    swIndex = 0;
    renderQuiz();
  });

  document.getElementById('swPrevQBtn').addEventListener('click', () => { swIndex--; renderQuiz(); });
  document.getElementById('swNextQBtn').addEventListener('click', () => { swIndex++; renderQuiz(); });
  renderQuiz();

  // 3D Flashcards Engine
  let fcDeck = SW_FLASHCARDS.map((c, i) => ({ ...c, id: i }));
  let fcIdx = 0;
  let fcMastered = new Set(JSON.parse(localStorage.getItem('sw_fc_mastered') || '[]'));

  const flashcardStage = document.getElementById('flashcardStage');
  const fcSubjectEl = document.getElementById('fcSubject');
  const fcFrontEl = document.getElementById('fcFront');
  const fcBackEl = document.getElementById('fcBack');
  const swCardIdxEl = document.getElementById('swCardIdx');
  const swMasteredCountEl = document.getElementById('swMasteredCount');

  function renderFlashcard() {
    if (fcIdx >= fcDeck.length) fcIdx = 0;
    if (fcIdx < 0) fcIdx = fcDeck.length - 1;
    const card = fcDeck[fcIdx];
    flashcardStage.classList.remove('flipped');
    fcSubjectEl.textContent = `${card.subject}${fcMastered.has(card.id) ? ' · ✓ 已熟記' : ''}`;
    fcFrontEl.textContent = card.front;
    fcBackEl.textContent = card.back;
    swCardIdxEl.textContent = `${fcIdx + 1}/${fcDeck.length}`;
    swMasteredCountEl.textContent = `${fcMastered.size}/${fcDeck.length}`;
  }

  flashcardStage.addEventListener('click', () => flashcardStage.classList.toggle('flipped'));
  flashcardStage.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      flashcardStage.classList.toggle('flipped');
    }
  });

  document.getElementById('fcPrevBtn').addEventListener('click', () => { fcIdx--; renderFlashcard(); });
  document.getElementById('fcNextBtn').addEventListener('click', () => { fcIdx++; renderFlashcard(); });
  document.getElementById('fcMasterBtn').addEventListener('click', () => {
    fcMastered.add(fcDeck[fcIdx].id);
    localStorage.setItem('sw_fc_mastered', JSON.stringify([...fcMastered]));
    fcIdx++;
    renderFlashcard();
  });
  document.getElementById('fcReviewBtn').addEventListener('click', () => {
    fcMastered.delete(fcDeck[fcIdx].id);
    localStorage.setItem('sw_fc_mastered', JSON.stringify([...fcMastered]));
    fcIdx++;
    renderFlashcard();
  });
  document.getElementById('swShuffleCardsBtn').addEventListener('click', () => {
    for (let i = fcDeck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [fcDeck[i], fcDeck[j]] = [fcDeck[j], fcDeck[i]];
    }
    fcIdx = 0;
    renderFlashcard();
  });
  document.getElementById('swResetCardsBtn').addEventListener('click', () => {
    fcMastered.clear();
    localStorage.setItem('sw_fc_mastered', '[]');
    renderFlashcard();
  });
  renderFlashcard();

  // 6-Subject Score Simulator & Study Progress
  const swSubjectsGrid = document.getElementById('swSubjectsGrid');
  const swAvgScoreEl = document.getElementById('swAvgScore');
  const swPassBadgeEl = document.getElementById('swPassBadge');
  const swStudyPctEl = document.getElementById('swStudyPct');

  let swSubjects = JSON.parse(localStorage.getItem('sw_subjects_state') || 'null') || SW_SUBJECTS_DEFAULT;

  function updateSubjectSummary() {
    const avg = swSubjects.reduce((s, x) => s + x.score, 0) / swSubjects.length;
    const hasZero = swSubjects.some((x) => x.score === 0);
    const studyAvg = Math.round(swSubjects.reduce((s, x) => s + x.progress, 0) / swSubjects.length);
    swAvgScoreEl.textContent = `${avg.toFixed(1)} 分`;
    swStudyPctEl.textContent = `${studyAvg}%`;
    if (hasZero) {
      swPassBadgeEl.textContent = '❌ 有科目 0 分（不及格）';
    } else if (avg >= 60) {
      swPassBadgeEl.textContent = avg >= 70 ? '🏆 穩健上榜區' : '✅ 達 60 分及格線';
    } else {
      swPassBadgeEl.textContent = `⚠️ 距及格差 ${(60 - avg).toFixed(1)} 分`;
    }
    localStorage.setItem('sw_subjects_state', JSON.stringify(swSubjects));
  }

  function renderSubjectsGrid() {
    swSubjectsGrid.innerHTML = '';
    swSubjects.forEach((subj, idx) => {
      const card = document.createElement('div');
      card.className = 'sw-subj-card';
      card.innerHTML = `
        <div class="sw-subj-head">
          <span>${subj.name}</span>
          <span class="sw-subj-score" id="swScoreTxt-${idx}">${subj.score} 分</span>
        </div>
        <div class="sw-subj-row">
          <span>預估分數</span>
          <input type="range" min="0" max="100" value="${subj.score}" data-kind="score" data-idx="${idx}" />
        </div>
        <div class="sw-subj-row">
          <span>複習進度 <strong id="swProgTxt-${idx}">${subj.progress}%</strong></span>
          <input type="range" min="0" max="100" value="${subj.progress}" data-kind="progress" data-idx="${idx}" />
        </div>
      `;
      swSubjectsGrid.appendChild(card);
    });
    updateSubjectSummary();
  }

  swSubjectsGrid.addEventListener('input', (e) => {
    const input = e.target;
    if (input.tagName !== 'INPUT') return;
    const idx = Number(input.dataset.idx);
    const val = Number(input.value);
    if (input.dataset.kind === 'score') {
      swSubjects[idx].score = val;
      document.getElementById(`swScoreTxt-${idx}`).textContent = `${val} 分`;
    } else {
      swSubjects[idx].progress = val;
      document.getElementById(`swProgTxt-${idx}`).textContent = `${val}%`;
    }
    updateSubjectSummary();
  });
  renderSubjectsGrid();

  // Pomodoro Focus Timer
  const pomoClockEl = document.getElementById('pomoClock');
  const pomoStartBtn = document.getElementById('pomoStartBtn');
  const pomoResetBtn = document.getElementById('pomoResetBtn');
  const pomoDoneCountEl = document.getElementById('pomoDoneCount');
  const pomoCheerLineEl = document.getElementById('pomoCheerLine');

  const CHEER_LINES = [
    '亮均加油，每一次專注都離社工師執照更近一步！',
    '這顆番茄鐘完成了！站起來喝口水，繼續保持節奏！',
    '理論與法條正在內化成你的實力，穩穩考上社工師！',
    '專注力滿分！今天的努力就是榜單上的名字！'
  ];

  let pomoMinutes = 25;
  let pomoSecondsLeft = 25 * 60;
  let pomoInterval = null;
  let pomoDone = Number(localStorage.getItem('sw_pomo_done') || '0');
  pomoDoneCountEl.textContent = String(pomoDone);

  function formatClock(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function playChime() {
    try {
      ensureAudio();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const t = audioCtx.currentTime + i * 0.16;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.exponentialRampToValueAtTime(0.2, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);
        osc.connect(gain);
        gain.connect(analyser);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    } catch (_) { /* ignore */ }
  }

  document.getElementById('pomoModeGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    document.querySelectorAll('#pomoModeGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    clearInterval(pomoInterval);
    pomoInterval = null;
    pomoMinutes = Number(btn.dataset.min);
    pomoSecondsLeft = pomoMinutes * 60;
    pomoClockEl.textContent = formatClock(pomoSecondsLeft);
    pomoStartBtn.textContent = '▶ 開始專注';
  });

  pomoStartBtn.addEventListener('click', () => {
    if (pomoInterval) {
      clearInterval(pomoInterval);
      pomoInterval = null;
      pomoStartBtn.textContent = '▶ 繼續';
      return;
    }
    pomoStartBtn.textContent = '⏸ 暫停';
    pomoInterval = setInterval(() => {
      pomoSecondsLeft--;
      pomoClockEl.textContent = formatClock(Math.max(0, pomoSecondsLeft));
      if (pomoSecondsLeft <= 0) {
        clearInterval(pomoInterval);
        pomoInterval = null;
        pomoStartBtn.textContent = '▶ 再來一輪';
        playChime();
        if (pomoMinutes >= 25) {
          pomoDone++;
          localStorage.setItem('sw_pomo_done', String(pomoDone));
          pomoDoneCountEl.textContent = String(pomoDone);
        }
        pomoCheerLineEl.textContent = CHEER_LINES[pomoDone % CHEER_LINES.length];
        pomoSecondsLeft = pomoMinutes * 60;
      }
    }, 1000);
  });

  pomoResetBtn.addEventListener('click', () => {
    clearInterval(pomoInterval);
    pomoInterval = null;
    pomoSecondsLeft = pomoMinutes * 60;
    pomoClockEl.textContent = formatClock(pomoSecondsLeft);
    pomoStartBtn.textContent = '▶ 開始專注';
  });
})();
