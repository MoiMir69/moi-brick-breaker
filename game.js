
"use strict";

/* ==========================================
   MOI BRICK BREAKER EVOLUTION
   ========================================== */

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const $ = id => document.getElementById(id);

const menu = $("mainMenu");
const screen = $("gameScreen");
const overlay = $("gameOverlay");

const W = 900;
const H = 600;
const MAX_LEVEL = 20;

let state = "menu";
let level = 1;
let score = 0;
let lives = 3;
let best = Number(localStorage.getItem("moiBestScore")) || 0;
let unlocked = Number(localStorage.getItem("moiUnlockedLevel")) || 1;

let soundOn = true;
let musicOn = true;
let audio = null;
let musicNodes = [];

let lastTime = 0;
let animationId = 0;
let messageTimer = 0;

let bricks = [];
let balls = [];
let particles = [];
let drops = [];
let laserShots = [];

let boss = null;

const paddle = {
  x: 385,
  y: 555,
  width: 130,
  height: 15,
  target: 450,
  expanded: 0,
  laser: 0
};

const colors = [
  "#00e5ff",
  "#ff3cac",
  "#a855f7",
  "#facc15",
  "#22c55e",
  "#fb7185"
];

const random = (min, max) => Math.random() * (max - min) + min;

/* ==========================================
   AUDIO
   ========================================== */

function initAudio() {
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
  }

  if (audio.state === "suspended") audio.resume();
}

function tone(freq, duration = .12, type = "sine", volume = .07) {
  if (!soundOn || !audio) return;

  const osc = audio.createOscillator();
  const gain = audio.createGain();

  osc.type = type;
  osc.frequency.value = freq;

  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    .001,
    audio.currentTime + duration
  );

  osc.connect(gain);
  gain.connect(audio.destination);

  osc.start();
  osc.stop(audio.currentTime + duration);
}

function sound(name) {
  const sounds = {
    hit: [420, .08, "triangle"],
    break: [700, .13, "square"],
    bounce: [270, .07, "sine"],
    power: [850, .2, "sine"],
    lose: [130, .35, "sawtooth"],
    boss: [100, .25, "sawtooth"],
    victory: [900, .35, "triangle"]
  };

  if (sounds[name]) tone(...sounds[name]);
}

function startMusic() {
  if (!musicOn || !audio || musicNodes.length) return;

  [110, 164.81, 220].forEach(freq => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();

    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = .009;

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();

    musicNodes.push(osc);
  });
}

function stopMusic() {
  musicNodes.forEach(node => {
    try { node.stop(); } catch (_) {}
  });
  musicNodes = [];
}

$("soundButton").addEventListener("click", () => {
  soundOn = !soundOn;
  $("soundButton").textContent = soundOn ? "🔊 SOUND ON" : "🔇 SOUND OFF";
  if (soundOn) initAudio();
});

$("musicButton").addEventListener("click", () => {
  musicOn = !musicOn;
  $("musicButton").textContent = musicOn ? "♫ MUSIC ON" : "♫ MUSIC OFF";

  if (musicOn) {
    initAudio();
    startMusic();
  } else {
    stopMusic();
  }
});

/* ==========================================
   USER INTERFACE
   ========================================== */

function updateUI() {
  $("score").textContent = score;
  $("level").textContent = `${level}/${MAX_LEVEL}`;
  $("bestScore").textContent = best;
  $("lives").textContent = "♥ ".repeat(lives).trim() || "—";
}

function showOverlay(icon, title, description, buttonText, callback) {
  $("overlayIcon").textContent = icon;
  $("overlayTitle").textContent = title;
  $("overlayText").textContent = description;
  $("overlayButton").textContent = buttonText;

  overlay.hidden = false;
  state = "overlay";

  $("overlayButton").onclick = () => {
    overlay.hidden = true;
    callback();
  };
}

function hideOverlay() {
  overlay.hidden = true;
}

function showGame() {
  menu.hidden = true;
  screen.hidden = false;
}

function showMenu() {
  stopMusic();
  state = "menu";
  hideOverlay();
  screen.hidden = true;
  menu.hidden = false;
}

/* ==========================================
   LEVEL FORMATIONS
   ========================================== */

function formation(row, col, middle, type) {
  switch (type) {
    case 0:
      return true;

    case 1:
      return row === 0 || col === 0 || col === 9;

    case 2:
      return Math.abs(col - middle) <= row + 1;

    case 3:
      return (row + col) % 2 === 0;

    case 4:
      return Math.abs(col - middle) + Math.abs(row - 2) <= 4;

    case 5:
      return row === col || col === 9 - row;

    case 6:
      return row % 2 === 0 || col % 3 === 0;

    default:
      return true;
  }
}

function createLevel() {
  bricks = [];
  drops = [];
  boss = null;
  balls = [];

  const rows = Math.min(4 + Math.floor((level - 1) / 3), 7);
  const cols = 10;
  const type = (level - 1) % 7;

  const bw = 76;
  const bh = 23;
  const gap = 7;
  const startX = (W - cols * (bw + gap) + gap) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!formation(r, c, 4, type)) continue;

      const hp = level > 3 && (r + c) % 3 === 0 ? 2 : 1;

      bricks.push({
        x: startX + c * (bw + gap),
        y: 65 + r * (bh + gap),
        w: bw,
        h: bh,
        hp,
        maxHp: hp,
        color: colors[(r + c + level) % colors.length],
        alive: true
      });
    }
  }

  if (level % 5 === 0) {
    boss = {
      x: W / 2 - 110,
      y: 24,
      w: 220,
      h: 35,
      hp: 8 + level * 2,
      maxHp: 8 + level * 2,
      direction: 1,
      alive: true
    };
  }

  paddle.width = 130;
  paddle.x = W / 2 - paddle.width / 2;
  paddle.target = W / 2;
  paddle.expanded = 0;
  paddle.laser = 0;

  resetBall();
  updateUI();
  messageTimer = 100;
}

function resetBall() {
  balls = [{
    x: paddle.x + paddle.width / 2,
    y: paddle.y - 18,
    r: 9,
    vx: 3.5,
    vy: -5,
    speed: 6 + level * .12,
    stuck: true,
    alive: true
  }];
}

function startNewGame() {
  initAudio();
  stopMusic();

  score = 0;
  lives = 3;
  level = 1;

  particles = [];
  showGame();

  createLevel();

  state = "playing";
  updateUI();

  if (musicOn) startMusic();
}

/* ==========================================
   PARTICLES
   ========================================== */

function explode(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const angle = random(0, Math.PI * 2);
    const speed = random(1, 4);

    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1,
      color,
      size: random(2, 5)
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= .025 * dt;

    if (p.life <= 0) particles.splice(i, 1);
  }
}

/* ==========================================
   BRICK COLLISIONS
   ========================================== */

function hitBrick(brick) {
  if (!brick.alive) return;

  brick.hp--;

  if (brick.hp <= 0) {
    brick.alive = false;
    score += 10 * level;
    sound("break");

    explode(
      brick.x + brick.w / 2,
      brick.y + brick.h / 2,
      brick.color,
      15
    );

    if (Math.random() < .2) {
      createDrop(brick.x + brick.w / 2, brick.y);
    }
  } else {
    score += 3;
    sound("hit");
  }

  updateUI();
}

function collideBrick(ball) {
  for (const brick of bricks) {
    if (!brick.alive) continue;

    const hit =
      ball.x + ball.r > brick.x &&
      ball.x - ball.r < brick.x + brick.w &&
      ball.y + ball.r > brick.y &&
      ball.y - ball.r < brick.y + brick.h;

    if (!hit) continue;

    ball.vy *= -1;
    hitBrick(brick);
    break;
  }
}

function collideBoss(ball) {
  if (!boss || !boss.alive) return;

  const hit =
    ball.x + ball.r > boss.x &&
    ball.x - ball.r < boss.x + boss.w &&
    ball.y + ball.r > boss.y &&
    ball.y - ball.r < boss.y + boss.h;

  if (!hit) return;

  ball.vy = Math.abs(ball.vy);
  boss.hp--;

  sound("boss");
  explode(ball.x, ball.y, "#ff2255", 8);

  if (boss.hp <= 0) {
    boss.alive = false;
    score += 500;
    explode(boss.x + boss.w / 2, boss.y, "#ff2255", 40);
    updateUI();
  }
}

/* ==========================================
   POWER UPS
   ========================================== */

function createDrop(x, y) {
  const types = ["expand", "slow", "multi", "laser"];

  drops.push({
    x,
    y,
    type: types[Math.floor(Math.random() * types.length)],
    vy: 2.5
  });
}

function activatePower(type) {
  sound("power");

  if (type === "expand") {
    paddle.width = 190;
    paddle.expanded = 650;
  }

  if (type === "slow") {
    balls.forEach(b => {
      b.vx *= .75;
      b.vy *= .75;
    });
  }

  if (type === "multi") {
    const current = balls.filter(b => b.alive);

    current.forEach(b => {
      if (balls.length >= 5) return;

      balls.push({
        ...b,
        vx: -b.vx,
        alive: true,
        stuck: false
      });
    });
  }

  if (type === "laser") {
    paddle.laser = 650;
  }
}

function updateDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.y += d.vy * dt;

    if (
      d.y + 14 >= paddle.y &&
      d.y <= paddle.y + paddle.height &&
      d.x >= paddle.x &&
      d.x <= paddle.x + paddle.width
    ) {
      activatePower(d.type);
      drops.splice(i, 1);
      continue;
    }

    if (d.y > H) drops.splice(i, 1);
  }

  if (paddle.expanded > 0) {
    paddle.expanded -= dt;

    if (paddle.expanded <= 0) {
      paddle.width = 130;
    }
  }

  if (paddle.laser > 0) {
    paddle.laser -= dt;

    if (Math.random() < .035 * dt) {
      const target = bricks.find(b => b.alive);
      if (target) hitBrick(target);
    }
  }
}

/* ==========================================
   PADDLE AND BALL
   ========================================== */

function updatePaddle(dt) {
  paddle.target = Math.max(
    paddle.width / 2,
    Math.min(W - paddle.width / 2, paddle.target)
  );

  const destination = paddle.target - paddle.width / 2;

  paddle.x += (destination - paddle.x) * Math.min(1, .28 * dt);

  balls.forEach(b => {
    if (b.stuck) {
      b.x = paddle.x + paddle.width / 2;
      b.y = paddle.y - 18;
    }
  });
}

function moveBall(ball, dt) {
  if (ball.stuck || !ball.alive) return;

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  if (ball.x < ball.r) {
    ball.x = ball.r;
    ball.vx = Math.abs(ball.vx);
    sound("bounce");
  }

  if (ball.x > W - ball.r) {
    ball.x = W - ball.r;
    ball.vx = -Math.abs(ball.vx);
    sound("bounce");
  }

  if (ball.y < ball.r) {
    ball.y = ball.r;
    ball.vy = Math.abs(ball.vy);
    sound("bounce");
  }

  if (
    ball.vy > 0 &&
    ball.y + ball.r >= paddle.y &&
    ball.y < paddle.y + paddle.height &&
    ball.x >= paddle.x &&
    ball.x <= paddle.x + paddle.width
  ) {
    const position =
      (ball.x - (paddle.x + paddle.width / 2)) /
      (paddle.width / 2);

    ball.vx = position * ball.speed * .9;

    ball.vy = -Math.sqrt(
      Math.max(1, ball.speed ** 2 - ball.vx ** 2)
    );

    sound("bounce");
  }

  collideBrick(ball);
  collideBoss(ball);

  if (ball.y > H + 25) {
    ball.alive = false;
  }
}

function updateBalls(dt) {
  balls.forEach(b => moveBall(b, dt));

  balls = balls.filter(b => b.alive);

  if (balls.length === 0) {
    loseLife();
  }
}

function launchBall() {
  balls.forEach(b => {
    b.stuck = false;
  });
}

function loseLife() {
  lives--;
  sound("lose");
  updateUI();

  if (lives <= 0) {
    finishGame(false);
  } else {
    resetBall();
  }
}

/* ==========================================
   LASER AND LEVEL PROGRESSION
   ========================================== */

function updateLaser(dt) {
  laserShots = laserShots.filter(s => s.alive);

  laserShots.forEach(s => {
    s.y -= 10 * dt;

    if (s.y < 0) s.alive = false;

    for (const brick of bricks) {
      if (
        brick.alive &&
        s.x >= brick.x &&
        s.x <= brick.x + brick.w &&
        s.y >= brick.y &&
        s.y <= brick.y + brick.h
      ) {
        hitBrick(brick);
        s.alive = false;
        break;
      }
    }
  });

  if (paddle.laser > 0 && Math.random() < .025 * dt) {
    laserShots.push({
      x: paddle.x + paddle.width / 2,
      y: paddle.y,
      alive: true
    });
  }
}

function nextLevel() {
  if (level >= MAX_LEVEL) {
    finishGame(true);
    return;
  }

  level++;
  unlocked = Math.max(unlocked, level);

  localStorage.setItem("moiUnlockedLevel", unlocked);

  sound("victory");
  createLevel();
  state = "playing";
}

function checkComplete() {
  const bricksLeft = bricks.some(b => b.alive);
  const bossLeft = boss && boss.alive;

  if (!bricksLeft && !bossLeft) {
    nextLevel();
  }
}

function finishGame(won) {
  state = "over";
  stopMusic();

  if (score > best) {
    best = score;
    localStorage.setItem("moiBestScore", best);
  }

  updateUI();

  showOverlay(
    won ? "🏆" : "✦",
    won ? "CHAMPION!" : "GAME OVER",
    `Score: ${score} · Best: ${best} · Level: ${level}`,
    "PLAY AGAIN",
    startNewGame
  );
}

/* ==========================================
   DRAWING
   ========================================== */

function rounded(x, y, w, h, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, W, H);

  gradient.addColorStop(0, "#070b20");
  gradient.addColorStop(1, "#17102c");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 55; i++) {
    const x = (i * 137) % W;
    const y = (i * 79) % H;

    ctx.fillStyle = "rgba(255,255,255,.25)";
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = "rgba(0,229,255,.09)";

  for (let y = 20; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
}

function drawBricks() {
  bricks.forEach(b => {
    if (!b.alive) return;

    ctx.shadowBlur = 16;
    ctx.shadowColor = b.color;

    rounded(b.x, b.y, b.w, b.h, 6, b.color);

    ctx.shadowBlur = 0;

    if (b.hp > 1) {
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px Arial";
      ctx.textAlign = "center";
      ctx.fillText(b.hp, b.x + b.w / 2, b.y + 16);
    }
  });
}

function drawBoss() {
  if (!boss || !boss.alive) return;

  ctx.shadowBlur = 25;
  ctx.shadowColor = "#ff2255";

  rounded(boss.x, boss.y, boss.w, boss.h, 10, "#ff2255");

  ctx.shadowBlur = 0;
  ctx.fillStyle = "white";
  ctx.font = "bold 16px Arial";
  ctx.textAlign = "center";
  ctx.fillText("BOSS", boss.x + boss.w / 2, boss.y + 24);

  ctx.fillStyle = "#333";
  ctx.fillRect(W / 2 - 100, boss.y + 42, 200, 8);

  ctx.fillStyle = "#ff2255";
  ctx.fillRect(
    W / 2 - 100,
    boss.y + 42,
    200 * Math.max(0, boss.hp / boss.maxHp),
    8
  );
}

function drawPaddle() {
  const gradient = ctx.createLinearGradient(
    paddle.x,
    paddle.y,
    paddle.x + paddle.width,
    paddle.y
  );

  gradient.addColorStop(0, "#00e5ff");
  gradient.addColorStop(.5, "#fff");
  gradient.addColorStop(1, "#a855f7");

  ctx.shadowBlur = 22;
  ctx.shadowColor = "#00e5ff";

  rounded(
    paddle.x,
    paddle.y,
    paddle.width,
    paddle.height,
    10,
    gradient
  );

  ctx.shadowBlur = 0;
}

function drawBalls() {
  balls.forEach(b => {
    ctx.shadowBlur = 20;
    ctx.shadowColor = "#00e5ff";

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
  });
}

function drawDrops() {
  const symbols = {
    expand: "E",
    slow: "S",
    multi: "M",
    laser: "L"
  };

  drops.forEach(d => {
    ctx.shadowBlur = 15;
    ctx.shadowColor = "#facc15";

    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(d.x, d.y, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#111";
    ctx.font = "bold 15px Arial";
    ctx.textAlign = "center";
    ctx.fillText(symbols[d.type], d.x, d.y + 5);
  });
}

function drawParticles() {
  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.globalAlpha = 1;
}

function drawLaser() {
  ctx.fillStyle = "#ff2255";

  laserShots.forEach(s => {
    ctx.fillRect(s.x - 3, s.y, 6, 18);
  });
}

function drawLevelTitle() {
  if (messageTimer <= 0) return;

  ctx.fillStyle = "rgba(0,0,0,.55)";
  ctx.fillRect(0, H / 2 - 45, W, 90);

  ctx.fillStyle = "#00e5ff";
  ctx.font = "bold 38px Arial";
  ctx.textAlign = "center";
  ctx.fillText(`LEVEL ${level}`, W / 2, H / 2 + 12);

  messageTimer--;
}

function draw() {
  drawBackground();
  drawBricks();
  drawBoss();
  drawPaddle();
  drawBalls();
  drawDrops();
  drawParticles();
  drawLaser();
  drawLevelTitle();
}

/* ==========================================
   INPUT
   ========================================== */

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * W / rect.width;

  paddle.target = Math.max(
    paddle.width / 2,
    Math.min(W - paddle.width / 2, x)
  );
}

canvas.addEventListener("pointermove", pointerPosition);

canvas.addEventListener("pointerdown", event => {
  event.preventDefault();
  initAudio();
  pointerPosition(event);
  launchBall();
});

canvas.addEventListener("contextmenu", event => event.preventDefault());

document.addEventListener("keydown", event => {
  if (["ArrowLeft", "ArrowRight", " "].includes(event.key)) {
    event.preventDefault();
  }

  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
    paddle.target -= 45;
  }

  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
    paddle.target += 45;
  }

  if (event.code === "Space" && state === "playing") {
    initAudio();
    launchBall();
  }

  if (event.key.toLowerCase() === "p") {
    togglePause();
  }
});

/* ==========================================
   PAUSE
   ========================================== */

function togglePause() {
  if (state === "playing") {
    stopMusic();

    showOverlay(
      "Ⅱ",
      "GAME PAUSED",
      "Your game is waiting for you.",
      "RESUME",
      () => {
        state = "playing";
        if (musicOn) startMusic();
      }
    );
  } else if (state === "overlay" && $("overlayTitle").textContent === "GAME PAUSED") {
    hideOverlay();
    state = "playing";
    if (musicOn) startMusic();
  }
}

$("pauseButton").addEventListener("click", togglePause);

/* ==========================================
   MAIN GAME LOOP
   ========================================== */

function loop(timestamp) {
  const dt = Math.min(
    2,
    lastTime ? (timestamp - lastTime) / 16.67 : 1
  );

  lastTime = timestamp;

  if (state === "playing") {
    updatePaddle(dt);
    updateBalls(dt);
    updateDrops(dt);
    updateLaser(dt);
    updateParticles(dt);

    if (boss && boss.alive) {
      boss.x += boss.direction * 1.2 * dt;

      if (boss.x < 15 || boss.x + boss.w > W - 15) {
        boss.direction *= -1;
      }
    }

    checkComplete();
  }

  draw();
  animationId = requestAnimationFrame(loop);
}

/* ==========================================
   BUTTONS AND STARTUP
   ========================================== */

$("playButton").addEventListener("click", startNewGame);

$("menuButton").addEventListener("click", () => {
  showMenu();
});

updateUI();
draw();

animationId = requestAnimationFrame(loop);
