// Wattle Dash — game entry point. Runs the loop, owns the run state
// (title / playing / paused / caught / escaped), spawns obstacle rows and
// corn, resolves collisions, drives the farmer and keeps the HUD honest.
//
// The turkey stays at z = 0 and the world streams past it: every moving
// thing advances toward +z by speed * dt and is recycled at the camera.
'use strict';

(function boot() {
  const params = new URLSearchParams(window.location.search);
  const shotMode = params.get('shot'); // title | play | end | escaped, for screenshots
  const rng = makeRng(pageSeed() ^ 0x7EA57);

  /* ---------- renderer / scene / camera ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  document.getElementById('stage').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  initMaterials();
  const env = buildEnvironment(scene);
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 4.3, 8.4);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ---------- actors ---------- */
  const turkey = makeTurkey();
  turkey.position.set(0, 0, 0);
  scene.add(turkey);
  const farmer = makeFarmer();
  farmer.scale.setScalar(1.12);
  scene.add(farmer);

  const gate = makeFreedomGate();
  gate.visible = false;
  scene.add(gate);

  /* ---------- scrolling scenery ---------- */
  const movers = []; // { obj, kind } — everything that streams toward +z
  function addMover(obj, kind) {
    scene.add(obj);
    movers.push({ obj, kind });
    return obj;
  }

  // Fence runs hugging both sides of the track.
  for (let i = 0; i < 22; i++) {
    [-1, 1].forEach(side => {
      const fence = makeFenceRun(10);
      fence.position.set(side * (CONFIG.trackHalfWidth + 0.55), 0, 10 - i * 10);
      addMover(fence, 'fence');
    });
  }
  // Scenery props scattered outside the fences.
  const propRng = makeRng(pageSeed() ^ 0xC0B);
  for (let i = 0; i < 30; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const factory = PROP_FACTORIES[i % PROP_FACTORIES.length];
    const prop = factory(propRng);
    prop.position.set(side * rngRange(propRng, 7.5, 24), 0, 12 - i * 7 - propRng() * 4);
    prop.rotation.y = propRng() * Math.PI * 2;
    addMover(prop, 'prop');
  }
  // Landmarks: barns and windmills, rarer and further out.
  const windmills = [];
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const landmark = i % 2 === 0 ? makeBarn(propRng) : makeWindmill(propRng);
    landmark.position.set(side * rngRange(propRng, 20, 30), 0, -20 - i * 52);
    landmark.rotation.y = side < 0 ? 0.5 : -0.5;
    addMover(landmark, 'landmark');
    if (landmark.userData.hub) windmills.push(landmark);
  }

  /* ---------- obstacles & pickups ---------- */
  const obstacles = []; // { obj, kind, lane, judged, fullWidth, clearHeight }
  const corns = [];     // { obj, lane, golden, taken }
  const obstaclePool = { hay: [], fence: [], oven: [], knives: [], beam: [] };

  function takeObstacle(kind) {
    const pool = obstaclePool[kind];
    let obj = pool.pop();
    if (!obj) obj = makeObstacle(kind, rng);
    obj.visible = true;
    scene.add(obj);
    return obj;
  }
  function releaseObstacle(entry) {
    entry.obj.visible = false;
    scene.remove(entry.obj);
    obstaclePool[entry.kind].push(entry.obj);
  }
  function spawnObstacle(kind, lane, z) {
    const obj = takeObstacle(kind);
    obj.position.set(CONFIG.laneXs[lane], 0, z);
    obstacles.push({
      obj, kind, lane,
      fullWidth: !!obj.userData.fullWidth,
      clearHeight: obj.userData.clearHeight ?? 0,
      judged: false,
    });
  }
  function spawnCorn(lane, z, golden, y = 0.8) {
    const obj = makeCorn(golden);
    obj.position.set(CONFIG.laneXs[lane], y, z);
    obj.rotation.z = 0.4;
    scene.add(obj);
    corns.push({ obj, lane, golden, taken: false });
  }
  function spawnCornLine(lane, zStart, count, goldenEvery = 0) {
    for (let i = 0; i < count; i++) {
      spawnCorn(lane, zStart - i * 2.2, goldenEvery > 0 && i % goldenEvery === goldenEvery - 1);
    }
  }

  // One obstacle row: patterns always leave a fair way through.
  function spawnRow(z) {
    const roll = rng();
    const freeLane = rngInt(rng, 0, 2);
    if (roll < 0.16) {
      // Open stretch: just corn, sometimes a golden cob at the end.
      spawnCornLine(freeLane, z, 6, 6);
      return;
    }
    if (roll < 0.30) {
      // Full-width slide check.
      spawnObstacle(rng() < 0.6 ? 'knives' : 'beam', 1, z);
      if (rng() < 0.5) spawnCornLine(freeLane, z - 6, 4);
      return;
    }
    if (roll < 0.62) {
      // One blocked lane.
      const lane = rngInt(rng, 0, 2);
      const kind = rngPick(rng, ['hay', 'fence', 'oven', 'hay', 'fence']);
      spawnObstacle(kind, lane, z);
      const other = (lane + 1 + rngInt(rng, 0, 1)) % 3;
      if (rng() < 0.65) spawnCornLine(other, z - 1, 4);
      return;
    }
    // Two blocked lanes — the free one is signposted with corn.
    const kinds = ['hay', 'fence', 'oven'];
    for (let lane = 0; lane < 3; lane++) {
      if (lane === freeLane) continue;
      spawnObstacle(rngPick(rng, kinds), lane, z);
    }
    spawnCornLine(freeLane, z - 1, 5);
  }

  /* ---------- run state ---------- */
  const S = {
    state: 'title', // title | play | paused | caught | escaped
    distance: 0,
    score: 0,
    corn: 0,
    lives: CONFIG.lives,
    danger: 0.18,
    speed: 0,
    lane: 1,
    laneX: 0,
    jumpY: 0,
    vy: 0,
    sliding: 0,
    invulnerable: 0,
    runPhase: 0,
    time: 0,
    nextRowIn: 30, // metres until the next obstacle row spawns
    best: 0,
    frozen: false,
    shake: 0,
  };
  try { S.best = Number(window.localStorage.getItem('wattle-dash-best') || 0) || 0; } catch (e) { S.best = 0; }

  function saveBest() {
    if (S.distance > S.best) {
      S.best = Math.floor(S.distance);
      try { window.localStorage.setItem('wattle-dash-best', String(S.best)); } catch (e) { /* private mode */ }
    }
  }

  /* ---------- HUD / screens ---------- */
  const el = id => document.getElementById(id);
  const hud = el('hud'), titleScreen = el('title-screen'), endScreen = el('end-screen');
  let toastTimer = 0;
  function toast(text, seconds = 1.1) {
    el('toast').textContent = text;
    el('toast').style.opacity = '1';
    toastTimer = seconds;
  }
  function refreshHud() {
    el('hud-score').textContent = Math.floor(S.score).toLocaleString('en-US');
    el('hud-dist').textContent = Math.floor(S.distance);
    el('hud-corn').textContent = S.corn;
    el('hud-lives').innerHTML = [0, 1, 2].map(i =>
      i < S.lives ? '♥' : '<span class="lost">♥</span>').join('');
    el('hud-best').textContent = 'BEST ' + Math.max(S.best, Math.floor(S.distance)) + ' m';
    const left = Math.max(0, Math.ceil(CONFIG.freedomDistance - S.distance));
    el('progress-left').textContent = left.toLocaleString('en-US');
    el('progress-fill').style.width = Math.min(100, (S.distance / CONFIG.freedomDistance) * 100) + '%';
    el('danger-fill').style.width = Math.round(S.danger * 100) + '%';
    el('danger-wrap').style.opacity = S.danger > 0.34 ? '1' : '0.35';
    el('hud-kmh').textContent = Math.round(S.speed * 3.6);
  }
  function showEnd(escaped) {
    el('end-title').textContent = escaped ? 'ESCAPED!' : 'CAUGHT!';
    el('end-title').className = 'end-title ' + (escaped ? 'escaped' : 'caught');
    el('end-sub').textContent = escaped
      ? 'Through the Freedom Gate — no Thanksgiving table for you this year! 🦃💨'
      : 'The farmer got you at ' + Math.floor(S.distance) + ' m… the oven is already warm. 🍗';
    el('end-dist').textContent = Math.floor(S.distance) + ' m';
    el('end-score').textContent = Math.floor(S.score).toLocaleString('en-US');
    el('end-corn').textContent = S.corn;
    el('end-best').textContent = S.best + ' m';
    endScreen.classList.remove('hidden');
  }

  /* ---------- run control ---------- */
  function startRun() {
    for (const o of obstacles) releaseObstacle(o);
    obstacles.length = 0;
    for (const c of corns) scene.remove(c.obj);
    corns.length = 0;
    S.distance = 0; S.score = 0; S.corn = 0;
    S.lives = CONFIG.lives;
    S.danger = 0.18;
    S.speed = CONFIG.startSpeed;
    S.lane = 1; S.laneX = 0;
    S.jumpY = 0; S.vy = 0; S.sliding = 0; S.invulnerable = 0;
    S.nextRowIn = 34;
    S.state = 'play';
    gate.visible = false;
    titleScreen.classList.add('hidden');
    endScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    Sound.unlock();
    Sound.gobble();
    toast('RUN, TURKEY, RUN!', 1.2);
    refreshHud();
  }

  function endRun(escaped) {
    S.state = escaped ? 'escaped' : 'caught';
    saveBest();
    if (escaped) Sound.escaped(); else { Sound.caught(); }
    showEnd(escaped);
    refreshHud();
  }

  function stumble(obstacleKind) {
    S.lives -= 1;
    S.danger = Math.min(1, S.danger + CONFIG.dangerFromHit);
    S.invulnerable = CONFIG.invulnerableSeconds;
    S.shake = 0.5;
    Sound.thud();
    Sound.farmerShout();
    if (S.lives <= 0 || S.danger >= CONFIG.farmerCatchDanger) {
      toast('GOT YOU!', 1.4);
      endRun(false);
    } else {
      toast(obstacleKind === 'oven' ? 'INTO THE OVEN?! SHAKE IT OFF!' : 'OUCH! THE FARMER GAINS!', 1.1);
    }
  }

  /* ---------- input ---------- */
  function handleActions() {
    for (const action of Input.drain()) {
      if (action === 'mute') {
        toast(Sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', 0.7);
        continue;
      }
      if (S.state === 'title') {
        if (action === 'confirm' || action === 'jump') startRun();
        continue;
      }
      if (S.state === 'caught' || S.state === 'escaped') {
        if (action === 'confirm' || action === 'restart' || action === 'jump') startRun();
        continue;
      }
      if (action === 'pause') {
        S.state = S.state === 'paused' ? 'play' : 'paused';
        toast(S.state === 'paused' ? 'PAUSED' : 'RUN!', 0.7);
        continue;
      }
      if (S.state !== 'play') continue;
      if (action === 'restart') { startRun(); continue; }
      if (action === 'left' && S.lane > 0) { S.lane -= 1; Sound.lane(); }
      if (action === 'right' && S.lane < 2) { S.lane += 1; Sound.lane(); }
      if (action === 'jump' && S.jumpY <= 0.001 && S.sliding <= 0) {
        S.vy = CONFIG.jumpVelocity;
        Sound.jump();
      }
      if (action === 'slide') {
        if (S.jumpY > 0.4) { S.vy = -CONFIG.gravity * 0.9; } // slam down into the slide
        S.sliding = CONFIG.slideSeconds;
        Sound.slide();
      }
    }
  }
  el('btn-play').addEventListener('click', () => { Sound.click(); startRun(); });
  el('btn-again').addEventListener('click', () => { Sound.click(); startRun(); });

  /* ---------- per-frame update ---------- */
  function updatePlay(dt) {
    S.speed = Math.min(CONFIG.maxSpeed, S.speed + CONFIG.speedRamp * dt);
    const step = S.speed * dt;
    S.distance += step;
    S.score += step * CONFIG.scorePerMetre / 10;
    S.runPhase += dt * (7 + S.speed * 0.55);

    // Lane movement, smooth with a banking lean.
    const targetX = CONFIG.laneXs[S.lane];
    const prevX = S.laneX;
    S.laneX += (targetX - S.laneX) * Math.min(1, dt / CONFIG.laneSwitchSeconds);
    const lean = THREE.MathUtils.clamp((S.laneX - prevX) * 2.4, -0.5, 0.5);

    // Jump / slide physics.
    if (S.vy !== 0 || S.jumpY > 0) {
      S.jumpY += S.vy * dt;
      S.vy -= CONFIG.gravity * dt;
      if (S.jumpY <= 0) { S.jumpY = 0; S.vy = 0; }
    }
    if (S.sliding > 0) S.sliding -= dt;
    if (S.invulnerable > 0) S.invulnerable -= dt;

    // The farmer breathes down your neck after a stumble, then falls back.
    S.danger = Math.max(0.1, S.danger - CONFIG.dangerRecovery * dt);

    // Spawn rows ahead.
    S.nextRowIn -= step;
    if (S.nextRowIn <= 0 && S.distance < CONFIG.freedomDistance - 60) {
      const gap = Math.max(CONFIG.spawnGapMin, CONFIG.spawnGapStart - S.speed * 0.3);
      S.nextRowIn = gap * rngRange(rng, 0.9, 1.25);
      spawnRow(-178);
    }

    // Obstacles stream past; judge each as it crosses the turkey's z.
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.obj.position.z += step;
      if (o.obj.userData.fire) {
        const f = 0.85 + Math.sin(S.time * 31 + i) * 0.15;
        o.obj.userData.fire.scale.set(f, 0.9 + Math.cos(S.time * 27 + i) * 0.12, 1);
      }
      if (!o.judged && o.obj.position.z >= -0.4) {
        o.judged = true;
        const inLane = o.fullWidth || o.lane === S.lane;
        if (inLane) {
          let cleared = false;
          if (o.clearHeight > 50) cleared = false;                    // oven: never jumpable
          else if (o.clearHeight > 0) cleared = S.jumpY > o.clearHeight * 0.55; // jump checks
          else cleared = S.sliding > 0;                               // slide checks
          if (!cleared && S.invulnerable <= 0) stumble(o.kind);
          else if (!cleared) { /* ghosted through while invulnerable */ }
        } else if (Math.abs(o.lane - S.lane) === 1 && o.clearHeight <= 50) {
          S.score += CONFIG.nearMissScore;
        }
      }
      if (o.obj.position.z > CONFIG.recycleZ) {
        releaseObstacle(o);
        obstacles.splice(i, 1);
      }
    }

    // Corn pickups.
    for (let i = corns.length - 1; i >= 0; i--) {
      const c = corns[i];
      c.obj.position.z += step;
      c.obj.rotation.y += dt * 3.2;
      if (!c.taken && Math.abs(c.obj.position.z) < 1.0 && c.lane === S.lane &&
          Math.abs(S.jumpY + 0.8 - c.obj.position.y) < 1.15) {
        c.taken = true;
        S.corn += 1;
        S.score += c.golden ? CONFIG.goldenCornScore : CONFIG.cornScore;
        if (c.golden) { Sound.golden(); toast('GOLDEN CORN! +' + CONFIG.goldenCornScore, 0.8); }
        else Sound.corn();
        scene.remove(c.obj);
        corns.splice(i, 1);
        continue;
      }
      if (c.obj.position.z > CONFIG.recycleZ) {
        scene.remove(c.obj);
        corns.splice(i, 1);
      }
    }

    // The Freedom Gate appears in the last stretch and ends the run.
    const gateZ = -(CONFIG.freedomDistance - S.distance);
    if (gateZ > -190) {
      gate.visible = true;
      gate.position.z = gateZ;
    }
    if (S.distance >= CONFIG.freedomDistance) {
      endRun(true);
    }

    // Pose the turkey.
    turkey.position.x = S.laneX;
    turkey.position.y = S.jumpY;
    const mode = S.sliding > 0 ? 'slide' : (S.jumpY > 0.05 ? 'jump' : 'run');
    poseTurkey(turkey, mode, S.time, S.runPhase);
    if (mode !== 'slide' && mode !== 'caught') turkey.rotation.z = -lean;
    turkey.rotation.y = -lean * 0.7;
    // Blink while invulnerable.
    turkey.visible = S.invulnerable <= 0 || Math.floor(S.time * 14) % 2 === 0;

    refreshHud();
    return step;
  }

  function updateAmbient(dt, worldStep) {
    // Scroll the ground textures and stream the scenery.
    env.dirtTex.offset.y -= worldStep / 8;
    env.grass.material.map.offset.y -= worldStep / 4;
    for (const m of movers) {
      m.obj.position.z += worldStep;
      if (m.obj.position.z > 16) {
        if (m.kind === 'fence') m.obj.position.z -= 220;
        else if (m.kind === 'landmark') m.obj.position.z -= 260;
        else {
          m.obj.position.z = -185 - rng() * 10;
          const side = rng() < 0.5 ? -1 : 1;
          m.obj.position.x = side * rngRange(rng, 7.5, 24);
        }
      }
    }
    for (const w of windmills) w.userData.hub.rotation.z += dt * 0.7;
    env.clouds.children.forEach((cloud, i) => {
      cloud.position.x += dt * (0.4 + (i % 3) * 0.2);
      if (cloud.position.x > 95) cloud.position.x = -95;
    });
    // The sun and its light follow the turkey so shadows stay crisp.
    env.sun.position.set(turkey.position.x - 28, 38, turkey.position.z - 60);
    env.sun.target.position.set(turkey.position.x, 0, turkey.position.z - 6);
  }

  function placeFarmer(dt) {
    // danger 0.1 -> behind the camera, unseen; danger 1 -> at the turkey's
    // tail. He drifts in from the turkey's right so he never hides it.
    const back = 11.8 - S.danger * 6.4;
    const side = 1.35 * THREE.MathUtils.clamp((S.danger - 0.3) / 0.7, 0, 1);
    farmer.position.z += ((turkey.position.z + back) - farmer.position.z) * Math.min(1, dt * 5);
    farmer.position.x += ((turkey.position.x * 0.92 + side) - farmer.position.x) * Math.min(1, dt * 4);
    poseFarmer(farmer, S.time, S.runPhase * 1.04, S.danger > 0.45);
  }

  function placeCamera(dt) {
    const targetX = turkey.position.x * 0.52;
    camera.position.x += (targetX - camera.position.x) * Math.min(1, dt * 6);
    camera.position.y = 4.3 + turkey.position.y * 0.22;
    camera.position.z = 8.4;
    if (S.shake > 0) {
      S.shake -= dt;
      camera.position.x += (rng() - 0.5) * S.shake * 0.5;
      camera.position.y += (rng() - 0.5) * S.shake * 0.5;
    }
    camera.lookAt(turkey.position.x * 0.72, 1.35 + turkey.position.y * 0.3, -12);
  }

  /* ---------- screenshot staging ---------- */
  function stageShot(mode) {
    S.frozen = true;
    hud.classList.remove('hidden');
    if (mode === 'title') {
      S.state = 'title';
      hud.classList.add('hidden');
      titleScreen.classList.remove('hidden');
      S.danger = 0.55;
      turkey.position.set(-2.3, 0, -0.8);
      poseTurkey(turkey, 'run', 0, 2.2);
      turkey.rotation.y = -0.55;
      farmer.position.set(2.4, 0, 1.2);
      poseFarmer(farmer, 0, 2.0, true);
      spawnObstacle('oven', 0, -16);
      spawnObstacle('hay', 2, -24);
      spawnCornLine(1, -9, 4);
      for (const c of corns) c.obj.position.y = 0.8;
      camera.position.set(0, 3.2, 8.8);
      camera.lookAt(0.2, 1.3, -12);
    } else if (mode === 'play') {
      S.state = 'play';
      titleScreen.classList.add('hidden');
      S.distance = 486; S.score = 5840; S.corn = 23; S.lives = 2;
      S.danger = 0.62; S.speed = 19;
      S.lane = 1; S.laneX = 0.4; S.jumpY = 1.15;
      turkey.position.set(0.4, 1.15, 0);
      poseTurkey(turkey, 'jump', 0, 4.4);
      turkey.rotation.z = -0.12;
      farmer.position.set(2.6, 0, 3.4);
      poseFarmer(farmer, 0, 4.1, true);
      spawnObstacle('hay', 1, -5.5);
      spawnObstacle('oven', 0, -17);
      spawnObstacle('knives', 1, -30);
      spawnCornLine(2, -10, 5);
      spawnCornLine(1, -24, 4);
      camera.position.set(0.2, 4.6, 8.4);
      camera.lookAt(0.3, 1.5, -12);
      refreshHud();
    } else if (mode === 'end') {
      S.state = 'caught';
      titleScreen.classList.add('hidden');
      S.distance = 863; S.score = 9120; S.corn = 31; S.lives = 0; S.best = 863;
      turkey.position.set(-1.5, 0.25, 0.4);
      poseTurkey(turkey, 'caught', 0, 0);
      farmer.position.set(1.7, 0, 2.6);
      poseFarmer(farmer, 0, 1.2, true);
      spawnObstacle('oven', 2, -13);
      spawnObstacle('fence', 0, -21);
      camera.position.set(0, 3.6, 8.6);
      camera.lookAt(0, 1.5, -10);
      refreshHud();
      showEnd(false);
    } else if (mode === 'escaped') {
      S.state = 'escaped';
      titleScreen.classList.add('hidden');
      S.distance = CONFIG.freedomDistance; S.score = 17480; S.corn = 47; S.lives = 2; S.best = CONFIG.freedomDistance;
      gate.visible = true;
      gate.position.z = -13;
      turkey.position.set(-2.6, 0.9, -2.5);
      poseTurkey(turkey, 'free', 0, 0);
      turkey.rotation.y = -0.6;
      farmer.position.set(3.1, 0, 4.2);
      poseFarmer(farmer, 0, 0.4, false);
      camera.position.set(0, 4.0, 8.8);
      camera.lookAt(0, 2.0, -14);
      refreshHud();
      showEnd(true);
    }
    if (mode === 'title') el('title-best').textContent = S.best > 0 ? 'Your best escape: ' + S.best + ' m' : '';
    renderer.render(scene, camera);
  }

  /* ---------- main loop ---------- */
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (S.frozen) { renderer.render(scene, camera); return; }
    S.time += dt;
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) el('toast').style.opacity = '0';
    }
    handleActions();

    if (S.state === 'play') {
      const step = updatePlay(dt);
      updateAmbient(dt, step);
      placeFarmer(dt);
    } else if (S.state === 'title') {
      // Attract mode: the world drifts past a turkey running on the spot.
      S.runPhase += dt * 8;
      poseTurkey(turkey, 'run', S.time, S.runPhase);
      turkey.position.x = Math.sin(S.time * 0.4) * 0.4;
      S.danger = 0.5 + Math.sin(S.time * 0.7) * 0.12;
      farmer.position.z = 5.2;
      farmer.position.x = turkey.position.x + 0.8;
      poseFarmer(farmer, S.time, S.runPhase * 1.04, true);
      updateAmbient(dt, dt * 5.5);
      camera.position.x += ((turkey.position.x * 0.5 - 0.6) - camera.position.x) * Math.min(1, dt * 3);
      camera.position.y = 3.6 + Math.sin(S.time * 0.5) * 0.25;
      camera.lookAt(0.2, 1.7, -14);
    } else if (S.state === 'caught' || S.state === 'escaped') {
      // Hold the final tableau, gently breathing.
      if (S.state === 'caught') {
        farmer.position.z = 2.3;
        poseFarmer(farmer, S.time, 1.2, true);
        poseTurkey(turkey, 'caught', S.time, 0);
      } else {
        poseTurkey(turkey, 'free', S.time, 0);
        turkey.position.y = 0.55 + Math.abs(Math.sin(S.time * 3)) * 0.18;
      }
      updateAmbient(dt, 0);
    } else if (S.state === 'paused') {
      // Render the frozen run as-is.
    }
    if (S.state === 'play' || S.state === 'paused') placeCamera(dt);
    env.sun.position.set(turkey.position.x - 28, 38, -60);
    env.sun.target.position.set(turkey.position.x, 0, -6);
    renderer.render(scene, camera);
  }

  el('title-best').textContent = S.best > 0 ? 'Your best escape: ' + S.best + ' m' : '';
  refreshHud();
  if (shotMode) stageShot(shotMode);
  requestAnimationFrame(frame);
})();
