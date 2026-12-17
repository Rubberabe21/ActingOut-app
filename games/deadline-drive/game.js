const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const COLS = 13, ROWS = 17, CELL_SIZE = 36, HUD_HEIGHT = 60, TRACK_HEADER_W = 50;
const PANIC_STRIP_HEIGHT = 20;
const CANVAS_W = COLS * CELL_SIZE; // 468px
const CANVAS_H = ROWS * CELL_SIZE + HUD_HEIGHT; // 672px
const DELIVERY_VERSION = 100;
const DASHBOARD = {
  ink: '#0c100e',
  panel: '#181e1a',
  inset: '#101612',
  line: '#4a4937',
  amber: '#ffc561',
  cream: '#f7eedc',
  muted: '#c3b9a2',
  petrol: '#94cbb9',
  alert: '#ff886e'
};
const DISPLAY_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const BODY_FONT = '"Atkinson Hyperlegible Next", system-ui, sans-serif';
const BRIEFING_ACTION = { x: 39, y: 560, width: CANVAS_W - 78, height: 56 };
const PREVIOUS_CHARACTER = { x: 22, y: 140, width: 64, height: 80 };
const NEXT_CHARACTER = { ...PREVIOUS_CHARACTER, x: CANVAS_W - 86 };

canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
document.fonts?.load('800 28px "Barlow Condensed"').catch(() => {});
document.fonts?.load('700 17px "Atkinson Hyperlegible Next"').catch(() => {});

let audioCtx = null;

function unlockAudio() {
  try {
    if (!audioCtx) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (A) audioCtx = new A();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch (e) {}
}

const unlockEvents = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'];
unlockEvents.forEach(evt => {
  window.addEventListener(evt, unlockAudio, { capture: true, passive: true });
  document.addEventListener(evt, unlockAudio, { capture: true, passive: true });
});

function getAC() {
  unlockAudio();
  return audioCtx;
}

const settingsModal = document.getElementById('settingsModal');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnMenuTop = document.getElementById('btnMenuTop');
const btnExitTop = document.getElementById('btnExitTop');
const btnToggleMusic = document.getElementById('btnToggleMusic');
const btnToggleSfx = document.getElementById('btnToggleSfx');
const btnModalRules = document.getElementById('btnModalRules');
const btnModalPowerups = document.getElementById('btnModalPowerups');
const settingsActions = document.getElementById('deadline-settings-actions');
const helpPanel = document.getElementById('deadline-guide');
const helpTitle = document.getElementById('deadline-guide-title');
const helpContent = document.getElementById('deadline-guide-content');
const btnCloseHelp = document.getElementById('deadline-guide-back');

const renderOptionButtons = ArcadeGameShell.bindAudioOptions(
  btnToggleMusic,
  btnToggleSfx
);

function showSettings() {
  settingsActions.hidden = false;
  helpPanel.hidden = true;
  settingsModal.setAttribute('aria-labelledby', 'deadline-options-title');
  renderOptionButtons();
  btnCloseSettings.textContent = resumeAfterSettings ? 'RIPRENDI' : 'SALVA E CHIUDI ►';
  ArcadeGameShell.showModal(settingsModal);
  settingsActions.parentElement.scrollTop = 0;
}

let resumeAfterSettings = false;
let helpOpener = null;

btnOpenSettings.onclick = () => {
  if (gameNavigationTask || settingsModal.style.display === 'flex') return;
  resumeAfterSettings = gameState === 'playing';
  if (resumeAfterSettings) pauseGame();
  showSettings();
};

btnCloseSettings.onclick = () => {
  if (gameNavigationTask) return;
  ArcadeGameShell.hideModal(settingsModal);
  getAC();
  if (resumeAfterSettings && gameState === 'PAUSE') {
    resumeGame();
    canvas.focus?.();
  } else {
    btnOpenSettings.focus?.();
  }
  resumeAfterSettings = false;
};

btnMenuTop.onclick = () => {
  if (gameNavigationTask) return;
  getAC();
  leaveRun(() => {
    clearMovement();
    resumeAfterSettings = false;
    gameState = 'COVER';
    lastMenuAdvanceTime = -Infinity;
    if (settingsModal.style.display === 'flex') ArcadeGameShell.hideModal(settingsModal);
  }, btnMenuTop).catch(reportScoreSaveFailure);
};

btnExitTop.onclick = () => {
  exitGame().catch(reportScoreSaveFailure);
};

function openHelp(title, sections, hint, opener) {
  helpTitle.textContent = title;
  helpContent.replaceChildren();
  for (const { title, lines, items } of sections) {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    if (items) {
      const list = document.createElement('dl');
      for (const [type, details] of items) {
        const name = document.createElement('dt');
        const description = document.createElement('dd');
        name.textContent = type.label;
        description.textContent = details;
        list.append(name, description);
      }
      section.append(list);
    } else {
      const description = document.createElement('p');
      description.textContent = lines.join(' ');
      section.append(description);
    }
    helpContent.append(section);
  }
  const note = document.createElement('p');
  note.textContent = hint;
  helpContent.append(note);
  helpOpener = opener;
  settingsActions.hidden = true;
  helpPanel.hidden = false;
  settingsModal.setAttribute('aria-labelledby', 'deadline-guide-title');
  helpPanel.parentElement.scrollTop = 0;
  helpTitle.focus?.();
}

function closeHelp() {
  helpPanel.hidden = true;
  settingsActions.hidden = false;
  settingsModal.setAttribute('aria-labelledby', 'deadline-options-title');
  helpOpener?.focus();
  helpOpener = null;
}

btnModalRules.onclick = () => openHelp(rulesGuideTitle, rulesGuide, rulesControlHint, btnModalRules);
btnModalPowerups.onclick = () => openHelp(powerupsGuideTitle, powerupsGuide, powerupsGuideHint, btnModalPowerups);
btnCloseHelp.onclick = closeHelp;

const isSfxAllowed = ArcadeGameShell.isSfxAllowed;

function playSound(type) {
  if (!isSfxAllowed()) return;
  try {
    const ac = getAC();
    if (!ac) return;

    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);

    if (type === 'cross') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580, ac.currentTime);
      osc.frequency.setValueAtTime(750, ac.currentTime + .06);
      gain.gain.setValueAtTime(.40, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .12);
    } else if (type === 'crash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(380, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(35, ac.currentTime + .28);
      gain.gain.setValueAtTime(.60, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .28);
    } else if (type === 'pickup') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, ac.currentTime);
      osc.frequency.setValueAtTime(1040, ac.currentTime + .1);
      gain.gain.setValueAtTime(.50, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .20);
    } else if (type === 'malus') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ac.currentTime);
      osc.frequency.linearRampToValueAtTime(70, ac.currentTime + .22);
      gain.gain.setValueAtTime(.50, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .22);
    } else if (type === 'fail') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, ac.currentTime);
      osc.frequency.linearRampToValueAtTime(40, ac.currentTime + .35);
      gain.gain.setValueAtTime(.65, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .35);
    } else if (type === 'alarm') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(800, ac.currentTime);
      osc.frequency.setValueAtTime(400, ac.currentTime + .15);
      gain.gain.setValueAtTime(.65, ac.currentTime);
      osc.start(); osc.stop(ac.currentTime + .30);
    }
  } catch (e) {}
}

const imgCover = document.getElementById('arcade-boot-cover') || new Image();
if (!imgCover.src) imgCover.src = 'assets/copertina.webp';
const imgGiulia = new Image(); imgGiulia.src = 'assets/giulia.webp';
const imgTobi = new Image();   imgTobi.src = 'assets/tobi.webp';
const imgDave = new Image();   imgDave.src = 'assets/dave.webp';
const imgLuca = new Image();   imgLuca.src = 'assets/luca.webp';

const pickupImages = {};
[
  ['AUTO_SAVE', 'autosave.webp'],
  ['PROXY_ON', 'proxy2X.webp'],
  ['CACHE_BOOST', 'chacheboost.webp'],
  ['GUARD', 'render.webp'],
  ['EXTRA_LIFE', 'Undolife.webp'],
  ['DROP_FRAME', 'dropframe.webp'],
  ['DISK_FULL', 'buffering.webp']
].forEach(([key, file]) => {
  const image = new Image();
  image.src = `assets/potenziamenti/${file}`;
  pickupImages[key] = image;
});

const ASSETS = { COVER: imgCover };

const CHARACTERS = {
  GIULIA: {
    id: 'GIULIA', name: "GIULIA", subtitle: "Lead Video Editor",
    perkBonus: "+25% punti", perkDetail: "Passo normale",
    primary: "#94cbb9", img: imgGiulia, speed: 1.0, scoreMult: 1.25
  },
  TOBI: {
    id: 'TOBI', name: "TOBI", subtitle: "Assistant Video Editor",
    perkBonus: "Passo rapido", perkDetail: "−10% punti",
    primary: "#fadc89", img: imgTobi, speed: 1.15, scoreMult: 0.9
  },
  DAVE: {
    id: 'DAVE', name: "DAVE", subtitle: "Editor Senior",
    perkBonus: "+30% punti", perkDetail: "Passo più lento",
    primary: "#f18f7d", img: imgDave, speed: 0.85, scoreMult: 1.3
  },
  LUCA: {
    id: 'LUCA', name: "LUCA", subtitle: "VFX Artist (Multitasking Pro)",
    perkBonus: "+15% punti", perkDetail: "Passo leggermente più rapido",
    primary: "#a9bceb", img: imgLuca, speed: 1.05, scoreMult: 1.15
  }
};

const CHARACTER_LIST = ['GIULIA', 'TOBI', 'DAVE', 'LUCA'];
let selectedCharIndex = 0;
let currentTheme = CHARACTERS.GIULIA;

/* BLOCCHI DIVERSIFICATI (9 TIPI CON DIMENSIONI, COLORI E COMPORTAMENTI UNICI) */
const BLOCK_TYPES = {
  A_ROLL: {
    id: 'A_ROLL', label: 'A001_C004', bg: '#2b52a1', border: '#5682e8', textCol: '#ffffff', topBar: '#00ff66', wMult: 2.2
  },
  SPEED_RAMP: {
    id: 'SPEED_RAMP', label: 'SPEED ⚡', bg: '#7f22a7', border: '#b842df', textCol: '#ffffff', topBar: '#ff0055', wMult: 2.3
  },
  LUMETRI: {
    id: 'LUMETRI', label: 'LUMETRI 🎨', bg: '#a11b43', border: '#e64273', textCol: '#ffffff', topBar: '#ffee00', wMult: 2.1
  },
  PROXY_FADE: {
    id: 'PROXY_FADE', label: 'PROXY 🎬', bg: '#147b85', border: '#23b3be', textCol: '#ffffff', topBar: '#00ff66', wMult: 2.4
  },
  OFFLINE_CORRUPT: {
    id: 'OFFLINE_CORRUPT', label: 'OFFLINE 🔴', bg: '#8b0000', border: '#ff3333', textCol: '#ffffff', topBar: '#ff0000', wMult: 2.2
  },
  AUDIO_WAVE: {
    id: 'AUDIO_WAVE', label: 'WAVE 🎵', bg: '#005f73', border: '#0a9396', textCol: '#e0f2fe', topBar: '#94d2bd', wMult: 1.4
  },
  NESTED_SEQ: {
    id: 'NESTED_SEQ', label: 'NEST_SEQ 📦', bg: '#ca6702', border: '#ee9b00', textCol: '#ffffff', topBar: '#e9d8a6', wMult: 3.2
  },
  TITLER_CG: {
    id: 'TITLER_CG', label: 'TITLE 📝', bg: '#9d0208', border: '#dc2f02', textCol: '#ffffff', topBar: '#ffba08', wMult: 1.3
  },
  TRANSITION_X: {
    id: 'TRANSITION_X', label: 'DISSOLVE 🔀', bg: '#4a154b', border: '#7b2cbf', textCol: '#ffffff', topBar: '#00fff5', wMult: 1.7
  }
};

const PICKUP_TYPES = {
  AUTO_SAVE:   { id: 'AUTO_SAVE', label: 'AUTO-SAVE', detail: 'Checkpoint: riparti da qui', pts: 300, isMalus: false, icon: pickupImages.AUTO_SAVE },
  PROXY_ON:    { id: 'PROXY_ON', label: 'PROXY 2X', detail: 'Punti raddoppiati per 10s', pts: 400, isMalus: false, scoreBoost: 2, duration: 600, icon: pickupImages.PROXY_ON },
  CACHE_BOOST: { id: 'CACHE_BOOST', label: 'CACHE BOOST', detail: 'Velocità e +150 punti', pts: 150, isMalus: false, speedBoost: 1.2, duration: 480, icon: pickupImages.CACHE_BOOST },
  GUARD:       { id: 'GUARD', label: 'RENDER SHIELD', detail: 'Protezione crash per 5s', pts: 250, isMalus: false, shieldDuration: 300, duration: 300, icon: pickupImages.GUARD },
  EXTRA_LIFE:  { id: 'EXTRA_LIFE', label: 'UNDO LIFE', detail: 'Errore annullato: +1 vita', pts: 100, isMalus: false, extraLife: 1, icon: pickupImages.EXTRA_LIFE },
  DROP_FRAME:  { id: 'DROP_FRAME', label: 'DROP FRAME', detail: 'Sistema rallentato per 6s', pts: -100, isMalus: true, slowFactor: 0.7, duration: 360, icon: pickupImages.DROP_FRAME },
  DISK_FULL:   { id: 'DISK_FULL', label: 'BUFFERING', detail: 'Controlli invertiti per 5s', pts: -200, isMalus: true, invertControls: true, duration: 300, icon: pickupImages.DISK_FULL }
};
const PICKUP_POOL = Object.values(PICKUP_TYPES);
const SAFE_PICKUP_CHANCE = 0.40;
const EXTRA_RECOVERY_CHANCE = 0.30;

const rulesGuideTitle = 'TIMELINE PROTOCOLS';
const rulesGuide = [
  {
    title: '1. SCHIVA LE CLIP E I RENDER',
    lines: ['Schiva le clip in movimento sulle tracce.', `Raggiungi la V${DELIVERY_VERSION} per consegnare!`]
  },
  {
    title: '2. POWERUPS & BONUS',
    lines: ['Raccogli i moduli per ottenere Checkpoint,', 'Punti 2X, Sprint, Scudo protettivo e Vite extra!']
  },
  {
    title: '3. MALUS TRAPPOLA',
    lines: ['ATTENZIONE: Drop Frame ti rallenta,', 'Buffering inverte i comandi di guida!']
  }
];
const rulesControlHint = 'Usa le frecce o i tasti a schermo.';
const powerupsGuideTitle = 'BONUS & MALUS DETTAGLIO';
const powerupsGuide = [
  {
    title: 'POTENZIAMENTI BONUS',
    items: [
      [PICKUP_TYPES.AUTO_SAVE, 'Checkpoint: riparti da qui'],
      [PICKUP_TYPES.PROXY_ON, 'Punti di avanzamento raddoppiati per 10s'],
      [PICKUP_TYPES.CACHE_BOOST, '+150 punti e sprint per 8s'],
      [PICKUP_TYPES.GUARD, 'Protezione dai crash per 5s'],
      [PICKUP_TYPES.EXTRA_LIFE, '+1 vita, massimo 5']
    ]
  },
  {
    title: 'MALUS TRAPPOLA',
    items: [
      [PICKUP_TYPES.DROP_FRAME, '-100 punti e rallenta per 6s'],
      [PICKUP_TYPES.DISK_FULL, '-200 punti, comandi invertiti 5s']
    ]
  }
];
const powerupsGuideHint = 'Mantieni i riflessi pronti sulla timeline!';
const nextOnboardingScreen = {
  COVER: 'STORY',
  STORY: 'RULES',
  RULES: 'POWERUPS_INFO',
  POWERUPS_INFO: 'CHAR_SELECT'
};

let gameState = 'COVER';
let score = 0;
let highScore = 0;
ArcadeApi.getSession().then(user => {
  highScore = Math.max(highScore, ArcadeScoreManager.normalizeStats(user.stats).deadlineDrive);
}).catch(error => console.warn('Record non disponibile:', error));
let scoreSaveTask = null;
let scoreRun = null;
let deliveryComplete = false;
let gameNavigationTask = null;
let lives = 3;
let currentLevel = 1;
let maxReachedLevel = 1;
let totalLanesGenerated = 0;
let frame = 0;
let menuFrame = 0;
let visualScrollOffset = 0;
let activeLanes = [];
let particles = [];
let activePickupStatus = null;
let autosaveCheckpoint = null;
let saveBanner = null;

/* VAR PER GESTIONE ONDATE PANICO (AVVIA DA LIVELLO V15) */
const FIRST_PANIC_WAVE_SECONDS = 20;
const PANIC_PANEL_WIDTH = 320, PANIC_PANEL_HEIGHT = 176;
const PANIC_PANEL = {
  x: (CANVAS_W - PANIC_PANEL_WIDTH) / 2,
  y: (CANVAS_H - PANIC_PANEL_HEIGHT) / 2,
  width: PANIC_PANEL_WIDTH,
  height: PANIC_PANEL_HEIGHT
};
const PANIC_BUTTON = {
  x: PANIC_PANEL.x + 18,
  y: PANIC_PANEL.y + 110,
  width: PANIC_PANEL.width - 36,
  height: 48
};
let panicModeActive = false;
let hasSeenPanicPopup = false;
let panicWaveCount = 0;
let panicTimer = 0;
let panicCooldown = 0; // Cooldown lungo tra le ondate
let voidGy = ROWS + 3; // Riga rossa di cancellazione
let voidStepTimer = 0;

let player = {
  gx: Math.floor(COLS / 2),
  gy: ROWS - 2,
  w: 22, h: 22,
  facingLeft: false,
  invTimer: 0,
  guardTimer: 0,
  speedMult: 1,
  tempScoreMult: 1,
  glitchTimer: 0,
  speedTimer: 0,
  scoreBoostTimer: 0,
  speedEffectId: null
};

const moveState = { up: false, down: false, left: false, right: false };
const queuedMoves = [];
let moveCooldown = 0;
let lastMenuAdvanceTime = -Infinity;

function clearMovement() {
  queuedMoves.length = 0;
  for (const dir of Object.keys(moveState)) moveState[dir] = false;
  for (const code of Object.keys(keys)) delete keys[code];
  document.querySelectorAll('.dir-btn.is-pressed').forEach(button => button.classList.remove('is-pressed'));
}

function pauseGame() {
  clearMovement();
  gameState = 'PAUSE';
}

function resumeGame() {
  clearMovement();
  gameState = 'playing';
}

function confirmPanic() {
  if (gameState !== 'PANIC_POPUP') return;
  resumeGame();
  startPanicWave();
}

function advanceMenuState() {
  const now = Date.now();
  if (now - lastMenuAdvanceTime < 250) return;
  lastMenuAdvanceTime = now;

  getAC();
  playSound('cross');
  if (nextOnboardingScreen[gameState]) {
    gameState = nextOnboardingScreen[gameState];
  } else if (gameState === 'CHAR_SELECT') {
    startGame();
  } else if (gameState === 'gameover') {
    retryGame().catch(reportScoreSaveFailure);
  }
}

function startPanicWave() {
  panicWaveCount++;
  const durationSec = FIRST_PANIC_WAVE_SECONDS + (panicWaveCount - 1) * 5;
  panicTimer = durationSec * 60;
  panicModeActive = true;
  voidGy = ROWS + 2;
  voidStepTimer = 0;
  playSound('alarm');
}

function chooseSafeLanePickup(isInitialSetup) {
  const roll = Math.random();
  let type;
  if (roll < SAFE_PICKUP_CHANCE) {
    type = PICKUP_POOL[Math.floor(Math.random() * PICKUP_POOL.length)];
  } else if (roll < SAFE_PICKUP_CHANCE + EXTRA_RECOVERY_CHANCE) {
    type = Math.random() < 0.5 ? PICKUP_TYPES.AUTO_SAVE : PICKUP_TYPES.EXTRA_LIFE;
  } else {
    return null;
  }

  // Halve recovery pickups from both pools on the opening board.
  const isRecovery = type === PICKUP_TYPES.AUTO_SAVE || type === PICKUP_TYPES.EXTRA_LIFE;
  return isInitialSetup && isRecovery && Math.random() < 0.5 ? null : type;
}

function createNewLane(isInitialSetup = false, r = 0) {
  if (!isInitialSetup) totalLanesGenerated++;

  const laneLevelIndex = Math.min(DELIVERY_VERSION, Math.floor(totalLanesGenerated / 5) + 1);
  const isSafe = isInitialSetup
    ? (r + 1) % 5 === 0 || r === 0 || r >= ROWS - 2
    : totalLanesGenerated % 5 === 0;

  let laneType = isSafe ? 'SAFE' : 'ROAD';
  let dir = Math.random() < 0.5 ? 1 : -1;
  let baseSpeed = 0.38 + Math.min((laneLevelIndex - 1) * 0.09, 0.85);

  let selectedBlockType = BLOCK_TYPES.A_ROLL;
  if (laneLevelIndex === 2) selectedBlockType = BLOCK_TYPES.SPEED_RAMP;
  else if (laneLevelIndex === 3) selectedBlockType = BLOCK_TYPES.LUMETRI;
  else if (laneLevelIndex === 4) selectedBlockType = BLOCK_TYPES.PROXY_FADE;
  else if (laneLevelIndex === 5) selectedBlockType = BLOCK_TYPES.AUDIO_WAVE;
  else if (laneLevelIndex === 6) selectedBlockType = BLOCK_TYPES.NESTED_SEQ;
  else if (laneLevelIndex === 7) selectedBlockType = BLOCK_TYPES.TITLER_CG;
  else if (laneLevelIndex === 8) selectedBlockType = BLOCK_TYPES.TRANSITION_X;
  else if (laneLevelIndex >= 9) {
    let types = Object.values(BLOCK_TYPES);
    selectedBlockType = types[Math.floor(Math.random() * types.length)];
  }

  let laneObj = {
    type: laneType,
    levelNumber: laneLevelIndex,
    trackLabel: isSafe ? "SAFE" : `V${laneLevelIndex}`,
    bg: isSafe ? '#1c2821' : '#171b17',
    dir,
    baseSpeed,
    blockType: selectedBlockType,
    visited: false,
    objects: [],
    pickups: []
  };

  if (laneType === 'ROAD') {
    let x = TRACK_HEADER_W - CELL_SIZE * 2;
    let minGap = CELL_SIZE * Math.max(3.5, 5.8 - Math.min((laneLevelIndex - 1) * 0.2, 1.8));

    do {
      x += CELL_SIZE * (1.1 + Math.random() * 1.3) + minGap;
      if (x < CANVAS_W + CELL_SIZE * 2) {
        let widthFactor = Math.min(3.2, selectedBlockType.wMult);
        laneObj.objects.push({
          x,
          type: selectedBlockType,
          w: widthFactor * CELL_SIZE
        });
      }
    } while (x < CANVAS_W + CELL_SIZE * 2);
  } else {
    const type = chooseSafeLanePickup(isInitialSetup);
    if (type) laneObj.pickups.push({ gx: Math.floor(Math.random() * (COLS - 3)) + 2, type });
  }

  return laneObj;
}

function startInfiniteScroll() {
  activeLanes = [];
  visualScrollOffset = 0;
  totalLanesGenerated = 0;
  currentLevel = 1;
  maxReachedLevel = 1;

  panicModeActive = false;
  hasSeenPanicPopup = false;
  panicWaveCount = 0;
  panicTimer = 0;
  panicCooldown = 0;
  voidGy = ROWS + 3;
  voidStepTimer = 0;

  for (let r = 0; r < ROWS; r++) {
    activeLanes.push(createNewLane(true, r));
  }
  resetPlayer();
}

function resetPlayer() {
  player.gx = Math.floor(COLS / 2);
  player.gy = ROWS - 2;
  player.invTimer = 120;
  player.guardTimer = 0;
  player.speedMult = 1;
  player.tempScoreMult = 1;
  player.glitchTimer = 0;
  player.speedTimer = 0;
  player.scoreBoostTimer = 0;
  player.speedEffectId = null;
  activePickupStatus = null;
  moveCooldown = 0;
  if (activeLanes[player.gy]) activeLanes[player.gy].visited = true;
}

function startGame() {
  clearMovement();
  scoreSaveTask = null;
  scoreRun = ArcadeScoreManager.createScoreRun();
  deliveryComplete = false;
  currentTheme = CHARACTERS[CHARACTER_LIST[selectedCharIndex]];
  score = 0;
  frame = 0;
  particles = [];
  autosaveCheckpoint = null;
  saveBanner = null;
  lives = 3;
  startInfiniteScroll();
  gameState = 'playing';
  playSound('pickup');
}

function executePlayerStep(dx, dy) {
  let ngx = player.gx + dx;
  let ngy = player.gy + dy;

  if (ngx >= 2 && ngx < COLS && ngy >= 0 && ngy < ROWS) {
    player.gx = ngx;
    player.gy = ngy;

    const lane = activeLanes[player.gy];
    const firstAdvance = dy < 0 && !lane.visited;
    if (dy < 0) lane.visited = true;
    if (dy < 0 && player.gy < 6) scrollWorldDown();
    else if (firstAdvance) score += Math.floor(12 * currentLevel * currentTheme.scoreMult * player.tempScoreMult);

    playSound('cross');
  }
}

function updatePlayer() {
  if (player.glitchTimer > 0) player.glitchTimer--;
  if (player.invTimer > 0) player.invTimer--;
  if (player.guardTimer > 0) player.guardTimer--;
  if (player.speedTimer > 0 && --player.speedTimer === 0) {
    player.speedMult = 1;
    player.speedEffectId = null;
  }
  if (player.scoreBoostTimer > 0 && --player.scoreBoostTimer === 0) player.tempScoreMult = 1;
  if (activePickupStatus && activePickupStatus.timer > 0) {
    activePickupStatus.timer--;
    if (activePickupStatus.timer <= 0) activePickupStatus = null;
  }
  if (!activePickupStatus) {
    const activeType = player.guardTimer > 0 ? PICKUP_TYPES.GUARD
      : player.glitchTimer > 0 ? PICKUP_TYPES.DISK_FULL
      : player.scoreBoostTimer > 0 ? PICKUP_TYPES.PROXY_ON
      : player.speedTimer > 0 ? PICKUP_TYPES[player.speedEffectId]
      : null;
    const remaining = activeType?.id === 'GUARD' ? player.guardTimer
      : activeType?.id === 'DISK_FULL' ? player.glitchTimer
      : activeType?.id === 'PROXY_ON' ? player.scoreBoostTimer
      : activeType ? player.speedTimer
      : 0;
    if (activeType && remaining > 0) {
      activePickupStatus = { type: activeType, timer: remaining, total: activeType.duration };
    }
  }

  if (moveCooldown > 0) {
    moveCooldown--;
  } else {
    const queued = queuedMoves.shift();
    let inLeft = queued ? queued === 'left' : keyPressed('ArrowLeft') || keyPressed('KeyA') || moveState.left;
    let inRight = queued ? queued === 'right' : keyPressed('ArrowRight') || keyPressed('KeyD') || moveState.right;
    let inUp = queued ? queued === 'up' : keyPressed('ArrowUp') || keyPressed('KeyW') || moveState.up;
    let inDown = queued ? queued === 'down' : keyPressed('ArrowDown') || keyPressed('KeyS') || moveState.down;

    if (player.glitchTimer > 0) {
      let tL = inLeft, tR = inRight, tU = inUp, tD = inDown;
      inLeft = tR; inRight = tL; inUp = tD; inDown = tU;
    }

    let dx = 0, dy = 0;
    if (inLeft) { dx--; player.facingLeft = true; }
    else if (inRight) { dx++; player.facingLeft = false; }

    if (inUp) dy--;
    else if (inDown) dy++;

    if (dx !== 0 || dy !== 0) {
      executePlayerStep(dx, dy);
      moveCooldown = Math.max(9, Math.floor(12 / (currentTheme.speed * player.speedMult)));
    }
  }

  checkPickups();
  checkCollisions();
}

function scrollWorldDown() {
  activeLanes.pop();
  let newLane = createNewLane(false);
  activeLanes.unshift(newLane);
  player.gy++;
  visualScrollOffset -= CELL_SIZE;

  if (voidGy < ROWS + 3) {
    voidGy++;
  }

  score += Math.floor(18 * currentLevel * currentTheme.scoreMult * player.tempScoreMult);

  if (newLane.levelNumber > maxReachedLevel) {
    maxReachedLevel = newLane.levelNumber;
    currentLevel = maxReachedLevel;
  }

  if (maxReachedLevel >= 15 && !panicModeActive && panicCooldown <= 0) {
    if (!hasSeenPanicPopup) {
      hasSeenPanicPopup = true;
      clearMovement();
      gameState = 'PANIC_POPUP';
    } else {
      startPanicWave();
    }
  }
}

function updateVehicles() {
  visualScrollOffset += (0 - visualScrollOffset) * 0.25;
  if (Math.abs(visualScrollOffset) < 0.1) visualScrollOffset = 0;

  if (panicModeActive && gameState === 'playing') {
    panicTimer--;

    let voidStepDelay = Math.max(25, 42 - Math.min(panicWaveCount * 3, 17));
    voidStepTimer++;
    if (voidStepTimer >= voidStepDelay) {
      voidStepTimer = 0;
      if (voidGy > 1) voidGy--;
    }

    if (player.gy >= voidGy) {
      hitPlayer();
    }

    if (panicModeActive && panicTimer <= 0 && gameState === 'playing') {
      panicModeActive = false;
      panicCooldown = 35 * 60;
      voidGy = ROWS + 3;
    }
  } else if (panicCooldown > 0 && gameState === 'playing') {
    panicCooldown--;
    if (panicCooldown <= 0 && maxReachedLevel >= 15) {
      startPanicWave();
    }
  }

  activeLanes.forEach(lane => {
    if (lane.type === 'ROAD') {
      let currentSpeed = lane.baseSpeed;

      if (lane.blockType.id === 'SPEED_RAMP') {
        currentSpeed *= (0.6 + 0.8 * (Math.sin(frame * 0.06) + 1) / 2);
      } else if (lane.blockType.id === 'OFFLINE_CORRUPT') {
        if (Math.floor(frame / 20) % 3 === 0) currentSpeed = 0;
      } else if (lane.blockType.id === 'AUDIO_WAVE') {
        currentSpeed *= (0.8 + 0.5 * Math.sin(frame * 0.12));
      } else if (lane.blockType.id === 'TITLER_CG') {
        if (Math.floor(frame / 15) % 4 === 0) currentSpeed *= 1.6;
      }

      if (panicModeActive) {
        let speedMultiplier = 1.3 + (panicWaveCount * 0.15);
        currentSpeed *= speedMultiplier;

        let glitchChance = Math.min(0.18, 0.04 + (panicWaveCount * 0.03));
        if (Math.random() < glitchChance) {
          let crazyFactor = -0.6 - (panicWaveCount * 0.12);
          currentSpeed *= crazyFactor;
        }
      }

      lane.objects.forEach(obj => {
        obj.x += currentSpeed * lane.dir;
        if (lane.dir > 0 && obj.x > CANVAS_W + obj.w) obj.x = TRACK_HEADER_W - obj.w;
        else if (lane.dir < 0 && obj.x < TRACK_HEADER_W - obj.w) obj.x = CANVAS_W + obj.w;
      });
    }
  });

  for (let i = particles.length - 1; i >= 0; i--) {
    let p = particles[i];
    p.x += p.vx; p.y += p.vy; p.life--;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function addParticles(x, y, color, count = 8) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - .5) * 6,
      vy: (Math.random() - .5) * 6,
      life: 16, color
    });
  }
}

function checkPickups() {
  let currentLane = activeLanes[player.gy];
  if (!currentLane || !currentLane.pickups.length) return;

  for (let i = currentLane.pickups.length - 1; i >= 0; i--) {
    let p = currentLane.pickups[i];
    if (p.gx === player.gx) {
      score += Math.floor(p.type.pts * currentTheme.scoreMult);
      if (p.type.isMalus) {
        playSound('malus');
        if (p.type.slowFactor) {
          player.speedMult = p.type.slowFactor;
          player.speedTimer = p.type.duration;
          player.speedEffectId = p.type.id;
        }
        if (p.type.invertControls) player.glitchTimer = p.type.duration;
      } else {
        playSound('pickup');
        if (p.type.speedBoost) {
          player.speedMult = p.type.speedBoost;
          player.speedTimer = p.type.duration;
          player.speedEffectId = p.type.id;
        }
        if (p.type.scoreBoost) {
          player.tempScoreMult = p.type.scoreBoost;
          player.scoreBoostTimer = p.type.duration;
        }
        if (p.type.shieldDuration) {
          player.guardTimer = p.type.shieldDuration;
        }
        if (p.type.extraLife) {
          lives = Math.min(5, lives + p.type.extraLife);
        }
      }
      const statusDuration = p.type.duration || 120;
      activePickupStatus = { type: p.type, timer: statusDuration, total: statusDuration };
      const pickupColor = p.type.extraLife ? '#ff3e91' : (p.type.isMalus ? '#ff0055' : '#00f3ff');
      addParticles(player.gx * CELL_SIZE + CELL_SIZE / 2, player.gy * CELL_SIZE + HUD_HEIGHT, pickupColor, 10);
      currentLane.pickups.splice(i, 1);
      if (p.type.id === 'AUTO_SAVE') {
        captureAutosaveCheckpoint();
        showSaveBanner('AUTOSAVE');
        activePickupStatus = null;
      }
    }
  }
}

function cloneLaneForCheckpoint(lane) {
  return {
    ...lane,
    objects: lane.objects.map(obj => ({ ...obj })),
    pickups: lane.pickups.map(pickup => ({ ...pickup }))
  };
}

function captureAutosaveCheckpoint() {
  autosaveCheckpoint = {
    score,
    currentLevel,
    maxReachedLevel,
    totalLanesGenerated,
    visualScrollOffset,
    activeLanes: activeLanes.map(cloneLaneForCheckpoint),
    gx: player.gx,
    gy: player.gy,
    facingLeft: player.facingLeft,
    panicModeActive,
    panicWaveCount,
    panicTimer,
    panicCooldown,
    voidGy,
    voidStepTimer
  };
}

function restoreAutosaveCheckpoint() {
  if (!autosaveCheckpoint) return false;
  // Subtracting the row from the scroll count identifies the same track after scrolling.
  const savedTrack = autosaveCheckpoint.totalLanesGenerated - autosaveCheckpoint.gy;
  const currentTrack = totalLanesGenerated - player.gy;
  if (savedTrack > currentTrack) return false;

  score = autosaveCheckpoint.score;
  currentLevel = autosaveCheckpoint.currentLevel;
  maxReachedLevel = autosaveCheckpoint.maxReachedLevel;
  totalLanesGenerated = autosaveCheckpoint.totalLanesGenerated;
  visualScrollOffset = autosaveCheckpoint.visualScrollOffset;
  activeLanes = autosaveCheckpoint.activeLanes.map(cloneLaneForCheckpoint);
  player.gx = autosaveCheckpoint.gx;
  player.gy = autosaveCheckpoint.gy;
  player.facingLeft = autosaveCheckpoint.facingLeft;
  panicModeActive = autosaveCheckpoint.panicModeActive;
  panicWaveCount = autosaveCheckpoint.panicWaveCount;
  panicTimer = autosaveCheckpoint.panicTimer;
  panicCooldown = autosaveCheckpoint.panicCooldown;
  voidGy = autosaveCheckpoint.voidGy;
  voidStepTimer = autosaveCheckpoint.voidStepTimer;
  showSaveBanner('RECOVERY SAVE');
  return true;
}

function showSaveBanner(label) {
  saveBanner = { label, timer: 112, elapsed: 0, fillDuration: 100 };
}

function checkCollisions() {
  if (gameState !== 'playing' || player.invTimer > 0 || player.guardTimer > 0) return;
  let playerX = player.gx * CELL_SIZE + CELL_SIZE / 2;
  let lane = activeLanes[player.gy];

  if (lane && lane.type === 'ROAD') {
    if (lane.blockType.id === 'PROXY_FADE' && Math.floor(frame / 30) % 2 === 0) {
      return;
    }

    for (const obj of lane.objects) {
      let oLeft = obj.x, oRight = obj.x + obj.w;
      let pLeft = playerX - player.w / 2, pRight = playerX + player.w / 2;
      if (pLeft < oRight && pRight > oLeft) {
        hitPlayer();
        break;
      }
    }
  }
}

function safeRespawnRow() {
  // Higher row indices are behind the player, toward the bottom of the screen.
  for (let r = player.gy; r < activeLanes.length; r++) {
    if (activeLanes[r]?.type === 'SAFE') return r;
  }
  return player.gy;
}

function finishRun(completed) {
  clearMovement();
  deliveryComplete = completed;
  gameState = 'gameover';
  playSound(completed ? 'pickup' : 'fail');
  saveScore().catch(reportScoreSaveFailure);
  ArcadeGameShell.showEndActions({
    onRetry: retryGame,
    onExit: exitGame,
    retryLabel: completed ? '↻ RIGIOCA' : '↻ RIPROVA'
  });
}

function hitPlayer() {
  if (gameState !== 'playing' || player.invTimer > 0 || player.guardTimer > 0) return;
  lives--;
  playSound('crash');
  addParticles(player.gx * CELL_SIZE + CELL_SIZE / 2, player.gy * CELL_SIZE + HUD_HEIGHT, '#ff0055', 20);

  if (lives <= 0) {
    finishRun(false);
  } else {
    clearMovement();
    const recovered = restoreAutosaveCheckpoint();
    if (!recovered) {
      player.gx = Math.floor(COLS / 2);
      player.gy = safeRespawnRow();
      activeLanes[player.gy].visited = true;
    }
    if (panicModeActive && (!recovered || player.gy >= voidGy)) {
      // Lascia spazio per muoversi prima che la fascia raggiunga di nuovo il giocatore.
      voidGy = Math.max(voidGy, Math.min(ROWS + 3, player.gy + 6));
      voidStepTimer = 0;
    }
    player.invTimer = 120;
    moveCooldown = 0;
    player.glitchTimer = 0;
    player.speedMult = 1;
    player.tempScoreMult = 1;
    player.speedTimer = 0;
    player.scoreBoostTimer = 0;
    player.speedEffectId = null;
    activePickupStatus = null;
  }
}

function drawGameWorld() {
  ctx.fillStyle = DASHBOARD.ink;
  ctx.fillRect(0, HUD_HEIGHT, CANVAS_W, CANVAS_H - HUD_HEIGHT);

  activeLanes.forEach((lane, r) => {
    let y = r * CELL_SIZE + HUD_HEIGHT + visualScrollOffset;
    ctx.fillStyle = lane.bg;
    ctx.fillRect(0, y, CANVAS_W, CELL_SIZE);
    ctx.fillStyle = lane.type === 'SAFE' ? '#375244' : '#2c3228';
    ctx.fillRect(TRACK_HEADER_W, y + CELL_SIZE - 1, CANVAS_W - TRACK_HEADER_W, 1);
  });

  activeLanes.forEach((lane, r) => {
    if (lane.type === 'SAFE') {
      let y = r * CELL_SIZE + HUD_HEIGHT + visualScrollOffset;
      lane.pickups.forEach(p => {
        let px = p.gx * CELL_SIZE + CELL_SIZE / 2;
        let py = y + CELL_SIZE / 2;
        if (p.type.icon?.complete && p.type.icon.naturalWidth > 0) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.shadowColor = p.type.isMalus ? DASHBOARD.alert : DASHBOARD.petrol;
          ctx.shadowBlur = 4;
          ctx.drawImage(p.type.icon, px - 16, py - 16, 32, 32);
          ctx.restore();
        } else {
          ctx.fillStyle = p.type.isMalus ? DASHBOARD.alert : DASHBOARD.petrol;
          ctx.fillRect(px - 10, py - 10, 20, 20);
        }
      });
    }
  });

  /* RENDER BLOCCHI CLIP CON DIMENSIONI E TESTI DINAMICI */
  activeLanes.forEach((lane, r) => {
    if (lane.type === 'ROAD') {
      let y = r * CELL_SIZE + HUD_HEIGHT + visualScrollOffset;

      lane.objects.forEach(obj => {
        let x = obj.x;
        let blockW = obj.w;
        let blockH = CELL_SIZE - 2;

        if (x + blockW < TRACK_HEADER_W) return;

        ctx.save();

        if (lane.blockType.id === 'PROXY_FADE' && Math.floor(frame / 30) % 2 === 0) {
          ctx.globalAlpha = 0.25;
        }

        ctx.beginPath();
        ctx.rect(x + 1, y + 1, blockW - 2, blockH);
        ctx.clip();

        ctx.fillStyle = panicModeActive ? '#52201e' : obj.type.bg;
        ctx.fillRect(x + 1, y + 1, blockW - 2, blockH);

        let topBarCol = obj.type.topBar || DASHBOARD.petrol;
        if (panicModeActive) {
          topBarCol = DASHBOARD.alert;
        } else if (lane.blockType.id === 'LUMETRI' && Math.floor(frame / 12) % 2 === 0) {
          topBarCol = DASHBOARD.cream;
        }
        ctx.fillStyle = topBarCol;
        ctx.fillRect(x + 1, y + 1, blockW - 2, 3);

        ctx.strokeStyle = panicModeActive ? '#b54f40' : obj.type.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 1, y + 1, blockW - 2, blockH);

        if (blockW >= CELL_SIZE * 1.5) {
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect(x + 4, y + 6, 16, 14);
          ctx.fillStyle = panicModeActive ? DASHBOARD.alert : DASHBOARD.cream;
          ctx.font = '800 10px ' + DISPLAY_FONT;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(panicModeActive ? 'ERR' : 'FX', x + 12, y + 13);
        }

        ctx.fillStyle = obj.type.textCol || '#ffffff';
        const fontSize = blockW < CELL_SIZE * 1.6 ? 11 : 14;
        ctx.font = '800 ' + fontSize + 'px ' + DISPLAY_FONT;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        let textXOffset = blockW >= CELL_SIZE * 1.5 ? 24 : 6;
        let maxTextW = blockW - textXOffset - 4;
        if (maxTextW > 8) {
          let labelText = panicModeActive ? '⚠️ERR' : obj.type.label;
          ctx.fillText(labelText, x + textXOffset, y + blockH / 2 + 1, maxTextW);
        }

        ctx.restore();
      });
    }
  });

  /* CANCELLAZIONE TIMELINE ROSSA VELOCE DAL BASSO */
  activeLanes.forEach((lane, r) => {
    let y = r * CELL_SIZE + HUD_HEIGHT + visualScrollOffset;
    if (r >= voidGy) {
      ctx.fillStyle = '#7a221c';
      ctx.fillRect(0, y, CANVAS_W, CELL_SIZE);
      ctx.fillStyle = DASHBOARD.alert;
      ctx.fillRect(TRACK_HEADER_W, y, CANVAS_W - TRACK_HEADER_W, 1);

      ctx.fillStyle = DASHBOARD.cream;
      ctx.font = '800 13px ' + DISPLAY_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('░░░ TIMELINE CANCELLATA ✖ ░░░', CANVAS_W / 2 + 20, y + CELL_SIZE / 2);
    }
  });

  // SIDEBAR TRACK HEADER CON LIVELLI V1, V2, V3...
  activeLanes.forEach((lane, r) => {
    let y = r * CELL_SIZE + HUD_HEIGHT + visualScrollOffset;
    ctx.fillStyle = r >= voidGy ? '#521d18' : DASHBOARD.panel;
    ctx.fillRect(0, y, TRACK_HEADER_W, CELL_SIZE);
    ctx.strokeStyle = '#35382d';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, y, TRACK_HEADER_W, CELL_SIZE);

    ctx.fillStyle = r >= voidGy ? DASHBOARD.alert : (lane.type === 'SAFE' ? DASHBOARD.petrol : DASHBOARD.muted);
    ctx.font = '800 14px ' + DISPLAY_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lane.trackLabel, TRACK_HEADER_W / 2, y + CELL_SIZE / 2);
  });

  particles.forEach(p => {
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 4, 4);
  });

  let playheadX = player.gx * CELL_SIZE + CELL_SIZE / 2;
  ctx.strokeStyle = '#ffc56155';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(playheadX, HUD_HEIGHT);
  ctx.lineTo(playheadX, CANVAS_H);
  ctx.stroke();

  drawSinglePlayer();

  if (activePickupStatus) drawActivePickupStatus();
  if (saveBanner) drawSaveBanner();

  if (panicModeActive) {
    let secLeft = Math.ceil(panicTimer / 60);
    ctx.fillStyle = '#75251d';
    ctx.fillRect(TRACK_HEADER_W, HUD_HEIGHT, CANVAS_W - TRACK_HEADER_W, PANIC_STRIP_HEIGHT);
    ctx.fillStyle = DASHBOARD.cream;
    ctx.font = '800 13px ' + DISPLAY_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`⚡ ONDATA #${panicWaveCount} (INTENSITÀ x${panicWaveCount}) - ${secLeft}s`,
      (CANVAS_W + TRACK_HEADER_W) / 2, HUD_HEIGHT + PANIC_STRIP_HEIGHT / 2, CANVAS_W - TRACK_HEADER_W - 16);
  }
}

function drawSinglePlayer() {
  let playerY = player.gy * CELL_SIZE + HUD_HEIGHT + CELL_SIZE / 2 + visualScrollOffset;
  let playerX = player.gx * CELL_SIZE + CELL_SIZE / 2;

  ctx.save();
  ctx.translate(playerX, playerY);
  if (player.facingLeft) ctx.scale(-1, 1);

  ctx.shadowColor = DASHBOARD.petrol;
  ctx.shadowBlur = 5;
  ctx.fillStyle = player.invTimer > 0 ? '#3d7161' : DASHBOARD.petrol;
  ctx.beginPath();
  ctx.moveTo(0, -14); ctx.lineTo(12, 0); ctx.lineTo(0, 14); ctx.lineTo(-12, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = DASHBOARD.cream;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (player.glitchTimer > 0) {
    ctx.fillStyle = DASHBOARD.alert;
    ctx.font = '700 13px ' + BODY_FONT;
    ctx.fillText('⚠', 0, -18);
  }

  if (player.guardTimer > 0) {
    ctx.strokeStyle = DASHBOARD.petrol;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawActivePickupStatus() {
  const status = activePickupStatus;
  const type = status.type;
  const x = 58, y = HUD_HEIGHT + (panicModeActive ? PANIC_STRIP_HEIGHT : 0) + 8, w = CANVAS_W - 72, h = 50;
  const textWidth = w - 60;
  const progress = Math.max(0, Math.min(1, status.timer / status.total));

  ctx.save();
  const accent = type.isMalus ? DASHBOARD.alert : DASHBOARD.petrol;
  drawDashboardInset(x, y, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 2, h);

  if (type.icon?.complete && type.icon.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(type.icon, x + 7, y + 5, 36, 36);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = '800 15px ' + DISPLAY_FONT;
  const seconds = type.duration ? `  ${Math.ceil(status.timer / 60)}s` : '';
  ctx.fillText(`${type.label}${seconds}`, x + 51, y + 14, textWidth);
  ctx.fillStyle = DASHBOARD.cream;
  ctx.font = '700 13px ' + BODY_FONT;
  ctx.fillText(type.detail, x + 51, y + 29, textWidth);

  ctx.fillStyle = DASHBOARD.line;
  ctx.fillRect(x + 51, y + 40, textWidth, 3);
  ctx.fillStyle = accent;
  ctx.fillRect(x + 51, y + 40, textWidth * progress, 3);
  ctx.restore();
}

function drawSaveBanner() {
  const x = 42, y = HUD_HEIGHT + 92, w = CANVAS_W - 84, h = 58;
  const progress = Math.max(0, Math.min(1, saveBanner.elapsed / saveBanner.fillDuration));

  ctx.save();
  drawDashboardPanel(x, y, w, h, DASHBOARD.petrol);
  ctx.fillStyle = DASHBOARD.cream;
  ctx.font = '800 20px ' + DISPLAY_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(saveBanner.label, x + 16, y + 23, w - 32);
  ctx.fillStyle = DASHBOARD.line;
  ctx.fillRect(x + 16, y + 43, w - 32, 4);
  ctx.fillStyle = DASHBOARD.petrol;
  ctx.fillRect(x + 16, y + 43, (w - 32) * progress, 4);
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = DASHBOARD.panel;
  ctx.fillRect(0, 0, CANVAS_W, HUD_HEIGHT);
  ctx.fillStyle = DASHBOARD.line;
  ctx.fillRect(0, HUD_HEIGHT - 1, CANVAS_W, 1);
  ctx.fillRect(221, 12, 1, HUD_HEIGHT - 24);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = DASHBOARD.muted;
  ctx.font = '800 15px ' + DISPLAY_FONT;
  ctx.fillText(currentTheme.name, 14, 17, 200);

  ctx.fillStyle = DASHBOARD.amber;
  ctx.font = '800 23px ' + DISPLAY_FONT;
  ctx.fillText('PTS: ' + score, 14, 41, 195);

  ctx.textAlign = 'right';
  ctx.fillStyle = DASHBOARD.cream;
  ctx.font = '800 17px ' + DISPLAY_FONT;
  const trackLevel = activeLanes[player.gy]?.levelNumber ?? currentLevel;
  ctx.fillText('TRACCIA: V' + trackLevel + ' | REC: ' + highScore, CANVAS_W - 12, 19, 222);

  ctx.fillStyle = DASHBOARD.alert;
  ctx.font = '700 16px ' + BODY_FONT;
  ctx.fillText('VITE: ' + '♥ '.repeat(Math.max(0, lives)).trim(), CANVAS_W - 12, 42, 222);
}

function drawMenuBackground() {
  ctx.fillStyle = DASHBOARD.ink;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.strokeStyle = '#ede1b810';
  ctx.lineWidth = 1;
  for (let x = 6; x < CANVAS_W; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_H);
    ctx.stroke();
  }

  ctx.fillStyle = DASHBOARD.muted;
  ctx.font = '10px monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const seconds = String(Math.floor(menuFrame / 60) % 60).padStart(2, '0');
  const ticks = String(menuFrame % 60).padStart(2, '0');
  ctx.fillText('TC: 00:14:' + seconds + ':' + ticks, 16, 16);
  ctx.fillText('SEQ: TIMELINE_RUSH_2026', 16, CANVAS_H - 16);
  ctx.textAlign = 'right';
  ctx.fillText('PROXIES: ACTIVE', CANVAS_W - 16, 16);
  ctx.fillText('GPU_ACCEL: ON', CANVAS_W - 16, CANVAS_H - 16);
}

function drawDashboardPanel(x, y, width, height, accent = DASHBOARD.amber) {
  ctx.fillStyle = DASHBOARD.panel;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = DASHBOARD.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + .5, y + .5, width - 1, height - 1);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, width, 2);
}

function drawDashboardInset(x, y, width, height) {
  ctx.fillStyle = DASHBOARD.inset;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = DASHBOARD.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + .5, y + .5, width - 1, height - 1);
}

function drawDashboardButton(area, label, accent = DASHBOARD.amber) {
  const { x, y, width, height } = area;
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = '#12120d';
  ctx.font = '800 22px ' + DISPLAY_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + width / 2, y + height / 2, width - 22);
}

function drawDashboardHeading(label, y, color = DASHBOARD.cream, maxWidth = CANVAS_W - 58) {
  ctx.fillStyle = color;
  ctx.font = '800 30px ' + DISPLAY_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, CANVAS_W / 2, y, maxWidth);
}

function drawGuideLines(lines, x, y, maxWidth, spacing = 23) {
  ctx.fillStyle = DASHBOARD.cream;
  ctx.font = '700 18px ' + BODY_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((text, index) => ctx.fillText(text, x, y + spacing * index, maxWidth));
}

function drawGuideLabel(label, x, y, color = DASHBOARD.amber) {
  ctx.fillStyle = color;
  ctx.font = '800 20px ' + DISPLAY_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y, CANVAS_W - x - 34);
}

function drawPickupInfoIcon(type, x, y, size = 32) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (type.icon?.complete && type.icon.naturalWidth > 0) {
    ctx.drawImage(type.icon, x, y, size, size);
  } else {
    ctx.fillStyle = type.isMalus ? DASHBOARD.alert : DASHBOARD.petrol;
    ctx.fillRect(x + 3, y + 3, size - 6, size - 6);
  }
  ctx.restore();
}

function drawPickupInfoRow(type, x, y, text) {
  drawPickupInfoIcon(type, x, y - 16);
  drawGuideLabel(type.label, x + 44, y - 9, DASHBOARD.cream);
  ctx.fillStyle = DASHBOARD.muted;
  ctx.font = '700 15px ' + BODY_FONT;
  ctx.fillText(text, x + 44, y + 10, CANVAS_W - x - 82);
}

function drawClipInfoPreview(type, x, y, w = 110) {
  ctx.fillStyle = type.bg;
  ctx.fillRect(x, y, w, 42);
  ctx.fillStyle = type.topBar;
  ctx.fillRect(x, y, w, 3);
  ctx.strokeStyle = type.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + .5, y + .5, w - 1, 41);
  ctx.fillStyle = type.textCol;
  ctx.font = '800 15px ' + DISPLAY_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(type.label, x + w / 2, y + 23, w - 8);
}

function drawCharacterArrow(area, arrow, accent) {
  const { x, y, width, height } = area;
  drawDashboardInset(x + 8, y + 10, width - 16, height - 20);
  ctx.fillStyle = accent;
  ctx.font = '700 23px ' + BODY_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(arrow, x + width / 2, y + height / 2);
}

function drawScreens() {
  if (gameState === 'COVER') {
    if (ASSETS.COVER.complete && ASSETS.COVER.naturalWidth > 0) {
      ctx.drawImage(ASSETS.COVER, 0, 0, CANVAS_W, CANVAS_H);
    } else {
      drawMenuBackground();
      drawDashboardHeading('DEADLINE', 190, DASHBOARD.amber);
      drawDashboardHeading('DRIVE', 232, DASHBOARD.amber);
    }

    drawDashboardPanel(26, CANVAS_H - 84, CANVAS_W - 52, 60);
    drawDashboardButton(
      { x: 32, y: CANVAS_H - 78, width: CANVAS_W - 64, height: 48 },
      'GIOCA · TOCCA O PREMI INVIO'
    );
    return;
  }

  drawMenuBackground();

  const boxX = 14, boxY = 30, boxW = CANVAS_W - 28, boxH = 610;
  const contentX = boxX + 30;
  const contentWidth = boxW - 60;

  if (gameState === 'STORY') {
    drawDashboardPanel(boxX, boxY, boxW, boxH);
    drawDashboardHeading('🎬 MISSIONE: LA STORIA', boxY + 36);

    drawDashboardInset(boxX + 18, boxY + 54, boxW - 36, 28);
    ctx.fillStyle = DASHBOARD.amber;
    ctx.font = '800 16px ' + DISPLAY_FONT;
    ctx.fillText('⚡ PROJECT: DEADLINE_RUSH_2026', CANVAS_W / 2, boxY + 68);

    drawDashboardInset(boxX + 18, boxY + 92, boxW - 36, 118);
    drawGuideLabel('⚠️ SITUAZIONE CRITICA IN AGENZIA', contentX, boxY + 120, DASHBOARD.alert);
    drawGuideLines([
      '• Il cliente pretende la consegna finale!',
      '• Manca pochissimo all\'ora di scadenza.'
    ], contentX, boxY + 154, contentWidth);

    drawDashboardInset(boxX + 18, boxY + 219, boxW - 36, 141);
    drawGuideLabel('🔴 CHAOS IN TIMELINE', contentX, boxY + 247);
    drawGuideLines([
      '• La sequenza video è sommersa da clip',
      '  corrotte, Lumetri sfasati e Drop Frame!',
      '• I blocchi sfrecciano a velocità folle.'
    ], contentX, boxY + 281, contentWidth);

    drawDashboardInset(boxX + 18, boxY + 369, boxW - 36, 141);
    drawGuideLabel('🎯 OBIETTIVO DEL VIDEOMAKER', contentX, boxY + 397, DASHBOARD.petrol);
    drawGuideLines([
      `• Risali le tracce fino alla V${DELIVERY_VERSION}.`,
      '• Durante la corsa scattano le ondate Panico.',
      '  Continua a salire per consegnare il progetto!'
    ], contentX, boxY + 431, contentWidth);

    drawDashboardButton(BRIEFING_ACTION, 'AVANTI: REGOLE DI GIOCO ►');
    return;
  }

  if (gameState === 'RULES') {
    drawDashboardPanel(boxX, boxY, boxW, boxH);
    drawDashboardHeading('📋 ' + rulesGuideTitle, boxY + 36);

    drawDashboardInset(boxX + 18, boxY + 60, boxW - 36, 130);
    drawGuideLabel(rulesGuide[0].title, contentX, boxY + 82);
    drawClipInfoPreview(BLOCK_TYPES.A_ROLL, boxX + 30, boxY + 98, 110);
    drawClipInfoPreview(BLOCK_TYPES.SPEED_RAMP, boxX + 148, boxY + 98, 110);
    drawClipInfoPreview(BLOCK_TYPES.LUMETRI, boxX + 266, boxY + 98, 110);
    drawGuideLines(rulesGuide[0].lines, contentX, boxY + 158, contentWidth);

    drawDashboardInset(boxX + 18, boxY + 198, boxW - 36, 140);
    drawGuideLabel(rulesGuide[1].title, contentX, boxY + 221, DASHBOARD.petrol);
    drawPickupInfoIcon(PICKUP_TYPES.AUTO_SAVE, boxX + 30, boxY + 236);
    drawPickupInfoIcon(PICKUP_TYPES.PROXY_ON, boxX + 78, boxY + 236);
    drawPickupInfoIcon(PICKUP_TYPES.CACHE_BOOST, boxX + 126, boxY + 236);
    drawPickupInfoIcon(PICKUP_TYPES.GUARD, boxX + 174, boxY + 236);
    drawPickupInfoIcon(PICKUP_TYPES.EXTRA_LIFE, boxX + 222, boxY + 236);
    drawGuideLines(rulesGuide[1].lines, contentX, boxY + 291, contentWidth);

    drawDashboardInset(boxX + 18, boxY + 346, boxW - 36, 109);
    drawGuideLabel(rulesGuide[2].title, contentX, boxY + 373, DASHBOARD.alert);
    drawPickupInfoIcon(PICKUP_TYPES.DROP_FRAME, boxX + 30, boxY + 388);
    drawPickupInfoIcon(PICKUP_TYPES.DISK_FULL, boxX + 78, boxY + 388);
    drawGuideLines(rulesGuide[2].lines, boxX + 124, boxY + 396, boxW - 154);

    drawGuideLines([rulesControlHint], contentX, boxY + 487, contentWidth);
    drawDashboardButton(BRIEFING_ACTION, 'SCHEDA BONUS & MALUS ►');
    return;
  }

  if (gameState === 'POWERUPS_INFO') {
    drawDashboardPanel(boxX, boxY, boxW, boxH);
    drawDashboardHeading(powerupsGuideTitle, boxY + 36);

    const infoX = boxX + 28;
    drawDashboardInset(boxX + 18, boxY + 60, boxW - 36, 248);
    drawGuideLabel(powerupsGuide[0].title, infoX, boxY + 84, DASHBOARD.petrol);
    powerupsGuide[0].items.forEach(([type, details], index) => {
      drawPickupInfoRow(type, infoX, boxY + 116 + index * 42, details);
    });

    drawDashboardInset(boxX + 18, boxY + 314, boxW - 36, 116);
    drawGuideLabel(powerupsGuide[1].title, infoX, boxY + 330, DASHBOARD.alert);
    powerupsGuide[1].items.forEach(([type, details], index) => {
      drawPickupInfoRow(type, infoX, boxY + 358 + index * 42, details);
    });

    drawGuideLines([powerupsGuideHint], infoX, boxY + 465, contentWidth);
    drawDashboardButton(BRIEFING_ACTION, 'SCEGLI VIDEOMAKER ►');
    return;
  }

  if (gameState === 'CHAR_SELECT') {
    const character = CHARACTERS[CHARACTER_LIST[selectedCharIndex]];
    const imgX = (CANVAS_W - 180) / 2, imgY = boxY + 60;

    drawDashboardPanel(boxX, boxY, boxW, boxH);
    drawDashboardHeading('🎬 SELEZIONA VIDEOMAKER', boxY + 36);
    drawCharacterArrow(PREVIOUS_CHARACTER, '◄', character.primary);
    drawCharacterArrow(NEXT_CHARACTER, '►', character.primary);

    drawDashboardInset(imgX, imgY, 180, 180);
    if (character.img.complete && character.img.naturalWidth > 0) {
      ctx.drawImage(character.img, imgX, imgY, 180, 180);
    } else {
      drawDashboardHeading(character.name[0], imgY + 90, character.primary);
    }

    ctx.strokeStyle = character.primary;
    ctx.lineWidth = 1;
    ctx.strokeRect(imgX + .5, imgY + .5, 179, 179);
    ctx.fillStyle = '#0c100ecf';
    ctx.fillRect(imgX + 6, imgY + 6, 68, 18);
    ctx.fillStyle = character.primary;
    ctx.font = '800 12px ' + DISPLAY_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('● REC 4K', imgX + 40, imgY + 16);

    drawDashboardHeading(character.name, boxY + 272, character.primary);
    ctx.fillStyle = DASHBOARD.muted;
    ctx.font = '700 16px ' + BODY_FONT;
    ctx.fillText(character.subtitle, CANVAS_W / 2, boxY + 300, contentWidth);

    drawDashboardInset(boxX + 20, boxY + 322, boxW - 40, 88);
    ctx.fillStyle = DASHBOARD.amber;
    ctx.font = '800 24px ' + DISPLAY_FONT;
    ctx.fillText(character.perkBonus, CANVAS_W / 2, boxY + 348, contentWidth);
    ctx.fillStyle = DASHBOARD.cream;
    ctx.font = '700 17px ' + BODY_FONT;
    ctx.fillText(character.perkDetail, CANVAS_W / 2, boxY + 380, contentWidth);

    const firstDot = CANVAS_W / 2 - (CHARACTER_LIST.length - 1) * 9;
    CHARACTER_LIST.forEach((_, index) => {
      ctx.fillStyle = index === selectedCharIndex ? character.primary : DASHBOARD.line;
      ctx.fillRect(firstDot + index * 18 - 3, boxY + 438, 6, 6);
    });

    ctx.fillStyle = DASHBOARD.cream;
    ctx.fillText('Risali la timeline e schiva le clip.', CANVAS_W / 2, boxY + 486, contentWidth);
    drawDashboardButton(BRIEFING_ACTION, 'GIOCA CON ' + character.name + ' ►');
    return;
  }

  if (gameState === 'PANIC_POPUP') {
    drawGameWorld();
    drawHUD();

    const panel = PANIC_PANEL;
    drawDashboardPanel(panel.x, panel.y, panel.width, panel.height, DASHBOARD.alert);
    drawDashboardHeading('PANICO!', panel.y + 30, DASHBOARD.alert);
    ctx.fillStyle = DASHBOARD.cream;
    ctx.font = '700 17px ' + BODY_FONT;
    ctx.fillText('Scappa dalla fascia rossa.', CANVAS_W / 2, panel.y + 64, panel.width - 30);
    ctx.fillText('Resisti ' + FIRST_PANIC_WAVE_SECONDS + ' secondi.', CANVAS_W / 2, panel.y + 87, panel.width - 30);
    drawDashboardButton(PANIC_BUTTON, 'VIA', DASHBOARD.alert);
    return;
  }

  if (gameState === 'PAUSE') {
    drawGameWorld();
    drawHUD();
    const width = CANVAS_W - 40, height = 220;
    const x = (CANVAS_W - width) / 2, y = (CANVAS_H - height) / 2;

    drawDashboardPanel(x, y, width, height);
    drawDashboardHeading('⏸️ IN PAUSA', y + 75);
    drawDashboardButton({ x: x + 18, y: y + 120, width: width - 36, height: 52 }, 'TOCCA O PREMI INVIO PER RIPRENDERE');
    return;
  }

  if (gameState === 'gameover') {
    const resultX = boxX + 25;
    const resultWidth = boxW - 50;
    const accent = deliveryComplete ? DASHBOARD.petrol : DASHBOARD.alert;

    drawDashboardPanel(boxX, 96, boxW, 454, accent);
    drawDashboardHeading(deliveryComplete ? 'CONSEGNA COMPLETATA!' : 'DEADLINE MISSED! 💀', 135, accent);

    ctx.fillStyle = DASHBOARD.cream;
    ctx.font = '700 16px ' + BODY_FONT;
    ctx.fillText(deliveryComplete ? `TIMELINE V${DELIVERY_VERSION} RAGGIUNTA` : 'CRASH DEL SISTEMA DI EXPORT', CANVAS_W / 2, 170, resultWidth);

    drawDashboardInset(resultX, 193, resultWidth, 126);
    drawDashboardHeading('PUNTEGGIO: ' + score, 235, DASHBOARD.amber, resultWidth - 20);
    ctx.fillStyle = DASHBOARD.muted;
    ctx.font = '700 16px ' + BODY_FONT;
    ctx.fillText('TRACCIA MASSIMA: V' + maxReachedLevel + ' | REC: ' + highScore, CANVAS_W / 2, 277, resultWidth - 20);
  }
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const width = canvas.clientWidth || rect.width;
  const height = canvas.clientHeight || rect.height;
  const scale = Math.min(width / CANVAS_W, height / CANVAS_H);
  return {
    x: (event.clientX - rect.left - (canvas.clientLeft || 0) - (width - CANVAS_W * scale) / 2) / scale,
    y: (event.clientY - rect.top - (canvas.clientTop || 0) - (height - CANVAS_H * scale) / 2) / scale
  };
}

function changeCharacter(direction) {
  selectedCharIndex = (selectedCharIndex + direction + CHARACTER_LIST.length) % CHARACTER_LIST.length;
  playSound('cross');
}

function isInArea(x, y, area) {
  return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
}

function queueMove(direction) {
  if (queuedMoves.length < 2) queuedMoves.push(direction);
}

canvas.addEventListener('pointerdown', e => {
  if (gameNavigationTask || settingsModal.style.display === 'flex') return;
  const { x, y } = getCanvasPoint(e);
  if (x < 0 || x > CANVAS_W || y < 0 || y > CANVAS_H) return;
  getAC();

  if (nextOnboardingScreen[gameState]) {
    advanceMenuState();
    return;
  }

  if (gameState === 'PANIC_POPUP') {
    if (isInArea(x, y, PANIC_BUTTON)) confirmPanic();
    return;
  }

  if (gameState === 'CHAR_SELECT') {
    if (isInArea(x, y, PREVIOUS_CHARACTER)) {
      changeCharacter(-1);
    } else if (isInArea(x, y, NEXT_CHARACTER)) {
      changeCharacter(1);
    } else if (isInArea(x, y, BRIEFING_ACTION)) {
      startGame();
    }
    return;
  }

  if (gameState === 'playing') {
    if (y < HUD_HEIGHT) {
      pauseGame();
    }
    return;
  }

  if (gameState === 'PAUSE') {
    resumeGame();
    return;
  }

  if (gameState === 'gameover') {
    retryGame().catch(reportScoreSaveFailure);
  }
});

function handleDirectionPress(direction) {
  if (gameNavigationTask || settingsModal.style.display === 'flex') return false;
  if (gameState === 'playing') {
    queueMove(direction);
    return true;
  }
  if (gameState === 'PANIC_POPUP') confirmPanic();
  else if (gameState === 'PAUSE') resumeGame();
  else if (gameState === 'CHAR_SELECT' && direction === 'left') changeCharacter(-1);
  else if (gameState === 'CHAR_SELECT' && direction === 'right') changeCharacter(1);
  else advanceMenuState();
  return false;
}

function bindDirBtn(id, dirKey) {
  const el = document.getElementById(id);
  if (!el) return;
  let activePointerId = null;

  const press = e => {
    if (e.cancelable) e.preventDefault();
    getAC();
    if (moveState[dirKey] || !handleDirectionPress(dirKey)) return;
    activePointerId = e.pointerId;
    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (error) {}
    }
    moveState[dirKey] = true;
    el.classList.add('is-pressed');
  };

  const release = (e) => {
    if (e.cancelable) e.preventDefault();
    if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    moveState[dirKey] = false;
    activePointerId = null;
    el.classList.remove('is-pressed');
  };

  el.addEventListener('pointerdown', press);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('click', e => {
    if (e.detail === 0) handleDirectionPress(dirKey);
  });
}

bindDirBtn('btnUp', 'up');
bindDirBtn('btnDown', 'down');
bindDirBtn('btnLeft', 'left');
bindDirBtn('btnRight', 'right');

const keys = {};
const directionByKey = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
};

window.addEventListener('keydown', e => {
  if (gameNavigationTask) return;
  getAC();
  if (settingsModal.style.display === 'flex') {
    if (e.code === 'Escape') {
      if (helpPanel.hidden) btnCloseSettings.onclick();
      else closeHelp();
    }
    return;
  }
  const direction = directionByKey[e.code];
  const confirm = e.code === 'Space' || e.code === 'Enter';
  const pause = e.code === 'KeyP' || e.code === 'Escape';
  if (confirm && e.target?.closest?.('button')) return;
  if (direction || confirm) e.preventDefault?.();

  if (gameState === 'playing' && direction) {
    if (!keys[e.code] && !e.repeat) {
      keys[e.code] = true;
      queueMove(direction);
    }
    return;
  }
  if (e.repeat) return;

  if (nextOnboardingScreen[gameState] && (confirm || (gameState === 'COVER' && direction))) advanceMenuState();
  else if (gameState === 'PANIC_POPUP' && confirm) confirmPanic();
  else if (gameState === 'CHAR_SELECT') {
    if (direction === 'left') changeCharacter(-1);
    if (direction === 'right') changeCharacter(1);
    if (confirm) startGame();
  } else if (gameState === 'gameover' && confirm) {
    retryGame().catch(reportScoreSaveFailure);
  } else if (gameState === 'playing' && pause) pauseGame();
  else if (gameState === 'PAUSE' && (pause || confirm)) resumeGame();
});

window.addEventListener('keyup', e => {
  keys[e.code] = false;
});

function keyPressed(code) {
  return !!keys[code];
}

function saveScore() {
  if (scoreSaveTask) return scoreSaveTask;
  const completedScore = score;
  if (completedScore <= 0 && !deliveryComplete) return Promise.resolve();
  highScore = Math.max(highScore, completedScore);
  const task = ArcadeScoreManager.saveGameScore({
    gameKey: 'deadlineDrive', score: completedScore, storyCompleted: deliveryComplete, run: scoreRun
  }).catch(error => {
    if (scoreSaveTask === task) scoreSaveTask = null;
    throw error;
  });
  scoreSaveTask = task;
  return task;
}

function reportScoreSaveFailure(error) {
  console.warn('[DeadlineDrive] Salvataggio punteggio non riuscito:', error);
}

function retryGame() {
  return leaveRun(() => { gameState = 'CHAR_SELECT'; });
}

function exitGame() {
  return leaveRun(() => ArcadeGameShell.navigateToHub(), btnExitTop);
}

function leaveRun(navigate, button) {
  if (gameNavigationTask) return gameNavigationTask;
  const wasPlaying = gameState === 'playing';
  if (wasPlaying) pauseGame();
  if (button) button.disabled = true;
  gameNavigationTask = saveScore()
    .then(navigate)
    .catch(error => {
      if (wasPlaying) resumeGame();
      throw error;
    })
    .finally(() => {
      gameNavigationTask = null;
      if (button) button.disabled = false;
    });
  return gameNavigationTask;
}

function update() {
  if (gameState === 'playing') {
    frame++;
    if (saveBanner) {
      saveBanner.elapsed++;
      if (--saveBanner.timer <= 0) saveBanner = null;
    }
    updateVehicles();
    if (gameState === 'playing') updatePlayer();
    if (gameState === 'playing' && activeLanes[player.gy]?.levelNumber >= DELIVERY_VERSION) finishRun(true);
  } else {
    menuFrame++;
  }
}

function draw() {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  if (gameState === 'playing') {
    drawGameWorld();
    drawHUD();
  } else {
    drawScreens();
  }
}

const SIMULATION_STEP_MS = 1000 / 60;
let lastFrameTime = null;
let frameRemainder = 0;

function gameLoop(now) {
  if (lastFrameTime !== null) {
    frameRemainder += Math.min(Math.max(0, now - lastFrameTime), 100);
  }
  lastFrameTime = now;
  while (frameRemainder >= SIMULATION_STEP_MS - 1e-7) {
    update();
    frameRemainder -= SIMULATION_STEP_MS;
  }
  draw();
  requestAnimationFrame(gameLoop);
}

function suspendOnFocusLoss() {
  lastFrameTime = null;
  frameRemainder = 0;
  if (gameState === 'playing') pauseGame();
  else clearMovement();
}

window.addEventListener('blur', suspendOnFocusLoss);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendOnFocusLoss();
});

requestAnimationFrame(now => {
  gameLoop(now);
  ArcadeGameShell.finishBoot?.();
});
