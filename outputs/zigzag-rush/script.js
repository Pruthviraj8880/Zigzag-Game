"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d", { alpha: false });

const ui = {
  shell: document.querySelector(".game-shell"),
  scoreText: document.getElementById("scoreText"),
  pauseButton: document.getElementById("pauseButton"),
  menu: document.getElementById("menuScreen"),
  pause: document.getElementById("pauseScreen"),
  gameOver: document.getElementById("gameOverScreen"),
  playButton: document.getElementById("playButton"),
  resumeButton: document.getElementById("resumeButton"),
  restartButton: document.getElementById("restartButton"),
  restartFromPauseButton: document.getElementById("restartFromPauseButton"),
  menuButton: document.getElementById("menuButton"),
  menuFromPauseButton: document.getElementById("menuFromPauseButton"),
  reviveButton: document.getElementById("reviveButton"),
  dailyButton: document.getElementById("dailyButton"),
  challengeButton: document.getElementById("challengeButton"),
  missionsButton: document.getElementById("missionsButton"),
  menuBestScore: document.getElementById("menuBestScore"),
  finalScore: document.getElementById("finalScore"),
  gameOverBest: document.getElementById("gameOverBest"),
  gameOverCombo: document.getElementById("gameOverCombo"),
  toast: document.getElementById("toast"),
  comboPop: document.getElementById("comboPop"),
  rewardPopup: document.getElementById("rewardPopup"),
  rewardTitle: document.getElementById("rewardTitle"),
  rewardText: document.getElementById("rewardText"),
  skinStrip: document.getElementById("skinStrip")
};

const STORAGE_KEY = "zigzagRushSaveV1";
const TWO_PI = Math.PI * 2;

const skins = [
  { id: "solar", name: "Solar", colors: ["#ffd15c", "#ff7a29"], unlockScore: 0 },
  { id: "plasma", name: "Plasma", colors: ["#29f3ff", "#4b7cff"], unlockScore: 120 },
  { id: "nova", name: "Nova", colors: ["#ff5cf4", "#9b5cff"], unlockScore: 260 },
  { id: "toxic", name: "Toxic", colors: ["#c5ff3d", "#38ff9c"], unlockScore: 480 },
  { id: "ruby", name: "Ruby", colors: ["#ff416c", "#ff9d43"], unlockScore: 760 }
];

const save = loadSave();
let dpr = 1;
let width = 0;
let height = 0;
let centerX = 0;
let centerY = 0;
let cameraX = 0;
let cameraY = 0;
let state = "menu";
let lastTime = 0;
let score = 0;
let displayedScore = 0;
let bestScore = save.bestScore || 0;
let combo = 0;
let maxCombo = 0;
let reviveUsed = false;
let scoreTick = 0;
let turnTick = 0;
let shakePower = 0;
let menuPulse = 0;
let path = [];
let particles = [];
let bgParticles = [];
let bursts = [];

const player = {
  x: 0,
  y: 0,
  dir: 1,
  radius: 12,
  speed: 220,
  alive: true,
  glow: 0
};

const config = {
  tileLength: 78,
  tileHalfWidth: 32,
  visibleAhead: 64,
  visibleBehind: 14,
  startSpeed: 220,
  maxSpeed: 505,
  speedGain: 5.8,
  scoreRate: 12,
  turnComboWindow: 1.05
};

const audio = {
  ctx: null,
  muted: false,
  musicNode: null,
  ensure() {
    if (this.ctx || this.muted) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.ctx = new AudioContext();
  },
  beep(type) {
    this.ensure();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const presets = {
      tap: [680, 0.035, 0.045, "triangle"],
      score: [930, 0.025, 0.032, "sine"],
      fail: [120, 0.17, 0.12, "sawtooth"],
      reward: [540, 0.12, 0.085, "triangle"]
    };
    const [freq, volume, duration, wave] = presets[type] || presets.tap;
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), now + duration);
    filter.type = "lowpass";
    filter.frequency.value = type === "fail" ? 620 : 2200;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  },
  startMusicPlaceholder() {
    this.ensure();
    if (!this.ctx || this.musicNode) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.012;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 72;
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    this.musicNode = { osc, gain };
  }
};

const Ads = {
  async showRewarded(reason) {
    console.info(`[Ad placeholder] Rewarded ad requested: ${reason}`);
    await wait(550);
    return true;
  },
  async showInterstitial(reason) {
    console.info(`[Ad placeholder] Interstitial ad requested: ${reason}`);
    await wait(220);
    return true;
  }
};

function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { bestScore: 0, selectedSkin: "solar", unlocked: ["solar"] };
  } catch {
    return { bestScore: 0, selectedSkin: "solar", unlocked: ["solar"] };
  }
}

function writeSave() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = Math.floor(window.innerWidth);
  height = Math.floor(window.innerHeight);
  centerX = width * 0.5;
  centerY = height * 0.47;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  player.radius = clamp(Math.min(width, height) * 0.026, 9, 15);
  config.tileHalfWidth = clamp(width * 0.074, 26, 42);
  config.tileLength = clamp(width * 0.18, 66, 90);
  seedBackgroundParticles();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function seedBackgroundParticles() {
  const count = clamp(Math.floor((width * height) / 17000), 28, 90);
  bgParticles = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() * 1.8 + 0.5,
    speed: Math.random() * 16 + 5,
    alpha: Math.random() * 0.35 + 0.08,
    hue: Math.random() > 0.5 ? 190 : 280
  }));
}

function createPath() {
  path = [];
  const first = { x: 0, y: 0, dir: 1, length: config.tileLength };
  path.push(first);
  let current = first;
  for (let i = 0; i < config.visibleAhead; i += 1) {
    current = addTile(current);
  }
}

function addTile(prev) {
  const dir = Math.random() < turnChance() ? -prev.dir : prev.dir;
  const length = config.tileLength * (0.9 + Math.random() * 0.25);
  const tile = {
    x: prev.x + prev.dir * prev.length,
    y: prev.y + prev.length,
    dir,
    length,
    pulse: Math.random() * TWO_PI
  };
  path.push(tile);
  return tile;
}

function turnChance() {
  const difficulty = clamp(score / 900, 0, 1);
  return 0.36 + difficulty * 0.18;
}

function resetGame(fromRevive = false) {
  score = fromRevive ? Math.max(0, score - 8) : 0;
  displayedScore = score;
  combo = fromRevive ? Math.max(0, combo - 2) : 0;
  maxCombo = fromRevive ? maxCombo : 0;
  scoreTick = 0;
  turnTick = 0;
  player.x = 0;
  player.y = 8;
  player.dir = 1;
  player.speed = config.startSpeed + (fromRevive ? 35 : 0);
  player.alive = true;
  player.glow = 0;
  cameraX = player.x;
  cameraY = player.y;
  particles = [];
  bursts = [];
  createPath();
  reviveUsed = fromRevive ? true : false;
  setState("playing");
  updateScoreUi(true);
}

function setState(next) {
  state = next;
  ui.menu.classList.toggle("active", next === "menu");
  ui.pause.classList.toggle("active", next === "paused");
  ui.gameOver.classList.toggle("active", next === "gameover");
  ui.pauseButton.style.display = next === "playing" ? "grid" : "none";
}

function startGame() {
  audio.startMusicPlaceholder();
  resetGame(false);
}

function pauseGame() {
  if (state !== "playing") return;
  setState("paused");
}

function resumeGame() {
  if (state !== "paused") return;
  lastTime = performance.now();
  setState("playing");
}

function returnToMenu() {
  setState("menu");
  updateMenu();
}

function turn() {
  if (state === "menu") {
    startGame();
    return;
  }
  if (state !== "playing") return;
  player.dir *= -1;
  player.glow = 1;
  combo = turnTick < config.turnComboWindow ? combo + 1 : 1;
  maxCombo = Math.max(maxCombo, combo);
  turnTick = 0;
  score += Math.min(6, Math.floor(combo / 4));
  spawnTrailBurst(16, "#ffd15c");
  showCombo();
  audio.beep("tap");
}

function showCombo() {
  if (combo < 4) return;
  ui.comboPop.textContent = `${combo}x`;
  ui.comboPop.classList.add("show");
  clearTimeout(showCombo.timer);
  showCombo.timer = setTimeout(() => ui.comboPop.classList.remove("show"), 420);
}

function update(dt) {
  menuPulse += dt;
  updateBackground(dt);
  if (state !== "playing") {
    updateParticles(dt);
    return;
  }

  player.speed = clamp(player.speed + config.speedGain * dt, config.startSpeed, config.maxSpeed);
  const move = player.speed * dt;
  player.x += player.dir * move;
  player.y += move;
  player.glow = Math.max(0, player.glow - dt * 3.4);
  turnTick += dt;
  scoreTick += dt;
  if (scoreTick > 0.075) {
    const gained = Math.floor(scoreTick * config.scoreRate * (1 + clamp((player.speed - config.startSpeed) / 390, 0, 0.55)));
    score += Math.max(1, gained);
    scoreTick = 0;
    if (score % 50 < 3) audio.beep("score");
  }

  cameraX += (player.x - cameraX) * (1 - Math.pow(0.0008, dt));
  cameraY += (player.y - cameraY) * (1 - Math.pow(0.0008, dt));

  while (path.length && path[0].y + path[0].length < player.y - config.tileLength * config.visibleBehind) {
    path.shift();
  }
  while (path.length < config.visibleAhead) {
    addTile(path[path.length - 1]);
  }

  emitTrail(dt);
  updateParticles(dt);
  updateScoreUi();

  if (!isPlayerOnPath()) {
    failGame();
  }
}

function updateBackground(dt) {
  for (const p of bgParticles) {
    p.y -= p.speed * dt;
    p.x += Math.sin(menuPulse * 0.6 + p.y * 0.01) * dt * 7;
    if (p.y < -10) {
      p.y = height + 10;
      p.x = Math.random() * width;
    }
  }
  shakePower = Math.max(0, shakePower - dt * 12);
}

function emitTrail(dt) {
  const amount = Math.min(5, Math.ceil(dt * 95));
  const skin = getSkin();
  for (let i = 0; i < amount; i += 1) {
    particles.push({
      x: player.x - player.dir * player.radius * (0.45 + Math.random() * 0.6),
      y: player.y - player.radius * (0.45 + Math.random() * 0.6),
      vx: -player.dir * (35 + Math.random() * 55),
      vy: -55 - Math.random() * 55,
      r: Math.random() * 4 + 2,
      life: 0.44 + Math.random() * 0.22,
      maxLife: 0.66,
      color: Math.random() > 0.45 ? skin.colors[0] : skin.colors[1],
      type: "trail"
    });
  }
}

function spawnTrailBurst(count, color) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * TWO_PI;
    const s = 55 + Math.random() * 180;
    particles.push({
      x: player.x,
      y: player.y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      r: Math.random() * 4.5 + 2,
      life: 0.36 + Math.random() * 0.32,
      maxLife: 0.68,
      color,
      type: "burst"
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.985;
    p.vy *= 0.985;
    if (p.life <= 0) particles.splice(i, 1);
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420);
}

function isPlayerOnPath() {
  const margin = player.radius * 0.48;
  for (const tile of path) {
    const progress = (player.y - tile.y) / tile.length;
    if (progress < -0.06 || progress > 1.06) continue;
    const expectedX = tile.x + tile.dir * (player.y - tile.y);
    const distance = Math.abs(player.x - expectedX);
    if (distance <= config.tileHalfWidth - margin) return true;
  }
  return false;
}

function failGame() {
  if (state !== "playing") return;
  state = "dying";
  player.alive = false;
  shakePower = 1;
  ui.shell.classList.remove("shake");
  void ui.shell.offsetWidth;
  ui.shell.classList.add("shake");
  spawnTrailBurst(52, "#ff4f7d");
  audio.beep("fail");
  saveProgress();
  setTimeout(() => {
    ui.finalScore.textContent = Math.floor(score).toString();
    ui.gameOverBest.textContent = bestScore.toString();
    ui.gameOverCombo.textContent = `${maxCombo}x`;
    ui.reviveButton.style.display = reviveUsed ? "none" : "block";
    setState("gameover");
    maybeInterstitial();
  }, 520);
}

async function maybeInterstitial() {
  if (score >= 90 && Math.random() < 0.35) {
    await Ads.showInterstitial("game_over");
  }
}

function saveProgress() {
  const rounded = Math.floor(score);
  if (rounded > bestScore) {
    bestScore = rounded;
    save.bestScore = bestScore;
    unlockSkins();
    writeSave();
  }
  updateMenu();
}

function unlockSkins() {
  save.unlocked ||= ["solar"];
  for (const skin of skins) {
    if (bestScore >= skin.unlockScore && !save.unlocked.includes(skin.id)) {
      save.unlocked.push(skin.id);
      showReward("Skin Unlocked", skin.name);
      audio.beep("reward");
    }
  }
}

async function revive() {
  if (reviveUsed || state !== "gameover") return;
  ui.reviveButton.disabled = true;
  ui.reviveButton.textContent = "Loading Ad...";
  const ok = await Ads.showRewarded("revive");
  ui.reviveButton.disabled = false;
  ui.reviveButton.textContent = "Watch Ad to Continue";
  if (ok) resetGame(true);
  else showToast("Ad unavailable. Try again.");
}

function updateScoreUi(force = false) {
  displayedScore += (score - displayedScore) * 0.22;
  const rounded = Math.floor(force ? score : displayedScore);
  if (ui.scoreText.textContent !== String(rounded)) {
    ui.scoreText.textContent = rounded.toString();
    ui.scoreText.classList.add("bump");
    clearTimeout(updateScoreUi.timer);
    updateScoreUi.timer = setTimeout(() => ui.scoreText.classList.remove("bump"), 120);
  }
}

function render() {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  drawBackground();
  const shakeX = (Math.random() - 0.5) * shakePower * 10;
  const shakeY = (Math.random() - 0.5) * shakePower * 10;
  ctx.translate(shakeX, shakeY);
  drawGrid();
  drawPath();
  drawParticles();
  drawPlayer();
  ctx.restore();
}

function worldToScreen(x, y) {
  return {
    x: centerX + (x - cameraX),
    y: centerY + (y - cameraY)
  };
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#08091b");
  gradient.addColorStop(0.55, "#060714");
  gradient.addColorStop(1, "#03040d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const p of bgParticles) {
    ctx.globalAlpha = p.alpha * (0.75 + Math.sin(menuPulse * 1.6 + p.x) * 0.25);
    ctx.fillStyle = `hsl(${p.hue}, 100%, 66%)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();

  const glow = ctx.createRadialGradient(centerX, height * 0.3, 20, centerX, height * 0.3, Math.max(width, height) * 0.7);
  glow.addColorStop(0, "rgba(63, 124, 255, 0.16)");
  glow.addColorStop(0.45, "rgba(155, 92, 255, 0.06)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
}

function drawGrid() {
  const spacing = 46;
  const offsetY = ((cameraY * 0.18) % spacing + spacing) % spacing;
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = "rgba(32, 231, 255, 0.18)";
  ctx.lineWidth = 1;
  for (let y = -spacing; y < height + spacing; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, y + offsetY);
    ctx.lineTo(width, y + offsetY);
    ctx.stroke();
  }
  for (let x = -spacing; x < width + spacing; x += spacing) {
    const skew = Math.sin((menuPulse + x) * 0.001) * 8;
    ctx.beginPath();
    ctx.moveTo(x + skew, 0);
    ctx.lineTo(x - skew, height);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPath() {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < path.length; i += 1) {
    const tile = path[i];
    const a = worldToScreen(tile.x, tile.y);
    const b = worldToScreen(tile.x + tile.dir * tile.length, tile.y + tile.length);
    if (b.y < -120 || a.y > height + 160) continue;
    const pulse = 0.65 + Math.sin(menuPulse * 3 + tile.pulse) * 0.15;

    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(155, 92, 255, ${0.24 * pulse})`;
    ctx.lineWidth = config.tileHalfWidth * 2.8;
    ctx.shadowColor = "#9b5cff";
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = "rgba(32, 231, 255, 0.88)";
    ctx.lineWidth = config.tileHalfWidth * 1.96;
    ctx.shadowColor = "#20e7ff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.globalCompositeOperation = "source-over";
    const roadGradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    roadGradient.addColorStop(0, "#19206a");
    roadGradient.addColorStop(0.5, "#34238f");
    roadGradient.addColorStop(1, "#10194d");
    ctx.strokeStyle = roadGradient;
    ctx.lineWidth = config.tileHalfWidth * 1.52;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const p of particles) {
    const s = worldToScreen(p.x, p.y);
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.r * alpha, 0, TWO_PI);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer() {
  if (!player.alive && state !== "dying") return;
  const s = worldToScreen(player.x, player.y);
  const skin = getSkin();
  const radius = player.radius * (1 + player.glow * 0.16);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const aura = ctx.createRadialGradient(s.x, s.y, radius * 0.2, s.x, s.y, radius * 4.4);
  aura.addColorStop(0, `${skin.colors[0]}dd`);
  aura.addColorStop(0.34, `${skin.colors[1]}55`);
  aura.addColorStop(1, "rgba(255, 122, 41, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(s.x, s.y, radius * 4.4, 0, TWO_PI);
  ctx.fill();

  const ball = ctx.createRadialGradient(s.x - radius * 0.35, s.y - radius * 0.42, 1, s.x, s.y, radius);
  ball.addColorStop(0, "#fff8c9");
  ball.addColorStop(0.38, skin.colors[0]);
  ball.addColorStop(1, skin.colors[1]);
  ctx.shadowColor = skin.colors[0];
  ctx.shadowBlur = 22;
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(s.x, s.y, radius, 0, TWO_PI);
  ctx.fill();

  ctx.globalAlpha = 0.72;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(s.x - radius * 0.35, s.y - radius * 0.38, radius * 0.27, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

function getSkin() {
  return skins.find(skin => skin.id === save.selectedSkin) || skins[0];
}

function renderSkins() {
  ui.skinStrip.innerHTML = "";
  save.unlocked ||= ["solar"];
  for (const skin of skins) {
    const button = document.createElement("button");
    button.className = "skin-button";
    button.type = "button";
    button.title = save.unlocked.includes(skin.id) ? skin.name : `${skin.name} unlocks at ${skin.unlockScore}`;
    button.style.setProperty("--skin", skin.colors[0]);
    button.classList.toggle("locked", !save.unlocked.includes(skin.id));
    button.classList.toggle("selected", save.selectedSkin === skin.id);
    button.addEventListener("click", () => {
      if (!save.unlocked.includes(skin.id)) {
        showToast(`Unlocks at ${skin.unlockScore} best score`);
        return;
      }
      save.selectedSkin = skin.id;
      writeSave();
      renderSkins();
      showToast(`${skin.name} equipped`);
    });
    ui.skinStrip.appendChild(button);
  }
}

function updateMenu() {
  ui.menuBestScore.textContent = bestScore.toString();
  renderSkins();
}

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => ui.toast.classList.remove("show"), 1900);
}

function showReward(title, text) {
  ui.rewardTitle.textContent = title;
  ui.rewardText.textContent = text;
  ui.rewardPopup.classList.add("show");
  clearTimeout(showReward.timer);
  showReward.timer = setTimeout(() => ui.rewardPopup.classList.remove("show"), 2300);
}

function dailyReward() {
  const today = new Date().toISOString().slice(0, 10);
  if (save.lastDaily === today) {
    showToast("Daily reward already claimed");
    return;
  }
  save.lastDaily = today;
  save.bestScore = Math.max(save.bestScore || 0, bestScore + 25);
  bestScore = save.bestScore;
  unlockSkins();
  writeSave();
  updateMenu();
  showReward("Daily Reward", "+25 unlock progress");
  audio.beep("reward");
}

function showPlaceholder(name) {
  showReward(name, "Coming in a future update");
}

function loop(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000 || 0);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

function bindEvents() {
  window.addEventListener("resize", resize, { passive: true });
  window.addEventListener("keydown", event => {
    if (event.code === "Space" || event.code === "ArrowLeft" || event.code === "ArrowRight") {
      event.preventDefault();
      turn();
    }
    if (event.code === "Escape") {
      if (state === "playing") pauseGame();
      else if (state === "paused") resumeGame();
    }
  });

  canvas.addEventListener("pointerdown", event => {
    event.preventDefault();
    turn();
  }, { passive: false });

  ui.playButton.addEventListener("click", startGame);
  ui.pauseButton.addEventListener("click", pauseGame);
  ui.resumeButton.addEventListener("click", resumeGame);
  ui.restartButton.addEventListener("click", () => resetGame(false));
  ui.restartFromPauseButton.addEventListener("click", () => resetGame(false));
  ui.menuButton.addEventListener("click", returnToMenu);
  ui.menuFromPauseButton.addEventListener("click", returnToMenu);
  ui.reviveButton.addEventListener("click", revive);
  ui.dailyButton.addEventListener("click", dailyReward);
  ui.challengeButton.addEventListener("click", () => showPlaceholder("Challenge Mode"));
  ui.missionsButton.addEventListener("click", () => showPlaceholder("Missions"));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") pauseGame();
  });
}

function init() {
  save.unlocked ||= ["solar"];
  save.selectedSkin ||= "solar";
  resize();
  createPath();
  updateMenu();
  setState("menu");
  bindEvents();
  requestAnimationFrame(time => {
    lastTime = time;
    loop(time);
  });
}

init();
