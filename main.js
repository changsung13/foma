const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// UI Elements
const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const scoreDisplay = document.getElementById('score-display');
const finalScore = document.getElementById('final-score');
const themeToggle = document.getElementById('theme-toggle');

// Theme Logic
let currentTheme = localStorage.getItem('theme') || 'dark';
document.documentElement.setAttribute('data-theme', currentTheme);
updateThemeButton();

themeToggle.addEventListener('click', () => {
    currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', currentTheme);
    localStorage.setItem('theme', currentTheme);
    updateThemeButton();
});

function updateThemeButton() {
    themeToggle.innerText = currentTheme === 'dark' ? 'WHITE' : 'DARK';
}

function getColor(varName) {
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}

// Canvas Size
function resize() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
}
window.addEventListener('resize', resize);
resize();

// --- 8비트 사운드 엔진 (Web Audio API) ---
let audioCtx;
function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSound(type) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    if (type === 'shoot') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(100, audioCtx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
        osc.start(); osc.stop(audioCtx.currentTime + 0.1);
    } else if (type === 'boom') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(100, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.2);
        gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        osc.start(); osc.stop(audioCtx.currentTime + 0.2);
    }
}

// 8비트 BGM 루프
let bgmInterval;
const notes = [261.63, 329.63, 392.00, 523.25]; // C, E, G, C (아르페지오)
let noteIndex = 0;

function startBGM() {
    if(bgmInterval) clearInterval(bgmInterval);
    bgmInterval = setInterval(() => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.value = notes[noteIndex];
        noteIndex = (noteIndex + 1) % notes.length;
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime); // 볼륨 작게
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
        
        osc.start(); osc.stop(audioCtx.currentTime + 0.15);
    }, 200); // 템포
}

function stopBGM() {
    if(bgmInterval) clearInterval(bgmInterval);
}

// --- 게임 로직 ---
let state = 'INIT'; // INIT, PLAY, OVER
let animId;
let score = 0;
let frame = 0;

const keys = { left: false, right: false, fire: false };

const player = { x: 0, y: 0, w: 30, h: 30, speed: 6 };
let bullets = [];
let enemies = [];
let particles = [];
let stars = Array.from({length: 50}, () => ({
    x: Math.random() * 500, y: Math.random() * 800, s: Math.random() * 2, v: Math.random() * 3 + 1
}));

function initGame() {
    player.x = canvas.width / 2 - player.w / 2;
    player.y = canvas.height - 100;
    score = 0;
    frame = 0;
    bullets = [];
    enemies = [];
    particles = [];
    scoreDisplay.innerText = `SCORE: 0`;
    state = 'PLAY';
    
    // 갤러그식 적 편대 초기 생성
    spawnEnemyWave();
}

function spawnEnemyWave() {
    const rows = 3; const cols = 6;
    const padding = 40; const startX = (canvas.width - (cols * padding)) / 2;
    for(let r = 0; r < rows; r++) {
        for(let c = 0; c < cols; c++) {
            enemies.push({
                x: startX + c * padding,
                y: -100 + r * padding,
                w: 24, h: 24,
                baseX: startX + c * padding,
                angle: 0
            });
        }
    }
}

// --- 그리기 함수 ---
function draw() {
    ctx.fillStyle = getColor('--container-bg');
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 별 배경 (패럴랙스)
    ctx.fillStyle = getColor('--star-color');
    stars.forEach(s => {
        ctx.fillRect(s.x, s.y, s.s, s.s);
        s.y += s.v;
        if(s.y > canvas.height) { s.y = 0; s.x = Math.random() * canvas.width; }
    });

    if (state !== 'PLAY') return;

    // 플레이어 (레트로 스타일 폴리곤)
    ctx.fillStyle = getColor('--accent-color');
    ctx.beginPath();
    ctx.moveTo(player.x + player.w/2, player.y);
    ctx.lineTo(player.x + player.w, player.y + player.h);
    ctx.lineTo(player.x + player.w/2, player.y + player.h - 10);
    ctx.lineTo(player.x, player.y + player.h);
    ctx.fill();

    // 총알
    ctx.fillStyle = getColor('--highlight-color');
    bullets.forEach(b => ctx.fillRect(b.x, b.y, b.w, b.h));

    // 적 (갤러그 벌레 모양)
    ctx.fillStyle = getColor('--secondary-color');
    enemies.forEach(e => {
        ctx.fillRect(e.x, e.y, e.w, e.h);
        // 외계인 눈
        ctx.fillStyle = getColor('--star-color');
        ctx.fillRect(e.x + 4, e.y + 4, 4, 4);
        ctx.fillRect(e.x + 16, e.y + 4, 4, 4);
        ctx.fillStyle = getColor('--secondary-color');
    });

    // 폭발 파티클
    particles.forEach((p, i) => {
        ctx.fillStyle = p.c;
        ctx.fillRect(p.x, p.y, p.size, p.size);
        p.x += p.vx; p.y += p.vy; p.life--;
        if (p.life <= 0) particles.splice(i, 1);
    });
}

// --- 업데이트 로직 ---
function update() {
    if (state !== 'PLAY') return;
    frame++;

    // 이동
    if (keys.left && player.x > 0) player.x -= player.speed;
    if (keys.right && player.x + player.w < canvas.width) player.x += player.speed;

    // 발사 제한 (10프레임 당 1발)
    if (keys.fire && frame % 10 === 0) {
        bullets.push({ x: player.x + player.w/2 - 2, y: player.y, w: 4, h: 12, v: 10 });
        playSound('shoot');
    }

    // 총알 이동
    for (let i = bullets.length - 1; i >= 0; i--) {
        bullets[i].y -= bullets[i].v;
        if (bullets[i].y < 0) bullets.splice(i, 1);
    }

    // 적 이동 및 편대 재생성
    let lowestY = 0;
    for (let i = enemies.length - 1; i >= 0; i--) {
        let e = enemies[i];
        e.angle += 0.05;
        e.x = e.baseX + Math.sin(e.angle) * 30; // 좌우 흔들림
        e.y += 1; // 서서히 하강
        if (e.y > lowestY) lowestY = e.y;

        // 플레이어와 충돌 (게임오버)
        if (player.x < e.x + e.w && player.x + player.w > e.x &&
            player.y < e.y + e.h && player.y + player.h > e.y) {
            gameOver();
        }

        // 적이 화면 끝까지 내려오면 게임오버
        if (e.y > canvas.height) gameOver();
    }

    if (enemies.length === 0) spawnEnemyWave(); // 다 잡으면 다음 웨이브

    // 총알 충돌 검사
    for (let i = bullets.length - 1; i >= 0; i--) {
        for (let j = enemies.length - 1; j >= 0; j--) {
            let b = bullets[i]; let e = enemies[j];
            if (!b || !e) continue;
            if (b.x < e.x + e.w && b.x + b.w > e.x && b.y < e.y + e.h && b.y + b.h > e.y) {
                createExplosion(e.x + e.w/2, e.y + e.h/2);
                playSound('boom');
                bullets.splice(i, 1);
                enemies.splice(j, 1);
                score += 100;
                scoreDisplay.innerText = `SCORE: ${score}`;
                break;
            }
        }
    }
}

function createExplosion(x, y) {
    for(let i=0; i<10; i++) {
        particles.push({
            x: x, y: y,
            vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 10,
            size: Math.random() * 4 + 2,
            c: ['#f00', '#ff0', '#f80'][Math.floor(Math.random()*3)],
            life: 20
        });
    }
}

function loop() {
    update();
    draw();
    animId = requestAnimationFrame(loop);
}

function gameOver() {
    state = 'OVER';
    stopBGM();
    playSound('boom');
    finalScore.innerText = `FINAL SCORE\n${score}`;
    gameOverScreen.style.display = 'flex';
}

// --- 이벤트 리스너 ---
document.getElementById('start-btn').addEventListener('click', () => {
    initAudio(); startBGM();
    startScreen.style.display = 'none';
    initGame(); loop();
});

document.getElementById('restart-btn').addEventListener('click', () => {
    gameOverScreen.style.display = 'none';
    startBGM(); initGame();
});

// PC 키보드
window.addEventListener('keydown', e => {
    if (e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'Space') keys.fire = true;
});
window.addEventListener('keyup', e => {
    if (e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'ArrowRight') keys.right = false;
    if (e.code === 'Space') keys.fire = false;
});

// 모바일 터치 처리 (기본 이벤트 방지로 스크롤 막음)
const bindTouch = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('touchstart', (e) => { e.preventDefault(); keys[key] = true; }, {passive: false});
    el.addEventListener('touchend', (e) => { e.preventDefault(); keys[key] = false; }, {passive: false});
};
bindTouch('left-btn', 'left');
bindTouch('right-btn', 'right');
bindTouch('fire-btn', 'fire');

// 화면 밖으로 터치가 나가도 키 입력 해제
window.addEventListener('touchend', () => { keys.left = false; keys.right = false; keys.fire = false; });

// 초기 화면 그리기
draw();
