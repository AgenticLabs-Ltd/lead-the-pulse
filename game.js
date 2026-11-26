(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 540;
  const FEEDBACK_MS = 850;
  const WAVES_PER_SECTOR = 5;
  const SECTORS = [
    { name: "ORBIT", modifier: "STRAIGHT PATH", description: "Follow the full trajectory. The exit is a clean continuation.", drift: false, blink: false, echo: false },
    { name: "DRIFT", modifier: "CROSSWIND", description: "The arrow above cover shows the hidden vertical push.", drift: true, blink: false, echo: false },
    { name: "PHANTOM", modifier: "SIGNAL BLINK", description: "The pulse flickers, but its fading trail still reveals the path.", drift: false, blink: true, echo: false },
    { name: "TURBULENCE", modifier: "WIND + BLINK", description: "Read the trail and compensate for the arrow's vertical push.", drift: true, blink: true, echo: false },
    { name: "CORE", modifier: "ALL SIGNALS", description: "Faster pulses, crosswind, blink, and a dim trailing echo.", drift: true, blink: true, echo: true },
  ];
  const TOTAL_WAVES = WAVES_PER_SECTOR * SECTORS.length;
  const UPGRADE_PAIRS = [
    [
      { id: "wide", name: "WIDE LENS", detail: "+14 aim radius · 10% fewer points" },
      { id: "focus", name: "FOCUS COIL", detail: "−8 aim radius · 30% more points" },
    ],
    [
      { id: "reserve", name: "RESERVE CELL", detail: "+2 maximum integrity and repair 2" },
      { id: "stabilizer", name: "STABILIZER", detail: "Halve every crosswind shift" },
    ],
    [
      { id: "longread", name: "LONG READ", detail: "18% slower pulses · 10% fewer points" },
      { id: "surge", name: "SURGE DRIVE", detail: "15% faster pulses · 25% more points" },
    ],
    [
      { id: "truesight", name: "TRUE SIGHT", detail: "Remove signal blink from the final sector" },
      { id: "chain", name: "CHAIN DRIVE", detail: "Stronger score boost from each streak" },
    ],
  ];
  const COVER_LEFT = 420;
  const COVER_RIGHT = 540;
  const HIT_RADIUS = 58;
  const STORAGE_PREFIX = "lead-the-pulse:circuit-v1:";
  const boardMode = new URLSearchParams(location.search).has("board");
  const byId = (id) => document.getElementById(id);
  const boardList = byId("board-list");
  const boardEmpty = byId("board-empty");
  const boardDay = byId("board-day");
  const arenaDate = byId("arena-date");
  const currentDay = () => new Date().toISOString().slice(0, 10);

  function readBoard(day = currentDay()) {
    try {
      const entries = JSON.parse(localStorage.getItem(STORAGE_PREFIX + day) || "[]");
      if (!Array.isArray(entries)) return [];
      return entries
        .filter((entry) => entry && /^[A-Z0-9]{1,3}$/.test(entry.name) && Number.isFinite(entry.score) && entry.score >= 0)
        .sort((a, b) => b.score - a.score || a.at - b.at)
        .slice(0, 10);
    } catch {
      return [];
    }
  }

  function renderBoard() {
    const day = currentDay();
    const entries = readBoard(day);
    boardDay.textContent = `${day} / UTC CIRCUIT`;
    arenaDate.textContent = `${day} / DAILY CIRCUIT`;
    boardList.replaceChildren();
    for (const entry of entries) {
      const row = document.createElement("li");
      const name = document.createElement("span");
      const points = document.createElement("span");
      name.className = "name";
      points.className = "points";
      name.textContent = entry.name;
      points.textContent = entry.score.toLocaleString("en-US");
      row.append(name, points);
      boardList.append(row);
    }
    boardEmpty.hidden = entries.length > 0;
  }

  renderBoard();
  window.addEventListener("storage", renderBoard);
  if (boardMode) {
    document.body.classList.add("board-mode");
    setInterval(renderBoard, 5_000);
    return;
  }

  const canvas = byId("arena");
  const ctx = canvas.getContext("2d", { alpha: false });
  const readyOverlay = byId("ready-overlay");
  const choiceOverlay = byId("choice-overlay");
  const resultOverlay = byId("result-overlay");
  const statusMessage = byId("status-message");
  const integrityValue = byId("integrity-value");
  const scoreValue = byId("score-value");
  const streakValue = byId("streak-value");
  const waveValue = byId("wave-value");
  const sectorList = byId("sector-list");
  const upgradeList = byId("upgrade-list");
  const choiceGrid = byId("choice-grid");
  const soundButton = byId("sound-toggle");
  const callsign = byId("callsign");
  const saveButton = byId("save-button");
  const state = {
    phase: "ready", runDate: null, random: null, pausedAt: 0,
    wave: null, waves: 0, score: 0, streak: 0, bestStreak: 0,
    hits: 0, perfects: 0, attempts: 0, integrity: 6, maxIntegrity: 6,
    upgrades: [], saved: false, sound: false,
    pointer: { x: WIDTH * 0.5, y: HEIGHT * 0.5 },
  };
  let audioContext = null;
  let viewWidth = WIDTH;
  let viewOffset = 0;

  function hashDay(day) {
    let hash = 2166136261;
    for (const char of day) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value = (value + 0x6d2b79f5) >>> 0;
      let next = value;
      next = Math.imul(next ^ (next >>> 15), next | 1);
      next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
      return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setStatus(message) {
    if (statusMessage.textContent !== message) statusMessage.textContent = message;
  }

  function tone(frequency, duration = 0.09, type = "sine") {
    if (!state.sound) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      gain.gain.setValueAtTime(0.045, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch {
      state.sound = false;
      soundButton.setAttribute("aria-pressed", "false");
      soundButton.textContent = "SOUND OFF";
    }
  }

  function spawnWave(now) {
    const sectorIndex = Math.floor(state.waves / WAVES_PER_SECTOR);
    const sector = SECTORS[sectorIndex];
    const direction = state.random() < 0.5 ? 1 : -1;
    const speed = (175 + state.random() * 48 + sectorIndex * 19) *
      (state.upgrades.includes("longread") ? 0.82 : state.upgrades.includes("surge") ? 1.15 : 1);
    const startX = direction === 1 ? 82 : 878;
    const entryX = direction === 1 ? COVER_LEFT : COVER_RIGHT;
    const exitX = direction === 1 ? COVER_RIGHT + 13 : COVER_LEFT - 13;
    const velocityY = (state.random() - 0.5) * 68;
    const startY = 175 + state.random() * 180;
    const entryTime = Math.abs(entryX - startX) / speed;
    const exitTime = Math.abs(exitX - startX) / speed;
    const wind = sector.drift ? (state.random() < 0.5 ? -1 : 1) * (36 + Math.round(state.random() * 24)) *
      (state.upgrades.includes("stabilizer") ? 0.5 : 1) : 0;
    state.waves++;
    state.wave = {
      direction, speed, startX, startY, velocityY, entryX, exitX, wind, sectorIndex,
      exitY: startY + velocityY * exitTime + wind,
      entryTime, exitTime, startedAt: now, resolvedAt: 0,
      hit: false, perfect: false, shot: null, points: 0,
    };
    updateSectorDisplay();
    setStatus(`SECTOR ${sectorIndex + 1} / PULSE ${String(state.waves).padStart(2, "0")} / TRACK IT`);
  }

  function updateHud() {
    integrityValue.innerHTML = `${String(state.integrity).padStart(2, "0")}<span class="hud-unit">/ ${String(state.maxIntegrity).padStart(2, "0")}</span>`;
    scoreValue.textContent = String(state.score).padStart(5, "0");
    streakValue.innerHTML = `${String(state.streak).padStart(2, "0")}<span class="hud-unit">x</span>`;
    waveValue.innerHTML = `${String(state.waves).padStart(2, "0")}<span class="hud-unit">/ ${TOTAL_WAVES}</span>`;
  }

  function updateSectorDisplay() {
    const index = Math.min(Math.floor(Math.max(0, state.waves - 1) / WAVES_PER_SECTOR), SECTORS.length - 1);
    const sector = SECTORS[index];
    byId("sector-number").textContent = String(index + 1).padStart(2, "0");
    byId("sector-name").textContent = sector.name;
    byId("modifier-name").textContent = sector.modifier;
    byId("modifier-description").textContent = sector.description;
    sectorList.replaceChildren();
    SECTORS.forEach((item, itemIndex) => {
      const row = document.createElement("div");
      row.className = `sector-step ${itemIndex < index ? "cleared" : itemIndex === index ? "current" : ""}`;
      const number = document.createElement("span");
      const name = document.createElement("strong");
      const condition = document.createElement("small");
      number.textContent = String(itemIndex + 1).padStart(2, "0");
      name.textContent = item.name;
      condition.textContent = item.modifier;
      row.append(number, name, condition);
      sectorList.append(row);
    });
    upgradeList.replaceChildren();
    const title = document.createElement("span");
    title.className = "side-kicker";
    title.textContent = "YOUR UPGRADES";
    upgradeList.append(title);
    if (!state.upgrades.length) {
      const empty = document.createElement("p");
      empty.textContent = "Clear a sector to choose an upgrade.";
      upgradeList.append(empty);
    } else {
      for (const id of state.upgrades) {
        const upgrade = UPGRADE_PAIRS.flat().find((item) => item.id === id);
        const chip = document.createElement("span");
        chip.className = "upgrade-chip";
        chip.textContent = upgrade.name;
        upgradeList.append(chip);
      }
    }
  }

  function startRun() {
    const now = performance.now();
    state.phase = "playing";
    state.runDate = currentDay();
    state.random = seededRandom(hashDay(state.runDate));
    state.pausedAt = 0;
    state.waves = 0;
    state.score = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.hits = 0;
    state.perfects = 0;
    state.attempts = 0;
    state.integrity = 6;
    state.maxIntegrity = 6;
    state.upgrades = [];
    state.saved = false;
    state.pointer = { x: WIDTH * 0.5, y: HEIGHT * 0.5 };
    document.body.classList.add("in-run");
    readyOverlay.classList.add("hidden");
    choiceOverlay.classList.add("hidden");
    resultOverlay.classList.add("hidden");
    canvas.focus({ preventScroll: true });
    saveButton.disabled = false;
    spawnWave(now);
    updateHud();
    tone(480, 0.08);
    requestAnimationFrame(() => document.querySelector(".game-card").scrollIntoView({ block: "start", behavior: "instant" }));
  }

  function finishRun(victory = false) {
    if (state.phase !== "playing") return;
    state.phase = "result";
    byId("result-kicker").textContent = victory ? "CIRCUIT COMPLETE" : "SIGNAL LOST";
    byId("result-title").textContent = victory ? "The circuit is yours." : "The circuit still turns.";
    byId("result-score").textContent = String(state.score).padStart(5, "0");
    byId("result-hits").textContent = `${state.hits} INTERCEPTS`;
    byId("result-sector").textContent = `${victory ? SECTORS.length : Math.ceil(state.waves / WAVES_PER_SECTOR)} / ${SECTORS.length} SECTORS`;
    byId("result-streak").textContent = `${state.bestStreak} BEST STREAK`;
    saveButton.disabled = state.score === 0;
    resultOverlay.classList.remove("hidden");
    setStatus(victory ? "CIRCUIT CLEARED / SAVE YOUR SCORE" : "SIGNAL LOST / SAVE YOUR SCORE OR TRY AGAIN");
    tone(640, 0.18);
    renderBoard();
  }

  function showChoice() {
    const completed = state.waves / WAVES_PER_SECTOR;
    const pair = UPGRADE_PAIRS[completed - 1];
    state.phase = "choice";
    state.integrity = Math.min(state.maxIntegrity, state.integrity + 1);
    state.score += 200 * completed;
    updateHud();
    byId("choice-kicker").textContent = `SECTOR ${String(completed).padStart(2, "0")} CLEAR / +${200 * completed} POINTS`;
    byId("choice-description").textContent = `${SECTORS[completed].name} is next. ${SECTORS[completed].description}`;
    choiceGrid.replaceChildren();
    for (const [index, upgrade] of pair.entries()) {
      const button = document.createElement("button");
      button.className = "choice-card";
      button.type = "button";
      button.innerHTML = `<span class="choice-number">0${index + 1} / UPGRADE</span><strong></strong><small></small><span class="choice-select">SELECT →</span>`;
      button.querySelector("strong").textContent = upgrade.name;
      button.querySelector("small").textContent = upgrade.detail;
      button.addEventListener("click", () => chooseUpgrade(upgrade.id));
      choiceGrid.append(button);
    }
    choiceOverlay.classList.remove("hidden");
    setStatus(`SECTOR ${completed} CLEAR / CHOOSE YOUR UPGRADE`);
    tone(720, 0.12, "triangle");
    requestAnimationFrame(() => choiceGrid.querySelector("button")?.focus({ preventScroll: true }));
  }

  function chooseUpgrade(id) {
    if (state.phase !== "choice" || !UPGRADE_PAIRS.flat().some((item) => item.id === id)) return;
    state.upgrades.push(id);
    if (id === "reserve") {
      state.maxIntegrity += 2;
      state.integrity = Math.min(state.maxIntegrity, state.integrity + 2);
    }
    state.phase = "playing";
    choiceOverlay.classList.add("hidden");
    spawnWave(performance.now());
    updateHud();
    canvas.focus({ preventScroll: true });
    tone(550, 0.09, "triangle");
  }

  function completeWave(now) {
    if (state.integrity <= 0) {
      finishRun(false);
    } else if (state.waves >= TOTAL_WAVES) {
      finishRun(true);
    } else if (state.waves % WAVES_PER_SECTOR === 0) {
      showChoice();
    } else {
      spawnWave(now);
    }
  }

  function resolveWave(now, shot) {
    const wave = state.wave;
    if (!wave || wave.resolvedAt) return;
    wave.resolvedAt = now;
    wave.shot = shot;
    state.attempts++;
    const distance = shot ? Math.hypot(shot.x - wave.exitX, shot.y - wave.exitY) : Infinity;
    const radius = HIT_RADIUS + (state.upgrades.includes("wide") ? 14 : state.upgrades.includes("focus") ? -8 : 0);
    wave.hit = distance <= radius;
    wave.perfect = distance <= 17;
    if (wave.hit) {
      state.hits++;
      if (wave.perfect) state.perfects++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      const elapsed = (now - wave.startedAt) / 1000;
      const timing = Math.max(0, 1 - Math.abs(wave.exitTime - elapsed) / (wave.exitTime - wave.entryTime));
      const accuracyBonus = Math.round(160 * (1 - distance / radius));
      const timingBonus = Math.round(50 * timing);
      const multiplier = 1 + Math.min(state.streak - 1, 5) * (state.upgrades.includes("chain") ? 0.25 : 0.15);
      const riskBonus = state.upgrades.includes("focus") ? 1.3 : state.upgrades.includes("wide") ? 0.9 : 1;
      const paceBonus = state.upgrades.includes("surge") ? 1.25 : state.upgrades.includes("longread") ? 0.9 : 1;
      wave.points = Math.round((100 + accuracyBonus + timingBonus) * multiplier * riskBonus * paceBonus);
      state.score += wave.points;
      if (wave.perfect && state.integrity < state.maxIntegrity && state.perfects % 3 === 0) state.integrity++;
      setStatus(`${wave.perfect ? "PERFECT LEAD" : "INTERCEPT"} / +${wave.points}`);
      tone(wave.perfect ? 790 : 580, 0.12, "triangle");
    } else {
      state.streak = 0;
      state.integrity = Math.max(0, state.integrity - 1);
      setStatus(shot ? "WIDE / FOLLOW THE DIRECTION" : "PULSE ESCAPED / FIRE DURING COVER");
      tone(160, 0.12, "sawtooth");
    }
    updateHud();
  }

  function fireAt(x, y) {
    if (state.phase !== "playing" || document.hidden) return;
    const wave = state.wave;
    if (!wave || wave.resolvedAt) return;
    const now = performance.now();
    const elapsed = (now - wave.startedAt) / 1000;
    if (elapsed < wave.entryTime) {
      setStatus("WAIT FOR COVER / TRACK THE PULSE");
      return;
    }
    if (elapsed >= wave.exitTime) return;
    resolveWave(now, { x, y });
  }

  function saveScore() {
    if (state.phase !== "result" || state.saved || state.score === 0) return;
    const name = callsign.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3) || "ACE";
    callsign.value = name;
    const day = state.runDate;
    const entries = readBoard(day);
    entries.push({ name, score: state.score, at: Date.now() });
    entries.sort((a, b) => b.score - a.score || a.at - b.at);
    try {
      localStorage.setItem(STORAGE_PREFIX + day, JSON.stringify(entries.slice(0, 10)));
      state.saved = true;
      saveButton.disabled = true;
      setStatus("SCORE SAVED / THE BOARD IS YOURS");
      renderBoard();
      tone(870, 0.14);
    } catch {
      setStatus("LOCAL STORAGE UNAVAILABLE / SCORE NOT SAVED");
    }
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3_000_000 / (rect.width * rect.height)));
    const pixelWidth = Math.max(1, Math.round(rect.width * ratio));
    const pixelHeight = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    viewWidth = rect.width / rect.height * HEIGHT;
    viewOffset = (viewWidth - WIDTH) / 2;
    const scale = canvas.height / HEIGHT;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function ring(x, y, radius, color, width = 2) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function text(label, x, y, color = "#8da9c0", size = 12, align = "left") {
    ctx.fillStyle = color;
    ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Consolas, monospace`;
    ctx.textAlign = align;
    ctx.fillText(label, x, y);
    ctx.textAlign = "left";
  }

  function drawBackground(now) {
    const background = ctx.createLinearGradient(0, 0, viewWidth, HEIGHT);
    background.addColorStop(0, "#0e2035");
    background.addColorStop(1, "#081422");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, viewWidth, HEIGHT);

    ctx.strokeStyle = "#33506a59";
    ctx.lineWidth = 1;
    for (let x = 40; x <= viewWidth; x += 40) line(x, 0, x, HEIGHT, "#33506a4f");
    for (let y = 20; y <= HEIGHT; y += 40) line(0, y, viewWidth, y, "#33506a4f");
    line(0, HEIGHT / 2, viewWidth, HEIGHT / 2, "#6bc4c043", 2);
    ctx.strokeStyle = "#4f789a58";
    ctx.strokeRect(28, 28, viewWidth - 56, HEIGHT - 56);
    text("PREDICTION FIELD", 48, 56, "#57758e", 11);
    text("ONE SHOT / ONE PULSE", viewWidth - 48, 56, "#57758e", 11, "right");
    text("LEFT APPROACH", 48, HEIGHT - 49, "#52738c", 10);
    text("RIGHT APPROACH", viewWidth - 48, HEIGHT - 49, "#52738c", 10, "right");

    const scanY = 84 + ((now * 0.02) % (HEIGHT - 168));
    line(29, scanY, viewWidth - 29, scanY, "#79f3e511");
  }

  function drawTarget(x, y, faded = false) {
    ctx.save();
    ctx.shadowColor = faded ? "#f8d98b" : "#79f3e5";
    ctx.shadowBlur = faded ? 28 : 22;
    ctx.fillStyle = faded ? "#f8d98b" : "#79f3e5";
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ring(x, y, 18, faded ? "#f8d98b99" : "#79f3e588", 2);
    line(x - 28, y, x - 18, y, "#d3fff6a0");
    line(x + 18, y, x + 28, y, "#d3fff6a0");
  }

  function drawCover(active, exitX, now) {
    ctx.save();
    const fill = ctx.createLinearGradient(COVER_LEFT, 0, COVER_RIGHT, 0);
    fill.addColorStop(0, "#122338");
    fill.addColorStop(0.5, "#081321");
    fill.addColorStop(1, "#122338");
    ctx.shadowColor = active ? "#f8d98b88" : "#79f3e544";
    ctx.shadowBlur = active ? 24 : 10;
    ctx.fillStyle = fill;
    ctx.fillRect(COVER_LEFT, 66, COVER_RIGHT - COVER_LEFT, HEIGHT - 132);
    ctx.restore();
    ctx.strokeStyle = active ? "#f8d98b" : "#44758a";
    ctx.lineWidth = active ? 2 : 1;
    ctx.strokeRect(COVER_LEFT, 66, COVER_RIGHT - COVER_LEFT, HEIGHT - 132);
    for (let y = 83; y < HEIGHT - 73; y += 24) {
      line(COVER_LEFT + 9, y, COVER_RIGHT - 9, y, "#20435c", 1);
    }
    text("COVER", WIDTH / 2, 92, active ? "#f8d98b" : "#6d93a6", 12, "center");
    if (active) {
      const pulse = 0.5 + Math.sin(now * 0.035) * 0.2;
      ctx.fillStyle = `rgba(248,217,139,${pulse})`;
      ctx.fillRect(exitX > WIDTH / 2 ? COVER_RIGHT + 8 : COVER_LEFT - 11, 115, 3, HEIGHT - 230);
      text("FIRE NOW", WIDTH / 2, HEIGHT - 90, "#f8d98b", 16, "center");
    }
  }

  function drawWave(now) {
    const wave = state.wave;
    if (!wave || state.phase === "ready") return;
    const elapsed = Math.max(0, (now - wave.startedAt) / 1000);
    const approach = elapsed < wave.entryTime && !wave.resolvedAt;
    const hidden = elapsed >= wave.entryTime && elapsed < wave.exitTime && !wave.resolvedAt;
    const sector = SECTORS[wave.sectorIndex];
    const exitSide = wave.exitX > WIDTH / 2 ? "RIGHT EXIT" : "LEFT EXIT";
    const labelX = wave.exitX > WIDTH / 2 ? COVER_RIGHT + 30 : COVER_LEFT - 30;
    text(exitSide, labelX, 103, hidden ? "#f8d98b" : "#6d93a6", 11, wave.exitX > WIDTH / 2 ? "left" : "right");

    if (approach || hidden) {
      const x = wave.startX + wave.direction * wave.speed * elapsed;
      const y = wave.startY + wave.velocityY * elapsed;
      for (let step = 3; step >= 1; step--) {
        ring(x - wave.direction * step * 24, y - wave.velocityY * step * 24 / wave.speed, 3 + step, `rgba(121,243,229,${0.32 / step})`, 1);
      }
      if (sector.echo) ring(x - wave.direction * 52, y - wave.velocityY * 52 / wave.speed, 15, "#f8d98b88", 2);
      if (!sector.blink || state.upgrades.includes("truesight") || Math.floor(elapsed * 6) % 3 !== 0) drawTarget(x, y);
    }
    drawCover(hidden, wave.exitX, now);
    if (wave.wind) text(`WIND ${wave.wind < 0 ? "↑" : "↓"} ${Math.abs(Math.round(wave.wind))}`, WIDTH / 2, 134, "#f8d98b", 12, "center");
    if (sector.blink) text(state.upgrades.includes("truesight") ? "TRUE SIGHT" : "SIGNAL BLINK", WIDTH / 2, 155, "#9fd7d5", 10, "center");

    if (wave.resolvedAt) {
      const duration = Math.min(1, (now - wave.resolvedAt) / FEEDBACK_MS);
      ctx.save();
      ctx.globalAlpha = 1 - duration * 0.3;
      drawTarget(wave.exitX, wave.exitY, true);
      if (wave.shot) {
        line(wave.shot.x, wave.shot.y, wave.exitX, wave.exitY, wave.hit ? "#79f3e5" : "#ff788d", 2);
        ring(wave.shot.x, wave.shot.y, 13 + duration * 12, wave.hit ? "#79f3e5" : "#ff788d", 3);
      }
      text(wave.hit ? `+${wave.points} / ${wave.perfect ? "PERFECT" : "HIT"}` : "MISSED", WIDTH / 2, HEIGHT - 82, wave.hit ? "#79f3e5" : "#ff8295", 22, "center");
      ctx.restore();
    }
  }

  function drawCursor() {
    if (state.phase !== "playing") return;
    const { x, y } = state.pointer;
    ring(x, y, 14, "#e9f7fdcc", 1.5);
    line(x - 24, y, x - 17, y, "#e9f7fdcc", 1.5);
    line(x + 17, y, x + 24, y, "#e9f7fdcc", 1.5);
    line(x, y - 24, x, y - 17, "#e9f7fdcc", 1.5);
    line(x, y + 17, x, y + 24, "#e9f7fdcc", 1.5);
  }

  function draw(now) {
    drawBackground(now);
    ctx.save();
    ctx.translate(viewOffset, 0);
    drawWave(now);
    if (state.phase === "ready") drawCover(false, 0, now);
    drawCursor();
    ctx.restore();
  }

  function frame(now) {
    if (state.phase === "playing" && !document.hidden) {
      if (state.wave) {
        const wave = state.wave;
        if (!wave.resolvedAt && (now - wave.startedAt) / 1000 >= wave.exitTime) resolveWave(now, null);
        if (wave.resolvedAt && now - wave.resolvedAt >= FEEDBACK_MS) completeWave(now);
      }
    }
    draw(now);
    requestAnimationFrame(frame);
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(WIDTH, (event.clientX - rect.left) * viewWidth / rect.width - viewOffset)),
      y: Math.max(0, Math.min(HEIGHT, (event.clientY - rect.top) * HEIGHT / rect.height)),
    };
  }

  canvas.addEventListener("pointermove", (event) => { state.pointer = pointFromEvent(event); });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    state.pointer = pointFromEvent(event);
    fireAt(state.pointer.x, state.pointer.y);
  });
  byId("start-button").addEventListener("click", startRun);
  byId("hero-start").addEventListener("click", startRun);
  byId("replay-button").addEventListener("click", startRun);
  saveButton.addEventListener("click", saveScore);
  soundButton.addEventListener("click", () => {
    state.sound = !state.sound;
    soundButton.setAttribute("aria-pressed", String(state.sound));
    soundButton.textContent = state.sound ? "SOUND ON" : "SOUND OFF";
    if (state.sound) tone(640);
  });
  document.addEventListener("keydown", (event) => {
    if ((event.target !== document.body && event.target !== canvas) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code !== "Space" && event.code !== "Enter") return;
    if (state.phase === "ready" || state.phase === "result") {
      event.preventDefault();
      startRun();
    } else if (event.code === "Space") {
      event.preventDefault();
      fireAt(state.pointer.x, state.pointer.y);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (state.phase !== "playing") return;
    if (document.hidden) {
      state.pausedAt = performance.now();
    } else if (state.pausedAt) {
      const pause = performance.now() - state.pausedAt;
      state.wave.startedAt += pause;
      if (state.wave.resolvedAt) state.wave.resolvedAt += pause;
      state.pausedAt = 0;
      setStatus("RUN RESUMED / TRACK IT");
    }
  });
  window.addEventListener("resize", resizeCanvas);
  new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
  setInterval(renderBoard, 30_000);
  resizeCanvas();
  updateHud();
  updateSectorDisplay();
  requestAnimationFrame(frame);
})();
