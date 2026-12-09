const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const COLS = 13, ROWS = 15, CELL_SIZE = 26, HUD_HEIGHT = 44;
const CANVAS_W = COLS * CELL_SIZE;
const CANVAS_H = ROWS * CELL_SIZE + HUD_HEIGHT;
canvas.width = CANVAS_W; canvas.height = CANVAS_H;
ctx.imageSmoothingEnabled = false;

function resizeDrawingSurface() {
  const scale = Math.min(canvas.clientWidth / CANVAS_W, canvas.clientHeight / CANVAS_H);
  if (!scale) return;
  const density = Math.max(1, Math.min(3, scale * (window.devicePixelRatio || 1)));
  const width = Math.round(CANVAS_W * density), height = Math.round(CANVAS_H * density);
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
  ctx.setTransform(width / CANVAS_W, 0, 0, height / CANVAS_H, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

if (typeof ResizeObserver === 'function') new ResizeObserver(resizeDrawingSurface).observe(canvas);
window.addEventListener('resize', resizeDrawingSurface);
resizeDrawingSurface();

const menuColors = {
  ground: '#0b1821', sheet: '#14242e', key: '#20353e', edge: '#496773', shadow: '#071016',
  paper: '#f5ead3', muted: '#b6c2bf', cyan: '#7de8dc', gold: '#f6c871', coral: '#ff9a87'
};
const headingFont = size => `800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
const labelFont = size => `700 ${size}px "Atkinson Hyperlegible Next", sans-serif`;
const countFont = size => `700 ${size}px "Courier New", monospace`;
const shortLandscape = window.matchMedia?.('(orientation: landscape) and (max-height: 540px)');

let joySensitivity = parseFloat(localStorage.getItem('cyberRun_joySens')) || 1.0;

const settingsModal = document.getElementById('settingsModal');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnExitTop = document.getElementById('btnExitTop');
const btnMenuTop = document.getElementById('btnMenuTop');
const sensSlider = document.getElementById('sensSlider');
const sensValText = document.getElementById('sensValText');
const btnToggleMusic = document.getElementById('btnToggleMusic');
const btnToggleSfx = document.getElementById('btnToggleSfx');
const btnOpenRules = document.getElementById('btnOpenRules');
const btnCloseRules = document.getElementById('btnCloseRules');
const rulesModal = document.getElementById('rulesModal');
const btnOpenPerks = document.getElementById('btnOpenPerks');
const btnClosePerks = document.getElementById('btnClosePerks');
const perksModal = document.getElementById('perksModal');
const vsRoomInput = document.getElementById('vsRoomInput');
const vsJoinForm = document.getElementById('vsJoinForm');
const btnVSJoin = document.getElementById('btnVSJoin');
const btnVSBack = document.getElementById('btnVSBack');
const vsStatus = document.getElementById('vsStatus');
const vsJoinFeedback = document.getElementById('vsJoinFeedback');
const btnSaveStory = document.getElementById('btnSaveStory');
const btnPauseStory = document.getElementById('btnPauseStory');
let settingsPausedStory = false;
const fighterPicker = document.getElementById('file-fighter-picker');
const fighterImage = document.getElementById('file-picker-image');
const fighterName = document.getElementById('file-picker-name');
const fighterRole = document.getElementById('file-picker-role');
const fighterBonus = document.getElementById('file-picker-bonus');
const fighterBonusDetail = document.getElementById('file-picker-bonus-detail');
const fighterMalus = document.getElementById('file-picker-malus');
const fighterMalusDetail = document.getElementById('file-picker-malus-detail');

vsRoomInput.addEventListener('input', () => {
  vsRoomInput.value = vsRoomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});
vsJoinForm.addEventListener('submit', event => { event.preventDefault(); joinVSRoom(); });
btnVSBack.onclick = () => { leaveVSRoom(); state = 'VS_MENU'; };

window.addEventListener('beforeunload', () => {
  vsSocket?.close();
});

sensSlider.value = joySensitivity;
sensValText.innerText = joySensitivity.toFixed(2) + 'x';
const renderOptionButtons = ArcadeGameShell.bindAudioOptions(btnToggleMusic, btnToggleSfx);

sensSlider.oninput = () => {
  joySensitivity = parseFloat(sensSlider.value);
  sensValText.innerText = joySensitivity.toFixed(2) + 'x';
  localStorage.setItem('cyberRun_joySens', joySensitivity);
};

btnOpenSettings.onclick = () => {
  if (state === 'STORY_EXIT' || storyNavigationPending) return;
  settingsPausedStory = state === 'playing';
  if (settingsPausedStory) { resetMovement(); state = 'PAUSE'; }
  btnSaveStory.hidden = !canSaveStory();
  btnSaveStory.textContent = 'SALVA PARTITA';
  renderOptionButtons();
  ArcadeGameShell.showModal(settingsModal);
};

btnSaveStory.onclick = async () => {
  if (!canSaveStory()) return;
  btnSaveStory.disabled = true;
  btnSaveStory.textContent = 'SALVATAGGIO…';
  btnSaveStory.textContent = await saveStoryProgress() ? 'PARTITA SALVATA ✓' : 'SALVATAGGIO NON RIUSCITO';
  btnSaveStory.disabled = false;
};
btnPauseStory.onclick = () => {
  if (storyNavigationPending) return;
  if (state === 'playing') { saveStoryMessage = ''; resetMovement(); state = 'PAUSE'; }
  else if (state === 'PAUSE') state = 'playing';
};

btnCloseSettings.onclick = () => {
  ArcadeGameShell.hideModal(settingsModal);
  getAC();
  if (settingsPausedStory && state === 'PAUSE' && !storyNavigationPending) state = 'playing';
  settingsPausedStory = false;
};

ArcadeGameShell.bindModalTransition(btnOpenRules, settingsModal, rulesModal);
ArcadeGameShell.bindModalTransition(btnCloseRules, rulesModal, settingsModal);
ArcadeGameShell.bindModalTransition(btnOpenPerks, settingsModal, perksModal);
ArcadeGameShell.bindModalTransition(btnClosePerks, perksModal, settingsModal);

btnMenuTop.onclick = async () => {
  if (state === 'STORY_EXIT' || storyNavigationPending) return;
  getAC();
  if (hasActiveStory() && !(await prepareToLeaveStory())) return;
  if (gameMode === 'vs') leaveVSRoom();
  bombs = []; explosions = []; powerups = []; enemies = [];
  gameMode = 'story'; state = 'COVER';
};

btnExitTop.onclick = async () => {
  if (state === 'STORY_EXIT' || storyNavigationPending) return;
  getAC();
  if (hasActiveStory()) {
    if (!(await prepareToLeaveStory())) return;
    resetMovement(); state = 'STORY_EXIT';
  }
  await exitGame().catch(error => console.warn('Uscita non riuscita:', error));
};

// ASSETS PNG
const ASSETS = {
  COVER: new Image(), LAURA: new Image(), GUIDO: new Image(),
  MOV_LAURA: new Image(), MOV_GUIDO: new Image(),
  VS_SPRITES: { LAURA: {}, GUIDO: {} },
  BOMBA: new Image(), FUOCO: new Image(), SCARPA: new Image(), CAFFE: new Image(), CUORE: new Image(),
  MOSTRI: [], BOSSI: []
};

ASSETS.COVER.src = 'assets/copertina.png';
ASSETS.LAURA.src = 'assets/laura.png';
ASSETS.GUIDO.src = 'assets/guido.png';
ASSETS.MOV_LAURA.src = 'assets/mov-laura.png';
ASSETS.MOV_GUIDO.src = 'assets/mov-guido.png';

['red', 'yellow', 'blue', 'green'].forEach(color => {
  const lImg = new Image(); lImg.src = `assets/laura ${color}.png`;
  ASSETS.VS_SPRITES.LAURA[color] = lImg;
  const gImg = new Image(); gImg.src = `assets/guido ${color}.png`;
  ASSETS.VS_SPRITES.GUIDO[color] = gImg;
});

ASSETS.BOMBA.src = 'assets/bomba.png';
ASSETS.FUOCO.src = 'assets/fuoco.png';
ASSETS.SCARPA.src = 'assets/scarpa.png';
ASSETS.CAFFE.src = 'assets/caffe.png';
ASSETS.CUORE.src = 'assets/cuore.png';

for (let i = 1; i <= 5; i++) {
  const imgM = new Image(); imgM.src = `assets/mostro${i}.png`; ASSETS.MOSTRI[i] = imgM;
  const imgB = new Image(); imgB.src = `assets/boss${i}.png`; ASSETS.BOSSI[i] = imgB;
}

function drawCrispText(text, x, y, font, color, align = 'center', strokeColor = '#000000', strokeWidth = 3) {
  ctx.save();
  ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'middle';
  let rx = Math.round(x), ry = Math.round(y);
  if (strokeColor) { ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeWidth; ctx.strokeText(text, rx, ry); }
  ctx.fillStyle = color; ctx.fillText(text, rx, ry);
  ctx.restore();
}

function drawWrappedText(text, x, centerY, maxWidth, lineHeight, font, color, align = 'center') {
  ctx.save();
  ctx.font = font;
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  ctx.restore();

  const top = centerY - (lines.length - 1) * lineHeight / 2;
  lines.forEach((value, index) => drawCrispText(value, x, top + index * lineHeight, font, color, align, null));
}

function drawMenuText(text, x, y, font, color = menuColors.paper, align = 'center') {
  drawCrispText(text, x, y, font, color, align, null);
}

function drawMenuPanel(x, y, width, height, fill = menuColors.sheet, edge = menuColors.edge) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 4);
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawMenuSurface() {
  ctx.fillStyle = menuColors.ground;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = '#29404a50';
  for (let x = 24; x < CANVAS_W; x += 24) ctx.fillRect(x, 0, 1, CANVAS_H);
}

const ERAS_INFO = [
  { era: 1, name: "ERA 1: GLITCH .GIF", monster: "Glitch .GIF", boss: "MEGA GIF CORROTTO", colBase: "#ff007f", colTough: "#ffaa00", filterTough: "hue-rotate(60deg) saturate(200%)", storyEra: ["I vecchi raster animati sono impazziti!", "I file .GIF corrotti mutano nel server.", "Pulisci la cartella prima della consegna!"], storyBoss: ["Un Loop Infinito blocca il rendering!", "La bozza gigante resiste a 8 colpi.", "Patrolling lineare continuo ad alta stabilità!"] },
  { era: 2, name: "ERA 2: BUG 404", monster: "Bug 404", boss: "KERNEL PANIC 404", colBase: "#ff0033", colTough: "#aa00ff", filterTough: "hue-rotate(270deg) saturate(250%)", storyEra: ["I collegamenti dei layout si sono spezzati!", "I Bug 404 rimbalzano all'impazzata.", "Elimina le varianti viola corazzate!"], storyBoss: ["Kernel Panic! Schermata blu imminente.", "Spazza via i blocchi corrotti al suo passaggio!", "Supera ogni ostacolo per travolgerti!"] },
  { era: 3, name: "ERA 3: FONT MANCANTE", monster: "Font Mancante [?]", boss: "MUSEO TOFU SCOMPARSO", colBase: "#00f0ff", colTough: "#00ff66", filterTough: "hue-rotate(120deg) saturate(200%)", storyEra: ["I font del cliente sono scomparsi!", "Caratteri fantasma vagano tra i file.", "Elimina i Tofu verdi a doppio colpo!"], storyBoss: ["Il blocco Tofu vuoto e gigante è qui!", "Esegue scatti improvvisi e cariche rapide!", "Fallo saltare prima della stampa!"] },
  { era: 4, name: "ERA 4: RAM EATER", monster: "Ram Eater", boss: "SPINNING WHEEL OF DEATH", colBase: "#ffea00", colTough: "#ff0055", filterTough: "hue-rotate(300deg) saturate(220%)", storyEra: ["La RAM della workstation è al 99%!", "Le rotelline ti inseguono nel server.", "I Ram Eater rossi sono ultra-veloci!"], storyBoss: ["La Girandola congelante ti punta costantemente!", "Cerca la coordinata del grafico sul canvas.", "Non fermarti mai per non farti intrappolare!"] },
  { era: 5, name: "ERA 5: CRASH NON SALVATO", monster: "Crash Non Salvato", boss: "THE DEADLINE CRASH 00:00", colBase: "#00ff66", colTough: "#ff0000", filterTough: "hue-rotate(180deg) saturate(300%)", storyEra: ["Mancano pochi minuti alle 18:30!", "File non salvati corrono nel sistema.", "Cancella il caos pre-consegna!"], storyBoss: ["Il timer segna 00:00! Crash Finale Ultra!", "Velocità folle e inseguimento spietato.", "Sfrutta ogni Cuore del Tempo e salva lo studio!"] }
];

const CHARACTERS = {
  LAURA: { id: 'LAURA', name: "LAURA", role: "Senior Graphic Designer", perkBonusTitle: "BONUS: Controllo Multi-Gomma", perkBonusDesc: "2 Bombe Simultanee (Frequenza +)", perkMalusTitle: "MALUS: Raggio Contenuto", perkMalusDesc: "Potenza Esplosione Base (Liv. 1)", primary: "#00ffcc", wallCol: "#00aaff", portrait: ASSETS.LAURA, movImg: ASSETS.MOV_LAURA, speed: 2.2, baseBombs: 2, baseRange: 1, scoreMult: 1.0 },
  GUIDO: { id: 'GUIDO', name: "GUIDO", role: "Junior Graphic Designer", perkBonusTitle: "BONUS: Super Warp Brush", perkBonusDesc: "Esplosione Potenziata (Raggio Liv. 2)", perkMalusTitle: "MALUS: Singola Bozza", perkMalusDesc: "1 Sola Gomma Simultanea", primary: "#ffd700", wallCol: "#ffaa00", portrait: ASSETS.GUIDO, movImg: ASSETS.MOV_GUIDO, speed: 2.5, baseBombs: 1, baseRange: 2, scoreMult: 1.15 }
};

const charList = ['LAURA', 'GUIDO'];
let charSelectIndex = 0;
let displayedFighter = null;
let currentBoss = CHARACTERS.LAURA;
let storyScoreSubmission = null;
let storyScoreEvent = null;
let storyScoreQueue = Promise.resolve();

function changeStoryCharacter(direction) {
  charSelectIndex = (charSelectIndex + direction + charList.length) % charList.length;
}

function updateFighterPicker() {
  const visible = state === 'CHAR_SELECT';
  if (fighterPicker.hidden === visible) fighterPicker.hidden = !visible;
  if (!visible) return;
  const character = CHARACTERS[charList[charSelectIndex]];
  if (displayedFighter === character.id) return;
  displayedFighter = character.id;
  fighterPicker.style.setProperty('--fb-character', character.id === 'LAURA' ? menuColors.cyan : menuColors.gold);
  fighterImage.src = character.portrait.src;
  fighterName.textContent = character.name;
  fighterRole.textContent = character.role;
  fighterBonus.textContent = character.perkBonusTitle;
  fighterBonusDetail.textContent = character.perkBonusDesc;
  fighterMalus.textContent = character.perkMalusTitle;
  fighterMalusDetail.textContent = character.perkMalusDesc;
}

document.getElementById('file-picker-prev').onclick = () => {
  getAC();
  changeStoryCharacter(-1);
  updateFighterPicker();
};
document.getElementById('file-picker-next').onclick = () => {
  getAC();
  changeStoryCharacter(1);
  updateFighterPicker();
};
document.getElementById('file-picker-play').onclick = () => {
  advanceMenuState();
  updateFighterPicker();
};

const FILE_BLOCK_TYPES = [
  { key: 'JPG', label: '.JPG', hp: 1, bg: '#1c2838', border: '#2a6090', textCol: '#88c0ff', pts: 20, dropChance: 0.18 },
  { key: 'PNG', label: '.PNG', hp: 1, bg: '#103028', border: '#108050', textCol: '#00ffaa', pts: 30, dropChance: 0.22 },
  { key: 'PSD', label: '.PSD', hp: 2, bg: '#141848', border: '#0055ff', textCol: '#3388ff', pts: 60, dropChance: 0.35 },
  { key: 'AI',  label: '.AI',  hp: 2, bg: '#381800', border: '#ff8800', textCol: '#ffaa00', pts: 80, dropChance: 0.40 },
  { key: 'PDF', label: '.PDF', hp: 3, bg: '#380008', border: '#ff0044', textCol: '#ff5577', pts: 120, dropChance: 0.55 }
];

const STORY_GAME = 'file-bomber';
let saveStoryMessage = '';
let storySave = null;
let storySaveVersion;
let storyLoaded = false;
let storySaveOwnerId = null;
let storyRun = null;
let storyLoadRequest = null;
let storySaveQueue = Promise.resolve();
let storyNavigationPending = false;
let storyResetPendingOwnerId = null;
let storyMenuMessage = '';
let storyWithoutSave = false;

function getStorySave() {
  const activeId = ArcadeApi.getUser()?.id;
  if (activeId !== storySaveOwnerId || storyResetPendingOwnerId === storySaveOwnerId) return null;
  return storySave;
}

function validateStorySave(saved) {
  if (!Number.isInteger(saved?.level) || saved.level < 1 || saved.level > 50 ||
      !Number.isFinite(saved.score) || !Number.isInteger(saved.lives) || saved.lives <= 0 ||
      !['LAURA', 'GUIDO'].includes(saved.currentBoss) ||
      !['maxBombs', 'bombRange', 'speed'].every(key => Number.isFinite(saved.playerStats?.[key]))) return null;
  if (saved.board) {
    const { map, blockData, player, bombs, explosions, powerups, enemies } = saved.board;
    const gridHasSize = grid => Array.isArray(grid) && grid.length === ROWS &&
      grid.every(row => Array.isArray(row) && row.length === COLS);
    if (!gridHasSize(map) || !gridHasSize(blockData) ||
        ![bombs, explosions, powerups, enemies].every(Array.isArray) ||
        !Number.isFinite(player?.x) || !Number.isFinite(player?.y)) return null;
  }
  return saved;
}

function closedStoryKey(ownerId) {
  return `arcade-file-bomber-closed-story:${ownerId}`;
}

function getClosedStoryVersion(ownerId) {
  try { return localStorage.getItem(closedStoryKey(ownerId)); }
  catch { return null; }
}

function rememberClosedStory(ownerId, version) {
  if (typeof version !== 'string') return;
  try { localStorage.setItem(closedStoryKey(ownerId), version); }
  catch { /* The in-memory reset still works when storage is unavailable. */ }
}

function forgetClosedStory(ownerId, version) {
  if (typeof version !== 'string' || getClosedStoryVersion(ownerId) !== version) return;
  try { localStorage.removeItem(closedStoryKey(ownerId)); }
  catch { /* This marker only applies to the matching version. */ }
}

async function fetchStorySave(ownerId) {
  const identity = { game: STORY_GAME, expectedUserId: ownerId };
  const loaded = await ArcadeApi.request('story-load', identity);
  const closedVersion = getClosedStoryVersion(ownerId);
  if (closedVersion === null || loaded.version === undefined) return loaded;
  if (loaded.version !== closedVersion) {
    forgetClosedStory(ownerId, closedVersion);
    return loaded;
  }
  try {
    const { cleared } = await ArcadeApi.request('story-clear', { ...identity, expectedVersion: closedVersion });
    if (cleared === false) {
      forgetClosedStory(ownerId, closedVersion);
      return ArcadeApi.request('story-load', identity);
    }
    if (cleared === true) {
      forgetClosedStory(ownerId, closedVersion);
      return { save: null, version: null };
    }
  } catch (error) {
    console.warn('Ripristino Storia non riuscito:', error);
  }
  return { save: null, version: closedVersion, resetPending: true };
}

function loadStoryProgress() {
  const activeId = ArcadeApi.getUser()?.id;
  if (storyLoaded && activeId === storySaveOwnerId) return Promise.resolve(true);
  storyLoadRequest ??= ArcadeApi.getSession()
    .then(async user => {
      if (!user?.id) throw new Error('Sessione non disponibile.');
      const { save, version, resetPending } = await fetchStorySave(user.id);
      if (ArcadeApi.getUser()?.id !== user.id) throw new Error('La sessione è cambiata.');
      storySaveOwnerId = user.id;
      storySave = validateStorySave(save);
      storySaveVersion = version;
      storyLoaded = !resetPending;
      storyMenuMessage = resetPending ? 'SALVATAGGIO NON DISPONIBILE · RIPROVA' : '';
      return storyLoaded;
    }).catch(error => {
      storyMenuMessage = 'SALVATAGGIO NON DISPONIBILE · RIPROVA';
      console.warn('Caricamento Storia non riuscito:', error);
      return false;
    }).finally(() => { storyLoadRequest = null; });
  return storyLoadRequest;
}

function writeStorySave(action, expectedUserId, { save, run, expectedVersion } = {}) {
  if (!expectedUserId) return Promise.resolve(false);
  storySaveQueue = storySaveQueue.then(async () => {
    const payload = { game: STORY_GAME, expectedUserId };
    const clearsStory = action === 'story-clear';
    const versionToClear = clearsStory && run ? run.version : expectedVersion;
    if (clearsStory && versionToClear !== undefined) payload.expectedVersion = versionToClear;
    if (clearsStory && run) rememberClosedStory(expectedUserId, versionToClear);
    else if (save) payload.save = save;
    let result;
    try {
      result = await ArcadeApi.request(action, payload);
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      result = await ArcadeApi.request(action, payload);
    }
    if (clearsStory) {
      if (run) forgetClosedStory(expectedUserId, versionToClear);
      if (result?.cleared === false) {
        if (expectedUserId === storySaveOwnerId && storySaveVersion === versionToClear) {
          storyLoaded = false;
          storySave = null;
        }
        return Boolean(run);
      }
    } else if (run) run.version = result?.version;
    if (expectedUserId === storySaveOwnerId) {
      storySave = save ?? null;
      storySaveVersion = result?.cleared === true ? null : result?.version;
    }
    return true;
  }).catch(error => {
    console.warn('Salvataggio Storia non riuscito:', error);
    return false;
  });
  return storySaveQueue;
}

function saveStoryProgress() {
  if (gameMode !== 'story' || !storyRun || storyWithoutSave || lives <= 0 || level > 50 || !map.length) return Promise.resolve(false);
  const save = structuredClone({
    level, score, lives, currentBoss: currentBoss.id,
    playerStats: { maxBombs: player.maxBombs, bombRange: player.bombRange, speed: player.speed },
    currentEraIndex,
    board: {
      state: state === 'ERA_INTRO' ? 'ERA_INTRO' : 'playing',
      player, map, blockData, bombs, explosions, powerups, enemies, storyBlocksWithoutDrop
    }
  });
  return writeStorySave('story-save', storyRun.ownerId, { save, run: storyRun });
}

function hasActiveStory() {
  return gameMode === 'story' && ['playing', 'PAUSE', 'ERA_INTRO'].includes(state);
}

function canSaveStory() {
  return hasActiveStory() && !storyWithoutSave;
}

async function waitForStoryService(request, timeout = 2500) {
  let timer;
  try {
    return await Promise.race([request, new Promise(resolve => { timer = setTimeout(() => resolve(null), timeout); })]);
  } finally {
    clearTimeout(timer);
  }
}

async function prepareToLeaveStory() {
  storyNavigationPending = true;
  if (state === 'playing') { resetMovement(); state = 'PAUSE'; }
  try {
    if (canSaveStory()) {
      saveStoryMessage = 'SALVATAGGIO…';
      const saved = await waitForStoryService(saveStoryProgress());
      if (saved !== true) {
        saveStoryMessage = saved === false ? 'SALVATAGGIO NON RIUSCITO' : 'SALVATAGGIO NON CONFERMATO';
        const prompt = saved === false ? 'Il salvataggio non è riuscito. Vuoi uscire senza salvare?'
          : 'Il salvataggio è ancora in corso. Vuoi uscire comunque?';
        if (!window.confirm(prompt)) return false;
      }
    }
    return await confirmScoreSubmission({ countGame: false });
  } finally {
    storyNavigationPending = false;
  }
}

async function saveFromPause() {
  if (!canSaveStory()) return;
  saveStoryMessage = 'SALVATAGGIO…';
  saveStoryMessage = await saveStoryProgress() ? 'PARTITA SALVATA ✓' : 'SALVATAGGIO NON RIUSCITO';
}

function resetMovement() {
  Object.keys(keys).forEach(code => { keys[code] = false; });
  resetJoy();
}

async function deleteStorySave(run = storyRun) {
  if (!run) return false;
  const { ownerId, version } = run;
  rememberClosedStory(ownerId, version);
  storyResetPendingOwnerId = ownerId;
  if (!(await writeStorySave('story-clear', ownerId, { run }))) return false;
  if (storyResetPendingOwnerId === ownerId) storyResetPendingOwnerId = null;
  return true;
}

function getModeMenuOptions() {
  const options = getStorySave()
    ? [{ action: 'continue', label: 'CONTINUA', color: '#00ffcc' }, { action: 'new', label: 'NUOVA PARTITA', color: '#ffea00' }]
    : [{ action: 'new', label: 'GIOCA IN SINGOLO', color: '#ffea00' }];
  options.push({ action: 'vs', label: 'GIOCA CON AMICI', color: '#ff0055' });
  return options;
}

async function startNewStoryFlow() {
  storyNavigationPending = true;
  try {
    storyMenuMessage = 'CONTROLLO SALVATAGGIO…';
    let withoutSave = (await waitForStoryService(loadStoryProgress())) !== true;
    if (!withoutSave) {
      if (getStorySave() && !window.confirm('Vuoi iniziare una nuova storia? Il salvataggio attuale verrà cancellato.')) return;
      if (storyResetPendingOwnerId === storySaveOwnerId && storyRun?.ownerId === storySaveOwnerId) {
        withoutSave = (await waitForStoryService(deleteStorySave())) !== true;
      } else if (storySave) {
        const request = writeStorySave('story-clear', storySaveOwnerId, { expectedVersion: storySaveVersion });
        withoutSave = (await waitForStoryService(request)) !== true;
      }
    }
    if (withoutSave) {
      storyMenuMessage = 'SALVATAGGIO NON DISPONIBILE';
      if (!window.confirm('Il salvataggio non è disponibile. Vuoi iniziare una partita senza salvataggio?')) return;
    }
    storyWithoutSave = withoutSave;
    storyRun = withoutSave ? null : { ownerId: storySaveOwnerId, version: storySaveVersion };
    storyMenuMessage = '';
    gameMode = 'story'; state = 'STORY';
  } finally {
    storyNavigationPending = false;
  }
}

function continueStory() {
  const saved = structuredClone(getStorySave());
  if (!saved) { modeMenuIndex = 0; return; }
  gameMode = 'story'; currentBoss = CHARACTERS[saved.currentBoss]; storyWithoutSave = false;
  storyRun = { ownerId: storySaveOwnerId, version: storySaveVersion };
  storyScoreSubmission = null; storyScoreEvent = null;
  charSelectIndex = charList.indexOf(saved.currentBoss);
  level = saved.level; score = saved.score; lives = saved.lives;
  currentEraIndex = Math.min(5, Math.floor((level - 1) / 10) + 1);
  if (saved.board) {
    ({ player, map, blockData, bombs, explosions, powerups, enemies, storyBlocksWithoutDrop } = saved.board);
    enemies.forEach((enemy, index) => { enemy.id ??= index; });
  } else {
    loadLevel({ skipStorySave: true });
    Object.assign(player, saved.playerStats);
  }
  resetMovement();
  storyHint = 'PARTITA RIPRESA'; storyHintTicks = 120;
  canvas.style.borderColor = currentBoss.primary;
  state = !saved.board || saved.board.state === 'ERA_INTRO' ? 'ERA_INTRO' : 'playing';
}

async function saveStoryAndExit() {
  if (storyNavigationPending || !(await prepareToLeaveStory())) return;
  bombs = []; explosions = []; powerups = []; enemies = [];
  modeMenuIndex = 0; state = 'MODE_SELECT';
}

// MULTIPLAYER VS CONFIGURATION
const VS_SLOTS = [
  { color: 'red', label: 'P1 ROSSO', corner: 'ALTO SX', gx: 1, gy: 1, hex: '#ff3344' },
  { color: 'yellow', label: 'P2 GIALLO', corner: 'BASSO DX', gx: COLS - 2, gy: ROWS - 2, hex: '#ffea00' },
  { color: 'blue', label: 'P3 BLU', corner: 'ALTO DX', gx: COLS - 2, gy: 1, hex: '#3399ff' },
  { color: 'green', label: 'P4 VERDE', corner: 'BASSO SX', gx: 1, gy: ROWS - 2, hex: '#20dd77' }
];

const VS_ROUNDS_OPTIONS = [
  { label: '2 VITTORIE', target: 2 },
  { label: '3 VITTORIE', target: 3 },
  { label: '6 VITTORIE', target: 6 }
];
let vsRoundsIndex = 0;
let vsScores = {};
let vsCurrentRound = 1;

const VS_MENU_STATES = ['MODE_SELECT', 'VS_MENU', 'VS_JOIN', 'VS_LOBBY', 'VS_WINNER'];
let gameMode = 'story', modeMenuIndex = 0, vsMenuIndex = 0, vsCharacterIndex = 0;
let vsRoomCode = '', vsSocket = null, vsClientId = null, vsLastSequence = 0;
let vsIsHost = false, vsPlayers = {}, vsLocalSlot = null, vsWinnerId = null;
let vsStatusMessage = '', vsLastMoveBroadcast = 0, vsJoinTimeout = null;
let vsRoundTimer = null, vsRoundFinished = false;
let vsHostCollisions = false;
const vsExplodedBombIds = new Set();

function getArcadeUsername() {
  return ArcadeApi.getUser()?.username || '';
}

function getVSCharacterKey() { return charList[vsCharacterIndex] || 'LAURA'; }

function setVSStatus(message) {
  vsStatusMessage = message;
  vsStatus.textContent = message;
  vsJoinFeedback.textContent = message;
}

function showVSRoomInput(show, focus = show) {
  vsJoinForm.hidden = !show;
  btnVSJoin.disabled = false;
  if (show) {
    vsRoomInput.value = vsRoomCode;
    if (focus) vsRoomInput.focus();
  } else vsRoomInput.blur();
}

function leaveVSRoom() {
  clearTimeout(vsJoinTimeout); vsJoinTimeout = null; showVSRoomInput(false);
  clearTimeout(vsRoundTimer); vsRoundTimer = null; vsRoundFinished = false;
  const socket = vsSocket;
  vsSocket = null; vsRoomCode = ''; vsClientId = null; vsIsHost = false;
  vsHostCollisions = false;
  vsPlayers = {}; vsLocalSlot = null; vsWinnerId = null; setVSStatus('');
  vsScores = {}; vsCurrentRound = 1; vsLastSequence = 0;
  socket?.close();
}

function sendVSEvent(event, payload = {}) {
  if (vsSocket?.readyState !== WebSocket.OPEN) return;
  if (event === 'player_move' && vsSocket.bufferedAmount > 8192) return;
  vsSocket.send(JSON.stringify({ type: 'event', event, round: vsCurrentRound, payload }));
}

function makeVSPlayer(id, slotIndex, character, username) {
  const slot = VS_SLOTS[slotIndex];
  return {
    id, slotIndex, username, character, color: slot.color,
    x: slot.gx * CELL_SIZE + CELL_SIZE / 2, y: slot.gy * CELL_SIZE + CELL_SIZE / 2,
    facingLeft: slotIndex === 1 || slotIndex === 2, moving: false, alive: true, ready: false
  };
}

function syncVSLocalPlayerFromRoster() {
  const local = vsPlayers[vsClientId]; if (!local) return;
  vsLocalSlot = local.slotIndex;
  const character = CHARACTERS[local.character] || CHARACTERS.LAURA;
  player.x = local.x; player.y = local.y; player.speed = character.speed;
  player.maxBombs = character.baseBombs; player.bombRange = character.baseRange;
  player.facingLeft = local.facingLeft; player.invTimer = 90;
}

function applyVSRoster(players) {
  vsPlayers = Object.fromEntries(players.map(({ id, slotIndex, character, username, ready }) => [
    id, { ...makeVSPlayer(id, slotIndex, character, username), ready }
  ]));
}

function handleVSEvent(event, payload) {
  if (!payload) return;
  if (event === 'game_start') {
    if (state === 'VS_LOBBY' || (state === 'VS_PLAYING' && payload.round > vsCurrentRound)) applyVSGameStart(payload);
    return;
  }
  if (payload.senderId === vsClientId || payload.round !== vsCurrentRound || state !== 'VS_PLAYING') return;
  if (event === 'player_move') {
    const remote = vsPlayers[payload.senderId];
    if (remote?.alive) { remote.x = Number(payload.x); remote.y = Number(payload.y); remote.facingLeft = !!payload.facingLeft; remote.moving = !!payload.moving; }
  } else if (event === 'bomb_request') acceptVSBombRequest(payload);
  else if (event === 'place_bomb') applyVSBombPlacement(payload);
  else if (event === 'bomb_explode') explodeVSBomb(payload);
  else if (event === 'powerup_taken') applyVSPowerup(payload);
  else if (event === 'player_hit' && (vsHostCollisions || payload.senderId === payload.playerId)) eliminateVSPlayer(payload.playerId);
  else if (event === 'round_over') handleVSRoundOver(payload);
  else if (event === 'winner') finishVSGame(payload.winnerId || null, payload.vsScores);
}

function connectVSRoom(code, host) {
  leaveVSRoom();
  vsRoomCode = code;
  if (!host) {
    showVSRoomInput(true, false);
    btnVSJoin.disabled = true;
  }
  setVSStatus('Connessione…');
  function fail(message, retryJoin = false) {
    leaveVSRoom();
    state = retryJoin ? 'VS_JOIN' : 'VS_MENU';
    setVSStatus(message);
    if (retryJoin) { vsRoomCode = code; showVSRoomInput(true); }
  }

  let socket;
  try {
    const url = new URL(location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = document.querySelector('meta[name="arcade-ws-path"]')?.content || '/arcade-ws';
    socket = new WebSocket(url);
  } catch (_) {
    fail('Connessione non disponibile.', !host);
    return;
  }
  vsSocket = socket;
  const disconnect = () => {
    if (vsSocket !== socket) return;
    if (state === 'VS_WINNER') { vsSocket = null; return; }
    fail('Connessione interrotta. Riprova.', !host && !vsClientId);
  };
  vsJoinTimeout = setTimeout(disconnect, 8000);
  socket.addEventListener('open', () => {
    if (vsSocket !== socket) return;
    socket.send(JSON.stringify({
      type: host ? 'create' : 'join', code, roundsIndex: vsRoundsIndex,
      username: getArcadeUsername(), character: getVSCharacterKey(), hostCollisions: true
    }));
  });
  socket.addEventListener('close', disconnect);
  socket.addEventListener('message', ({ data }) => {
    if (vsSocket !== socket) return;
    const { type, sequence, ...message } = JSON.parse(data);
    if (sequence !== undefined) {
      if (sequence <= vsLastSequence) return;
      vsLastSequence = sequence;
    }
    if (type === 'joined') {
      vsClientId = message.id; vsRoomCode = message.code;
      vsIsHost = vsClientId === message.hostId;
    } else if (type === 'room') {
      const { players, roundsIndex } = message.room;
      const entering = state !== 'VS_LOBBY';
      clearTimeout(vsJoinTimeout); vsJoinTimeout = null;
      applyVSRoster(players); vsRoundsIndex = roundsIndex;
      syncVSLocalPlayerFromRoster();
      showVSRoomInput(false); state = 'VS_LOBBY';
      if (entering) setVSStatus(host ? `Stanza creata. Codice: ${vsRoomCode}` : 'Connesso.');
    } else if (type === 'event') {
      handleVSEvent(message.event, message.payload);
    } else if (type === 'left') {
      removeVSPlayer(message.playerId);
    } else if (type === 'closed') {
      if (state !== 'VS_WINNER') fail('Chi ospitava è uscito.');
    } else if (type === 'error') {
      const statuses = {
        room_not_found: 'Stanza non trovata.',
        room_full: 'Stanza piena.',
        in_progress: 'PARTITA GIÀ IN CORSO',
        start_not_ready: 'Aspetta che tutti siano pronti.'
      };
      if (vsClientId) setVSStatus(statuses[message.code] || 'Connessione non disponibile.');
      else fail(statuses[message.code] || 'Connessione non disponibile.', !host);
    }
  });
}

function removeVSPlayer(clientId) {
  if (!vsPlayers[clientId] || clientId === vsClientId) return;
  delete vsPlayers[clientId];
  if (state === 'VS_PLAYING' && !vsHostCollisions) checkVSWinner();
}

function createVSRoom() { connectVSRoom('', true); }
function joinVSRoom() {
  if (btnVSJoin.disabled) return;
  const code = vsRoomInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 4) { setVSStatus('Inserisci 4 caratteri.'); return; }
  connectVSRoom(code, false);
}

function toggleVSReady() {
  const local = vsPlayers[vsClientId]; if (!local) return;
  local.character = getVSCharacterKey(); local.ready = !local.ready;
  syncVSLocalPlayerFromRoster();
  sendVSEvent('player_ready', { character: local.character, ready: local.ready });
}

function changeVSCharacter(index) {
  if (index === vsCharacterIndex) return;
  const local = vsPlayers[vsClientId];
  if (!local) return;
  vsCharacterIndex = index;
  local.character = getVSCharacterKey(); local.ready = false;
  sendVSEvent('player_ready', { character: local.character, ready: false });
}

function generateVSMap(seed) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const nextMap = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  const nextBlocks = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const isVSSafe = (r, c) => ((r <= 2 && c <= 2) || (r <= 2 && c >= COLS - 3) || (r >= ROWS - 3 && c <= 2) || (r >= ROWS - 3 && c >= COLS - 3));

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 || (r % 2 === 0 && c % 2 === 0)) {
        nextMap[r][c] = 1;
      } else if (isVSSafe(r, c)) {
        nextMap[r][c] = 0;
      } else if (random() < 0.55) {
        const type = FILE_BLOCK_TYPES[Math.floor(random() * FILE_BLOCK_TYPES.length)];
        nextMap[r][c] = 2;
        // In multiplayer tutti i blocchi esplodono con 1 colpo
        nextBlocks[r][c] = { ...type, hp: 1, currentHp: 1 };
      }
    }
  }
  return { map: nextMap, blockData: nextBlocks };
}

function startVSMatch() {
  if (!vsIsHost || state !== 'VS_LOBBY') return;
  const roster = Object.values(vsPlayers);
  if (roster.length < 2 || roster.some(item => !item.ready)) {
    setVSStatus(roster.length < 2 ? 'Servono almeno 2 giocatori.' : 'Aspetta che tutti siano pronti.');
    return;
  }
  sendVSEvent('game_start');
}

function startNextVSRound() {
  if (!vsIsHost || state !== 'VS_PLAYING' || !vsRoundFinished) return;
  if (Object.keys(vsPlayers).length < 2) {
    endVSMatch(Object.keys(vsPlayers)[0] || null);
    return;
  }
  sendVSEvent('game_start');
}

function applyVSGameStart({ players, roundsIndex, round, vsScores: scores, seed, hostCollisions }) {
  clearTimeout(vsRoundTimer); vsRoundTimer = null; vsRoundFinished = false; setVSStatus('');
  vsHostCollisions = hostCollisions === true;
  gameMode = 'vs'; vsRoundsIndex = roundsIndex; vsCurrentRound = round; vsScores = scores;
  ({ map, blockData } = generateVSMap(seed));
  bombs = []; explosions = []; powerups = []; enemies = []; vsWinnerId = null;
  vsExplodedBombIds.clear();

  applyVSRoster(players);
  Object.values(vsPlayers).forEach(p => {
    const character = CHARACTERS[p.character] || CHARACTERS.LAURA;
    p.maxBombs = character.baseBombs; p.bombRange = character.baseRange;
  });
  syncVSLocalPlayerFromRoster(); state = 'VS_PLAYING';
}

function applyVSBombPlacement({ bombId, ownerId, gx, gy, range }) {
  if (vsRoundFinished || !bombId || vsExplodedBombIds.has(bombId) || bombs.some(bomb => bomb.id === bombId)) return;
  bombs.push({ id: bombId, ownerId, gx, gy, timer: 130, range, exploded: false });
  if (ownerId === vsClientId) playSound('bomb');
}

function acceptVSBombRequest({ bombId, senderId, gx, gy }) {
  const owner = vsPlayers[senderId];
  if (!vsIsHost || vsRoundFinished || !owner?.alive || !bombId || vsExplodedBombIds.has(bombId) ||
      !Number.isInteger(gx) || !Number.isInteger(gy) || map[gy]?.[gx] !== 0) return;
  const active = bombs.filter(bomb => !bomb.exploded);
  if (active.some(bomb => bomb.id === bombId || (bomb.gx === gx && bomb.gy === gy)) ||
      active.filter(bomb => bomb.ownerId === senderId).length >= owner.maxBombs) return;
  const placement = { bombId, ownerId: senderId, gx, gy, range: owner.bombRange };
  applyVSBombPlacement(placement);
  sendVSEvent('place_bomb', placement);
}

function placeVSBomb() {
  const local = vsPlayers[vsClientId]; if (state !== 'VS_PLAYING' || vsRoundFinished || !local?.alive) return;
  const gx = Math.floor(player.x / CELL_SIZE), gy = Math.floor(player.y / CELL_SIZE);
  const owned = bombs.filter(b => b.ownerId === vsClientId && !b.exploded).length;
  if (owned >= player.maxBombs || bombs.some(b => b.gx === gx && b.gy === gy && !b.exploded)) return;
  const bombId = `${vsClientId}-${Date.now()}-${Math.random()}`;
  const request = { bombId, gx, gy };
  if (vsIsHost) acceptVSBombRequest({ ...request, senderId: vsClientId });
  else sendVSEvent('bomb_request', request);
}

function computeVSExplosionCells(bomb) {
  const cells = [{ gx: bomb.gx, gy: bomb.gy }];
  const directions = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  directions.forEach(([dx, dy]) => {
    for (let step = 1; step <= bomb.range; step++) {
      const gx = bomb.gx + dx * step, gy = bomb.gy + dy * step;
      if (gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS || map[gy][gx] === 1) break;
      cells.push({ gx, gy });
      if (map[gy][gx] === 2) break;
    }
  });
  return cells;
}

function rollVSBombDrops(cells) {
  return cells.flatMap(({ gx, gy }) => {
    const block = blockData[gy]?.[gx];
    if (!block || Math.random() >= block.dropChance) return [];
    const roll = Math.random();
    const type = roll < 0.35 ? 'BOMB_UP' : roll < 0.7 ? 'FIRE_UP' : 'SPEED_UP';
    return [{ gx, gy, type }];
  });
}

function explodeVSBomb({ bombId, ownerId, cells, drops = [] }) {
  if (vsRoundFinished || !bombId || vsExplodedBombIds.has(bombId) || !Array.isArray(cells)) return;
  vsExplodedBombIds.add(bombId);
  const bomb = bombs.find(i => i.id === bombId);
  if (bomb) bomb.exploded = true;
  cells.forEach(c => {
    if (map[c.gy]?.[c.gx] === 2) {
      map[c.gy][c.gx] = 0; blockData[c.gy][c.gx] = null;
    }
  });
  powerups.push(...drops);
  explosions.push({ cells, timer: 20, ownerId });
  playSound('explode'); triggerShake(8, 4);
}

function applyVSFlameDamage() {
  if (player.invTimer > 0 || !explosions.length || (vsHostCollisions && !vsIsHost)) return;
  const targets = vsHostCollisions ? Object.values(vsPlayers) : [vsPlayers[vsClientId]];
  for (const target of targets) {
    if (!target?.alive) continue;
    const gx = Math.floor(target.x / CELL_SIZE), gy = Math.floor(target.y / CELL_SIZE);
    const flame = explosions.find(ex => ex.timer > 0 && ex.cells.some(cell => cell.gx === gx && cell.gy === gy));
    if (!flame) continue;
    sendVSEvent('player_hit', { playerId: target.id, attackerId: flame.ownerId });
    eliminateVSPlayer(target.id);
  }
}

function eliminateVSPlayer(playerId) {
  const target = vsPlayers[playerId]; if (!target || !target.alive) return;
  target.alive = false;
  if (playerId === vsClientId) playSound('fail');
  if (!vsHostCollisions) checkVSWinner();
}

function checkVSWinner() {
  if (!vsIsHost || state !== 'VS_PLAYING' || vsRoundFinished || vsRoundTimer !== null) return;
  if (Object.values(vsPlayers).filter(player => player.alive).length > 1) return;
  if (vsHostCollisions) settleVSRound();
  else vsRoundTimer = setTimeout(settleVSRound, 350); // Compatibilità con il relay precedente.
}

function settleVSRound() {
  vsRoundTimer = null;
  if (!vsIsHost || state !== 'VS_PLAYING' || vsRoundFinished) return;
  const roster = Object.values(vsPlayers);
  if (roster.length < 2) { endVSMatch(roster[0]?.id || null); return; }
  const alive = roster.filter(player => player.alive);
  if (alive.length > 1) return;
  const roundWinnerId = alive[0]?.id || null;
  if (roundWinnerId) {
    vsScores[roundWinnerId] = (vsScores[roundWinnerId] || 0) + 1;
    if (vsScores[roundWinnerId] >= VS_ROUNDS_OPTIONS[vsRoundsIndex].target) { endVSMatch(roundWinnerId); return; }
  }
  const payload = { roundWinnerId, vsScores };
  sendVSEvent('round_over', payload);
  handleVSRoundOver(payload);
  vsRoundTimer = setTimeout(startNextVSRound, 2000);
}

function handleVSRoundOver(payload) {
  vsRoundFinished = true;
  if (payload.vsScores) vsScores = payload.vsScores;
  setVSStatus(payload.roundWinnerId ? `Round: ${vsPlayers[payload.roundWinnerId]?.username || 'vittoria'}` : 'Round in pareggio.');
  playSound('powerup');
}

function endVSMatch(winnerId) {
  sendVSEvent('winner', { winnerId, vsScores });
  finishVSGame(winnerId, vsScores);
}

function finishVSGame(winnerId, scores = vsScores) {
  if (state === 'VS_WINNER') return;
  clearTimeout(vsRoundTimer); vsRoundTimer = null; vsRoundFinished = true;
  vsScores = scores; vsWinnerId = winnerId; state = 'VS_WINNER';
  ArcadeGameShell.showEndActions({
    retryLabel: 'TORNA AL MENU',
    onRetry: () => { leaveVSRoom(); gameMode = 'story'; state = 'COVER'; },
    onExit: exitGame
  });
}

function updateVSPlayer() {
  const local = vsPlayers[vsClientId]; if (!local?.alive) return;
  updatePlayer();
  local.x = player.x; local.y = player.y; local.facingLeft = player.facingLeft; local.moving = player.isMoving;
  const now = performance.now();
  if (now - vsLastMoveBroadcast > 50) {
    vsLastMoveBroadcast = now;
    sendVSEvent('player_move', { x: player.x, y: player.y, facingLeft: player.facingLeft, moving: player.isMoving });
  }
}

function updateVSGame() {
  if (vsRoundFinished) return;
  updateVSPlayer();
  bombs.forEach(bomb => {
    if (!bomb.exploded) {
      bomb.timer = Math.max(0, bomb.timer - 1);
      if (vsIsHost && bomb.timer === 0) {
        const cells = computeVSExplosionCells(bomb);
        const drops = rollVSBombDrops(cells);
        const explosion = { bombId: bomb.id, ownerId: bomb.ownerId, cells, drops };
        sendVSEvent('bomb_explode', explosion);
        explodeVSBomb(explosion);
      }
    }
  });
  bombs = bombs.filter(b => !b.exploded);
  applyVSFlameDamage();
  if (vsHostCollisions) checkVSWinner();
  if (vsRoundFinished) return;
  explosions.forEach(ex => ex.timer--);
  explosions = explosions.filter(ex => ex.timer > 0);

  if (!vsIsHost) return;
  Object.values(vsPlayers).forEach(p => {
    if (!p.alive) return;
    const pgx = Math.floor(p.x / CELL_SIZE), pgy = Math.floor(p.y / CELL_SIZE);
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pw = powerups[i];
      if (pw && pw.gx === pgx && pw.gy === pgy) {
        const pickup = { gx: pw.gx, gy: pw.gy, playerId: p.id };
        sendVSEvent('powerup_taken', pickup);
        applyVSPowerup(pickup);
      }
    }
  });
}

function applyVSPowerup({ gx, gy, playerId }) {
  const index = powerups.findIndex(powerup => powerup.gx === gx && powerup.gy === gy);
  if (index < 0) return;
  const [picked] = powerups.splice(index, 1);
  const receiver = vsPlayers[playerId];
  if (!receiver) return;
  if (picked.type === 'BOMB_UP') receiver.maxBombs++;
  else if (picked.type === 'FIRE_UP') receiver.bombRange++;
  if (playerId !== vsClientId) return;
  playSound('powerup');
  player.maxBombs = receiver.maxBombs; player.bombRange = receiver.bombRange;
  if (picked.type === 'SPEED_UP') player.speed += 0.35;
}

function saveScore(finalScore, { countGame = true } = {}) {
  const storyCompleted = gameMode === 'story' && state === 'VICTORY';
  if (finalScore <= 0 && !storyCompleted) return storyScoreQueue;
  hiScore = Math.max(hiScore, finalScore);
  if (storyScoreEvent?.finalScore === finalScore && storyScoreEvent.countGame === countGame && storyScoreEvent.storyCompleted === storyCompleted) {
    if (storyScoreSubmission) return storyScoreSubmission;
  } else {
    storyScoreEvent = { finalScore, countGame, storyCompleted, eventId: ArcadeApi.createEventId() };
  }
  const { eventId } = storyScoreEvent;
  const submission = storyScoreQueue.then(() => ArcadeScoreManager.saveGameScore({
    gameKey: 'cyberRun', score: finalScore, countGame, storyCompleted, eventId
  }));
  storyScoreSubmission = submission;
  storyScoreQueue = submission.catch(error => {
    if (storyScoreSubmission === submission) storyScoreSubmission = null;
    console.warn('Salvataggio punti non riuscito:', error);
  });
  return submission;
}

async function confirmScoreSubmission(options) {
  try {
    const submitted = await waitForStoryService(saveScore(score, options).then(() => true), 3500);
    return submitted === true || window.confirm('L’invio del punteggio è ancora in corso. Vuoi continuare comunque?');
  } catch (_) {
    return window.confirm('Non è stato possibile conservare il punteggio. Vuoi continuare comunque?');
  }
}

async function exitGame() {
  if (gameMode === 'vs') await leaveVSRoom();
  if (state === 'VICTORY' || state === 'gameover') {
    if (!(await confirmScoreSubmission())) throw new Error('Invio punteggio non riuscito.');
    await ensureStoryReset();
  }
  ArcadeGameShell.navigateToHub();
}

async function ensureStoryReset() {
  if (!storyRun || storyResetPendingOwnerId !== storyRun.ownerId || storyWithoutSave) return;
  const pending = await waitForStoryService(storySaveQueue);
  if (storyResetPendingOwnerId !== storyRun.ownerId) return;
  if (pending === false && await waitForStoryService(deleteStorySave())) return;
  if (!window.confirm('Il salvataggio precedente non è stato chiuso. Vuoi continuare comunque?')) {
    throw new Error('Impossibile chiudere il salvataggio della partita.');
  }
  storyWithoutSave = true;
}

let state = 'COVER', score = 0, hiScore = 0;
let lives = 3, level = 1, currentEraIndex = 1, frame = 0, animTimer = 0;
let storyHint = '', storyHintTicks = 0;
let moveUp = false, moveDown = false, moveLeft = false, moveRight = false, joyActive = false;
let shakeTime = 0, shakeMag = 0;

function triggerShake(time = 10, mag = 4) { shakeTime = time; shakeMag = mag; }

let audioCtx = null, noiseBuffer = null;

function getAC() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        const bufferSize = Math.floor(audioCtx.sampleRate * 0.25);
        noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch(e) {}
  return audioCtx;
}

const isSfxAllowed = ArcadeGameShell.isSfxAllowed;

function playSound(type) {
  if (!isSfxAllowed()) return;
  try {
    const ac = getAC(); if (!ac) return;
    const t = ac.currentTime;
    if (type === 'explode') {
      if (!noiseBuffer) return;
      const src = ac.createBufferSource(); src.buffer = noiseBuffer;
      const filt = ac.createBiquadFilter(); filt.type = 'lowpass';
      filt.frequency.setValueAtTime(800, t); filt.frequency.exponentialRampToValueAtTime(50, t + 0.22);
      const g = ac.createGain(); g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      src.connect(filt); filt.connect(g); g.connect(ac.destination);
      src.start(t); src.stop(t + 0.22); return;
    }
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.connect(gain); gain.connect(ac.destination);
    const soundProfiles = {
      bomb: { type: 'sine', f0: 320, f1: 110, dur: 0.12, gain: 0.2 },
      hit_block: { type: 'triangle', f0: 200, f1: 350, dur: 0.08, gain: 0.2 },
      fail: { type: 'sawtooth', f0: 240, f1: 50, dur: 0.35, gain: 0.25 }
    };
    if (soundProfiles[type]) {
      const p = soundProfiles[type]; osc.type = p.type;
      osc.frequency.setValueAtTime(p.f0, t);
      osc.frequency[type === 'hit_block' ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](Math.max(1, p.f1), t + p.dur);
      gain.gain.setValueAtTime(p.gain, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
      osc.start(t); osc.stop(t + p.dur);
    } else if (type === 'powerup') {
      osc.type = 'sine'; [523, 659, 783].forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.08));
      gain.gain.setValueAtTime(0.18, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.start(t); osc.stop(t + 0.24);
    }
  } catch(e) {}
}

let lastMenuAdvanceTime = 0;
function advanceMenuState() {
  if (storyNavigationPending) return;
  const now = Date.now(); if (now - lastMenuAdvanceTime < 250) return;
  lastMenuAdvanceTime = now; getAC();
  if (state === 'COVER') state = 'MODE_SELECT';
  else if (state === 'MODE_SELECT') {
    const sel = getModeMenuOptions()[modeMenuIndex];
    if (sel?.action === 'continue') continueStory();
    else if (sel?.action === 'new') startNewStoryFlow();
    else if (sel?.action === 'vs') { gameMode = 'vs'; state = 'VS_MENU'; }
  } else if (state === 'VS_MENU') {
    if (vsMenuIndex === 0) createVSRoom(); else { state = 'VS_JOIN'; setVSStatus(''); showVSRoomInput(true); }
  } else if (state === 'VS_LOBBY') {
    const roster = Object.values(vsPlayers);
    if (vsIsHost && roster.length >= 2 && roster.every(i => i.ready)) startVSMatch();
    else toggleVSReady();
  } else if (state === 'STORY') state = 'RULES';
  else if (state === 'RULES') state = 'POWERUPS_INFO';
  else if (state === 'POWERUPS_INFO') state = 'CHAR_SELECT';
  else if (state === 'CHAR_SELECT') selectBoss(charList[charSelectIndex]);
  else if (state === 'ERA_INTRO') state = 'playing';
}

const keys = {};
document.addEventListener('keydown', e => {
  if (storyNavigationPending) return;
  if ([settingsModal, rulesModal, perksModal].some(modal => modal.style.display === 'flex')) return;
  if (e.target?.tagName === 'BUTTON' && (e.code === 'Enter' || e.code === 'Space')) return;
  if (e.repeat && (e.code === 'KeyP' || e.code === 'Escape')) return;
  keys[e.code] = true; getAC();
  if (state === 'MODE_SELECT') {
    const opts = getModeMenuOptions();
    if (['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(e.code)) modeMenuIndex = (modeMenuIndex - 1 + opts.length) % opts.length;
    if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(e.code)) modeMenuIndex = (modeMenuIndex + 1) % opts.length;
    if (e.code === 'Space' || e.code === 'Enter') advanceMenuState();
  } else if (state === 'VS_MENU') {
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) vsMenuIndex = 1 - vsMenuIndex;
    if (e.code === 'Space' || e.code === 'Enter') advanceMenuState();
  } else if (state === 'VS_JOIN') {
    if (e.code === 'Escape') { leaveVSRoom(); state = 'VS_MENU'; }
  } else if (state === 'VS_LOBBY') {
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
      changeVSCharacter(1 - vsCharacterIndex);
    }
    if (vsIsHost && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) {
      vsRoundsIndex = (vsRoundsIndex + 1) % VS_ROUNDS_OPTIONS.length;
      sendVSEvent('rounds', { index: vsRoundsIndex });
    }
    if (e.code === 'Space') toggleVSReady();
    if (e.code === 'Enter') { if (vsIsHost) startVSMatch(); else toggleVSReady(); }
  } else if (['COVER', 'STORY', 'RULES', 'POWERUPS_INFO'].includes(state)) {
    if (e.code === 'Space' || e.code === 'Enter') advanceMenuState();
  } else if (state === 'CHAR_SELECT') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') changeStoryCharacter(-1);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') changeStoryCharacter(1);
    if (e.code === 'Space' || e.code === 'Enter') advanceMenuState();
  } else if (state === 'ERA_INTRO' && (e.code === 'Space' || e.code === 'Enter')) {
    state = 'playing';
  } else if ((e.code === 'KeyP' || e.code === 'Escape') && (state === 'playing' || state === 'PAUSE')) {
    saveStoryMessage = '';
    if (state === 'playing') resetMovement();
    state = state === 'playing' ? 'PAUSE' : 'playing';
  } else if (state === 'PAUSE' && e.code === 'Enter') saveStoryAndExit();
  else if (state === 'PAUSE' && e.code === 'KeyS') void saveFromPause();
  else if (state === 'playing' && (e.code === 'Space' || e.code === 'KeyZ')) placeBomb();
  else if (state === 'VS_PLAYING' && (e.code === 'Space' || e.code === 'KeyZ')) placeVSBomb();
});
document.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => {
  resetMovement();
  if (state === 'playing') state = 'PAUSE';
});
function keyPressed(code) { return !!keys[code]; }

const joyZone = document.getElementById('joyZone');
const joyKnob = document.getElementById('joyKnob');

function handleJoyMove(clientX, clientY) {
  const rect = joyZone.getBoundingClientRect();
  let dx = clientX - (rect.left + rect.width / 2), dy = clientY - (rect.top + rect.height / 2);
  const dist = Math.hypot(dx, dy), maxR = rect.width / 2 - 12;
  if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  moveUp = false; moveDown = false; moveLeft = false; moveRight = false;
  if (dist > (10 / joySensitivity)) {
    if (Math.abs(dx) > Math.abs(dy)) { if (dx < 0) moveLeft = true; else moveRight = true; }
    else { if (dy < 0) moveUp = true; else moveDown = true; }
  }
}

function resetJoy() {
  joyActive = false; moveUp = false; moveDown = false; moveLeft = false; moveRight = false;
  joyKnob.style.transform = `translate(-50%, -50%)`;
}

joyZone.addEventListener('pointerdown', e => { joyActive = true; joyZone.setPointerCapture(e.pointerId); getAC(); handleJoyMove(e.clientX, e.clientY); });
joyZone.addEventListener('pointermove', e => { if (joyActive) handleJoyMove(e.clientX, e.clientY); });
joyZone.addEventListener('pointerup', resetJoy);
joyZone.addEventListener('pointercancel', resetJoy);

function bindFireBtn(id) {
  const el = document.getElementById(id); if (!el) return;
  el.addEventListener('click', () => {
    getAC();
    if (['COVER', 'MODE_SELECT', 'VS_MENU', 'VS_LOBBY', 'STORY', 'RULES', 'POWERUPS_INFO', 'CHAR_SELECT', 'ERA_INTRO'].includes(state)) advanceMenuState();
    else if (state === 'playing') placeBomb();
    else if (state === 'VS_PLAYING') placeVSBomb();
  });
}
bindFireBtn('btnBomb');

function selectBoss(bossKey) {
  currentBoss = CHARACTERS[bossKey]; canvas.style.borderColor = currentBoss.primary; startGame();
}

let map = [], blockData = [], bombs = [], explosions = [], powerups = [], enemies = [];
const STORY_DROP_GUARANTEE_AFTER = 4;
let storyBlocksWithoutDrop = 0;
let player = { x: 1.5 * CELL_SIZE, y: 1.5 * CELL_SIZE, w: 12, h: 12, maxBombs: 1, bombRange: 1, speed: 2.1, isMoving: false, facingLeft: false, invTimer: 0 };

function startGame() {
  storyScoreSubmission = null; storyScoreEvent = null; score = 0; lives = 3; level = 1; currentEraIndex = 1; storyBlocksWithoutDrop = 0;
  saveStoryMessage = ''; resetMovement();
  loadLevel({ skipStorySave: true }); state = 'ERA_INTRO'; saveStoryProgress();
  storyHint = 'PIAZZA UNA BOMBA E ALLONTANATI';
  storyHintTicks = 260;
}

function loadLevel(options = {}) {
  currentEraIndex = Math.min(5, Math.floor((level - 1) / 10) + 1);
  const isBossLevel = (level % 10 === 0);
  player.maxBombs = currentBoss.baseBombs; player.bombRange = currentBoss.baseRange; player.speed = currentBoss.speed;
  player.x = 1.5 * CELL_SIZE; player.y = 1.5 * CELL_SIZE; player.invTimer = 90; player.isMoving = false; player.facingLeft = false;

  bombs = []; explosions = []; powerups = []; enemies = []; map = []; blockData = [];

  for (let r = 0; r < ROWS; r++) {
    map[r] = []; blockData[r] = [];
    for (let c = 0; c < COLS; c++) {
      if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 || (!isBossLevel && r % 2 === 0 && c % 2 === 0)) {
        map[r][c] = 1; blockData[r][c] = null;
      } else if ((r <= 2 && c <= 2) || (r >= ROWS - 3 && c >= COLS - 3)) {
        map[r][c] = 0; blockData[r][c] = null;
      } else {
        let spawnChance = isBossLevel ? 0.22 : (0.42 + Math.min(level * 0.004, 0.14));
        if (Math.random() < spawnChance) {
          map[r][c] = 2;
          let pool = level <= 10 ? FILE_BLOCK_TYPES.slice(0, 2) : level <= 20 ? FILE_BLOCK_TYPES.slice(0, 3) : level <= 30 ? FILE_BLOCK_TYPES.slice(0, 4) : FILE_BLOCK_TYPES;
          let selectedType = pool[Math.floor(Math.random() * pool.length)];
          blockData[r][c] = { ...selectedType, currentHp: selectedType.hp };
        } else { map[r][c] = 0; blockData[r][c] = null; }
      }
    }
  }

  if (isBossLevel) {
    let bossEra = Math.min(5, Math.floor(level / 10)), bossHp = 8 + (bossEra - 1) * 3;
    for (let br = 5; br <= 8; br++) for (let bc = 5; bc <= 8; bc++) { map[br][bc] = 0; blockData[br][bc] = null; }
    enemies.push({ id: 0, isBoss: true, era: bossEra, name: ERAS_INFO[bossEra - 1].boss, gx: 5, gy: 6, x: 6 * CELL_SIZE, y: 7 * CELL_SIZE, dirX: 1, dirY: 0, hp: bossHp, maxHp: bossHp, speed: 0.78 + bossEra * 0.08, hitTimer: 0, burstTimer: 0 });
  } else {
    let emptyCells = [];
    for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) if (map[r][c] === 0 && !(r <= 3 && c <= 3)) emptyCells.push({ r, c });
    let enemyCount = Math.min(2 + Math.floor(((level - 1) % 10) / 3) + Math.floor((level - 1) / 20), 6);
    for (let i = 0; i < enemyCount; i++) {
      let er, ec;
      if (emptyCells.length > 0) { let idx = Math.floor(Math.random() * emptyCells.length); er = emptyCells[idx].r; ec = emptyCells[idx].c; emptyCells.splice(idx, 1); }
      else { er = ROWS - 2; ec = COLS - 2; map[er][ec] = 0; blockData[er][ec] = null; }
      let mType = Math.random() < 0.7 ? currentEraIndex : (Math.floor(Math.random() * currentEraIndex) + 1);
      // Dal livello 3 almeno un nemico corazzato è sempre presente: non dipende più dalla fortuna.
      let isGuaranteedArmored = level >= 3 && i === 0;
      let enemyHp = (isGuaranteedArmored || Math.random() < (0.08 + Math.min(level * 0.01, 0.30))) ? 2 : 1;
      enemies.push({ id: i, isBoss: false, era: mType, gx: ec, gy: er, x: ec * CELL_SIZE + CELL_SIZE / 2, y: er * CELL_SIZE + CELL_SIZE / 2, dirX: Math.random() < 0.5 ? 1 : -1, dirY: 0, hp: enemyHp, maxHp: enemyHp, hitTimer: 0, speed: 0.82 + mType * 0.08 + Math.min(level * 0.006, 0.28) });
    }
  }
  if (gameMode === 'story' && !options.skipStorySave) saveStoryProgress();
}

function placeBomb() {
  if (state !== 'playing') return;
  let gx = Math.floor(player.x / CELL_SIZE), gy = Math.floor(player.y / CELL_SIZE);
  if (gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS) return;
  if (bombs.filter(b => b && !b.exploded).length >= player.maxBombs) return;
  if (bombs.some(b => b && b.gx === gx && b.gy === gy && !b.exploded)) return;
  bombs.push({ id: Date.now() + Math.random(), gx, gy, timer: 112, range: player.bombRange, exploded: false });
  playSound('bomb');
}

function triggerExplosion(b) {
  if (!b || b.exploded) return;
  b.exploded = true; playSound('explode'); triggerShake(8, 4);
  let fireCells = [{ gx: b.gx, gy: b.gy }], dirs = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
  dirs.forEach(d => {
    for (let step = 1; step <= b.range; step++) {
      let cgx = b.gx + d.x * step, cgy = b.gy + d.y * step;
      if (cgx < 0 || cgx >= COLS || cgy < 0 || cgy >= ROWS || map[cgy][cgx] === 1) break;
      fireCells.push({ gx: cgx, gy: cgy });
      let otherBomb = bombs.find(ob => ob && !ob.exploded && ob.gx === cgx && ob.gy === cgy);
      if (otherBomb) triggerExplosion(otherBomb);
      if (map[cgy][cgx] === 2) {
        let blk = blockData[cgy][cgx];
        if (blk) {
          blk.currentHp--;
          if (blk.currentHp <= 0) {
            map[cgy][cgx] = 0; blockData[cgy][cgx] = null; score += Math.floor(blk.pts * currentBoss.scoreMult);
            const guaranteedDrop = storyBlocksWithoutDrop >= STORY_DROP_GUARANTEE_AFTER;
            if (guaranteedDrop || Math.random() < blk.dropChance) {
              storyBlocksWithoutDrop = 0;
              let types = ['BOMB_UP', 'FIRE_UP', 'SPEED_UP', 'COFFEE', 'COMMAND_Z'], weights = [0.25, 0.25, 0.20, 0.20, 0.10];
              let rand = Math.random(), sum = 0, picked = types[0];
              for (let t = 0; t < types.length; t++) { sum += weights[t]; if (rand < sum) { picked = types[t]; break; } }
              powerups.push({ gx: cgx, gy: cgy, type: picked });
            } else storyBlocksWithoutDrop++;
          } else playSound('hit_block');
        }
        break;
      }
    }
  });
  explosions.push({ cells: fireCells, timer: 20, hitEnemyIds: [] });
}

function overlapsTile(px, py, pw, ph, gx, gy) {
  return (px - pw / 2 < (gx + 1) * CELL_SIZE && px + pw / 2 > gx * CELL_SIZE &&
          py - ph / 2 < (gy + 1) * CELL_SIZE && py + ph / 2 > gy * CELL_SIZE);
}

function isBlocked(nx, ny) {
  let eps = 0.5, left = nx - player.w / 2 + eps, right = nx + player.w / 2 - eps, top = ny - player.h / 2 + eps, bottom = ny + player.h / 2 - eps;
  let c1 = Math.floor(left / CELL_SIZE), c2 = Math.floor(right / CELL_SIZE), r1 = Math.floor(top / CELL_SIZE), r2 = Math.floor(bottom / CELL_SIZE);
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS || map[r][c] !== 0) return true;
    for (let b of bombs) if (b && !b.exploded && b.gx === c && b.gy === r && !overlapsTile(player.x, player.y, player.w, player.h, b.gx, b.gy)) return true;
  }
  return false;
}

function updatePlayer() {
  let dx = 0, dy = 0;
  if (keyPressed('ArrowLeft') || keyPressed('KeyA') || moveLeft) { dx = -player.speed; player.facingLeft = true; }
  else if (keyPressed('ArrowRight') || keyPressed('KeyD') || moveRight) { dx = player.speed; player.facingLeft = false; }
  else if (keyPressed('ArrowUp') || keyPressed('KeyW') || moveUp) { dy = -player.speed; }
  else if (keyPressed('ArrowDown') || keyPressed('KeyS') || moveDown) { dy = player.speed; }

  const previousX = player.x;
  const previousY = player.y;
  const railCenter = value => Math.round((value - CELL_SIZE / 2) / CELL_SIZE) * CELL_SIZE + CELL_SIZE / 2;
  const snapStep = (value, target) => {
    const difference = target - value;
    if (Math.abs(difference) <= 0.05) return target;
    return value + Math.sign(difference) * Math.min(Math.abs(difference), player.speed);
  };

  if (dx !== 0) {
    const centerY = railCenter(player.y);
    if (Math.abs(centerY - player.y) > 0.05) {
      // Prima raggiunge il binario orizzontale: nessun avanzamento obliquo.
      const targetY = snapStep(player.y, centerY);
      if (!isBlocked(player.x, targetY)) player.y = targetY;
    } else {
      player.y = centerY;
      const targetX = player.x + dx;
      if (!isBlocked(targetX, player.y)) player.x = targetX;
    }
  } else if (dy !== 0) {
    const centerX = railCenter(player.x);
    if (Math.abs(centerX - player.x) > 0.05) {
      // Prima raggiunge il binario verticale: nessun avanzamento obliquo.
      const targetX = snapStep(player.x, centerX);
      if (!isBlocked(targetX, player.y)) player.x = targetX;
    } else {
      player.x = centerX;
      const targetY = player.y + dy;
      if (!isBlocked(player.x, targetY)) player.y = targetY;
    }
  }

  player.isMoving = Math.abs(player.x - previousX) > 0.01 || Math.abs(player.y - previousY) > 0.01;
  if (player.isMoving) animTimer++;

  if (player.invTimer > 0) player.invTimer--;
  if (gameMode === 'vs') return;
  let pGx = Math.floor(player.x / CELL_SIZE), pGy = Math.floor(player.y / CELL_SIZE);

  for (let i = powerups.length - 1; i >= 0; i--) {
    let pw = powerups[i];
    if (pw && pw.gx === pGx && pw.gy === pGy) {
      playSound('powerup');
      if (pw.type === 'BOMB_UP') player.maxBombs++;
      else if (pw.type === 'FIRE_UP') player.bombRange++;
      else if (pw.type === 'SPEED_UP') player.speed += 0.35;
      else if (pw.type === 'COFFEE') score += Math.floor(300 * currentBoss.scoreMult);
      else if (pw.type === 'COMMAND_Z') lives = Math.min(5, lives + 1);
      powerups.splice(i, 1);
    }
  }
}

const GRID_DIRECTIONS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

function enemyCanEnter(enemy, gx, gy) {
  const size = enemy.isBoss ? 2 : 1;
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    const tile = map[gy + dy]?.[gx + dx];
    if (tile !== 0 && !(enemy.isBoss && enemy.era === 2 && tile === 2)) return false;
  }
  return enemy.isBoss || !bombs.some(bomb => bomb && !bomb.exploded && bomb.gx === gx && bomb.gy === gy);
}

function chooseEnemyDirection(enemy) {
  const choices = GRID_DIRECTIONS.filter(({ x, y }) => enemyCanEnter(enemy, enemy.gx + x, enemy.gy + y));
  if (!choices.length) return { x: 0, y: 0 };

  if (enemy.isBoss && enemy.era >= 4 && Math.random() < 0.8) {
    const distance = ({ x, y }) => Math.abs(player.x - (enemy.gx + x + 1) * CELL_SIZE) +
      Math.abs(player.y - (enemy.gy + y + 1) * CELL_SIZE);
    const closest = Math.min(...choices.map(distance));
    const preferred = choices.filter(direction => distance(direction) === closest);
    return preferred[Math.floor(Math.random() * preferred.length)];
  }

  const forward = choices.filter(({ x, y }) => x !== -enemy.dirX || y !== -enemy.dirY);
  const candidates = forward.length ? forward : choices;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function updateEnemies() {
  enemies.forEach(e => {
    if (e.hitTimer > 0) e.hitTimer--;
    let moveSpeed = e.speed;
    if (e.isBoss && e.era === 3) {
      e.burstTimer = (e.burstTimer || 0) + 1;
      if (e.burstTimer > 100) { moveSpeed *= 2; if (e.burstTimer > 130) e.burstTimer = 0; }
    }

    const cellCenter = e.isBoss ? 1 : 0.5;
    const targetX = (e.gx + cellCenter) * CELL_SIZE;
    const targetY = (e.gy + cellCenter) * CELL_SIZE;
    const distance = Math.hypot(targetX - e.x, targetY - e.y);
    if (distance <= moveSpeed) {
      e.x = targetX; e.y = targetY;
      const direction = chooseEnemyDirection(e);
      e.dirX = direction.x; e.dirY = direction.y;
      e.gx += direction.x; e.gy += direction.y;
      if (e.isBoss && e.era === 2) {
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          if (map[e.gy + dy][e.gx + dx] !== 2) continue;
          map[e.gy + dy][e.gx + dx] = 0;
          blockData[e.gy + dy][e.gx + dx] = null;
          playSound('hit_block');
        }
      }
    } else {
      e.x += (targetX - e.x) / distance * moveSpeed;
      e.y += (targetY - e.y) / distance * moveSpeed;
    }

    if (player.invTimer <= 0 && state === 'playing' && Math.hypot(player.x - e.x, player.y - e.y) < (e.isBoss ? CELL_SIZE + 4 : 12)) hitPlayer();
  });
}

function updateBombsAndExplosions() {
  bombs.forEach(b => { if (b && !b.exploded && --b.timer <= 0) triggerExplosion(b); });
  bombs = bombs.filter(b => b && !b.exploded);

  for (let i = explosions.length - 1; i >= 0; i--) {
    let ex = explosions[i]; if (!ex) continue;
    ex.timer--;
    const hitEnemyIds = ex.hitEnemyIds ??= [];
    for (let cell of ex.cells) {
      for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
        let e = enemies[eIdx]; if (!e) continue;
        let isHit = e.isBoss ? (cell.gx * CELL_SIZE + CELL_SIZE / 2 >= e.x - CELL_SIZE && cell.gx * CELL_SIZE + CELL_SIZE / 2 <= e.x + CELL_SIZE && cell.gy * CELL_SIZE + CELL_SIZE / 2 >= e.y - CELL_SIZE && cell.gy * CELL_SIZE + CELL_SIZE / 2 <= e.y + CELL_SIZE) : (Math.floor(e.x / CELL_SIZE) === cell.gx && Math.floor(e.y / CELL_SIZE) === cell.gy);
        if (isHit && (!e.hitTimer || e.hitTimer <= 0) && !hitEnemyIds.includes(e.id)) {
          hitEnemyIds.push(e.id);
          e.hp--; e.hitTimer = e.isBoss ? 22 : 18;
          if (e.hp > 0) { playSound('hit_block'); triggerShake(e.isBoss ? 12 : 6, e.isBoss ? 6 : 3); }
          else {
            score += Math.floor((e.isBoss ? 2500 * e.era : e.maxHp > 1 ? 350 : 200) * currentBoss.scoreMult);
            enemies.splice(eIdx, 1);
          }
        }
      }
      if (state === 'playing' && player.invTimer <= 0 && Math.floor(player.x / CELL_SIZE) === cell.gx && Math.floor(player.y / CELL_SIZE) === cell.gy) { hitPlayer(); break; }
    }
    if (ex.timer <= 0) explosions.splice(i, 1);
  }

  if (enemies.length === 0 && state === 'playing') {
    score += Math.floor(1000 * level * currentBoss.scoreMult);
    if (level === 50) { finishStory('VICTORY'); return; }
    const bossCleared = level % 10 === 0;
    const extraLife = bossCleared && lives < 5;
    const previousEra = currentEraIndex;
    if (extraLife) lives++;
    level++;
    loadLevel({ skipStorySave: true });
    if (bossCleared) {
      player.bombRange++;
      storyHint = extraLife ? '+1 VITA · +1 RAGGIO' : '+1 RAGGIO';
      storyHintTicks = 180;
    } else if (level === 3) {
      storyHint = 'I CORAZZATI RICHIEDONO 2 COLPI';
      storyHintTicks = 230;
    }
    state = level % 10 === 0 || currentEraIndex !== previousEra ? 'ERA_INTRO' : 'playing';
    saveStoryProgress();
    playSound('powerup');
  }
}

function finishStory(endState) {
  if (!storyWithoutSave) void deleteStorySave();
  state = endState;
  saveScore(score);
  ArcadeGameShell.showEndActions({ onRetry: async () => {
    if (!(await confirmScoreSubmission())) throw new Error('Invio punteggio non riuscito.');
    await ensureStoryReset();
    state = 'CHAR_SELECT';
  }, onExit: exitGame });
}

function hitPlayer() {
  if (state !== 'playing' || player.invTimer > 0) return;
  lives--; player.invTimer = 120; triggerShake(15, 8); playSound('fail');
  if (lives <= 0) finishStory('gameover');
  else { player.x = 1.5 * CELL_SIZE; player.y = 1.5 * CELL_SIZE; }
}

function drawGameWorld(showStoryPlayer = true) {
  ctx.fillStyle = '#111f28';
  ctx.fillRect(0, HUD_HEIGHT, CANVAS_W, CANVAS_H - HUD_HEIGHT);
  ctx.strokeStyle = '#29424b'; ctx.lineWidth = 1;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) ctx.strokeRect(c * CELL_SIZE, r * CELL_SIZE + HUD_HEIGHT, CELL_SIZE, CELL_SIZE);
  powerups.forEach(drawSinglePowerup);
  explosions.forEach(ex => ex?.cells?.forEach(drawSingleExplosionCell));
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) if (map[r][c] !== 0) drawSingleBlock(r, c);
    bombs.forEach(b => { if (b && !b.exploded && b.gy === r) drawSingleBomb(b); });
    enemies.forEach(e => { if (e && Math.floor(e.y / CELL_SIZE) === r) drawSingleEnemy(e); });
    if (showStoryPlayer && Math.floor(player.y / CELL_SIZE) === r) drawSinglePlayer();
  }
}

function drawSingleBlock(r, c) {
  let x = c * CELL_SIZE, y = r * CELL_SIZE + HUD_HEIGHT;
  if (map[r][c] === 1) {
    ctx.fillStyle = '#203640'; ctx.fillRect(x, y, CELL_SIZE, CELL_SIZE);
    ctx.strokeStyle = '#496773'; ctx.lineWidth = 1;
    ctx.strokeRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);
    ctx.fillStyle = '#8faeae60'; ctx.fillRect(x + 3, y + 3, CELL_SIZE - 6, 2);
  } else if (map[r][c] === 2) {
    let blk = blockData[r][c];
    if (blk) {
      ctx.fillStyle = blk.bg; ctx.fillRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);
      ctx.strokeStyle = blk.border; ctx.lineWidth = 1.5; ctx.strokeRect(x + 1.5, y + 1.5, CELL_SIZE - 3, CELL_SIZE - 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'; ctx.fillRect(x + 2, y + 2, CELL_SIZE - 4, 3);
      drawCrispText(blk.label, x + CELL_SIZE / 2, y + CELL_SIZE / 2 - (blk.hp > 1 ? 1 : -3), '900 10px monospace', blk.textCol, 'center', '#000000', 2);
      if (blk.hp > 1) {
        let barW = CELL_SIZE - 6, barH = 3, barX = x + 3, barY = y + CELL_SIZE - 5;
        ctx.fillStyle = '#080814'; ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = blk.currentHp === blk.hp ? '#00ffcc' : (blk.currentHp > 1 ? '#ffcc00' : '#ff0055');
        ctx.fillRect(barX, barY, barW * (blk.currentHp / blk.hp), barH);
      }
    }
  }
}

function drawSinglePowerup(pw) {
  if (!pw) return;
  let px = pw.gx * CELL_SIZE + CELL_SIZE / 2, py = pw.gy * CELL_SIZE + HUD_HEIGHT + CELL_SIZE / 2, size = 20;
  let assets = { BOMB_UP: [ASSETS.BOMBA, '💣'], FIRE_UP: [ASSETS.FUOCO, '🔥'], SPEED_UP: [ASSETS.SCARPA, '👟'], COFFEE: [ASSETS.CAFFE, '☕'], COMMAND_Z: [ASSETS.CUORE, '❤️'] };
  let [imgAsset, emoji] = assets[pw.type] || [null, '⚡'];
  if (imgAsset?.complete && imgAsset.naturalWidth !== 0) ctx.drawImage(imgAsset, px - size / 2, py - size / 2, size, size);
  else drawCrispText(emoji, px, py + 1, '14px sans-serif', '#ffcc00', 'center', null, 0);
}

function drawSingleBomb(b) {
  if (!b) return;
  let bx = b.gx * CELL_SIZE + CELL_SIZE / 2, by = b.gy * CELL_SIZE + HUD_HEIGHT + CELL_SIZE / 2, pulse = Math.sin(Date.now() / 70) * 1.5;
  ctx.save();
  if (ASSETS.BOMBA?.complete && ASSETS.BOMBA.naturalWidth !== 0) {
    let size = 22 + pulse; ctx.drawImage(ASSETS.BOMBA, bx - size / 2, by - size / 2, size, size);
  } else {
    ctx.beginPath(); ctx.arc(bx, by, 9 + pulse, 0, Math.PI * 2); ctx.fillStyle = '#ff0055'; ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
    drawCrispText('💣', bx, by + 1, `${16 + pulse}px sans-serif`, '#ffffff', 'center', null, 0);
  }
  ctx.restore();
}

function drawSingleExplosionCell(cell) {
  if (!cell) return;
  let fx = cell.gx * CELL_SIZE, fy = cell.gy * CELL_SIZE + HUD_HEIGHT;
  ctx.fillStyle = 'rgba(255, 0, 85, 0.85)'; ctx.fillRect(fx + 2, fy + 2, CELL_SIZE - 4, CELL_SIZE - 4);
  ctx.fillStyle = '#ffff00'; ctx.fillRect(fx + 5, fy + 5, CELL_SIZE - 10, CELL_SIZE - 10);
}

function drawSinglePlayer() {
  let py = player.y + HUD_HEIGHT;
  if (player.invTimer > 0 && Math.floor(player.invTimer / 4) % 2 === 0) return;
  ctx.save();
  if (player.facingLeft) { ctx.translate(player.x, py); ctx.scale(-1, 1); ctx.translate(-player.x, -py); }
  let img = currentBoss.movImg;
  if (img?.complete && img.naturalWidth !== 0) {
    let frameW = img.naturalWidth / 5, frameH = img.naturalHeight;
    let currentFrame = player.isMoving ? (Math.floor(animTimer / 5) % 5) : 0;
    ctx.drawImage(img, currentFrame * frameW, 0, frameW, frameH, player.x - 15, py - 17, 30, 30);
  } else {
    ctx.fillStyle = currentBoss.primary; ctx.beginPath(); ctx.arc(player.x, py, 12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawArmorMarker(x, y, size) {
  const edge = size / 2 + 1;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x - edge, y - edge, edge * 2, edge * 2, 4);
  ctx.strokeStyle = '#080814';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#ffea00';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const shieldX = x + edge - 4;
  const shieldY = y + edge - 4;
  ctx.beginPath();
  ctx.moveTo(shieldX - 5, shieldY - 5);
  ctx.lineTo(shieldX + 5, shieldY - 5);
  ctx.lineTo(shieldX + 4, shieldY + 1);
  ctx.lineTo(shieldX, shieldY + 5);
  ctx.lineTo(shieldX - 4, shieldY + 1);
  ctx.closePath();
  ctx.fillStyle = '#ffea00';
  ctx.fill();
  ctx.strokeStyle = '#080814';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawSingleEnemy(e) {
  if (!e) return;
  let ex = e.x, ey = e.y + HUD_HEIGHT, eraData = ERAS_INFO[e.era - 1];
  ctx.save();
  if (e.hitTimer && Math.floor(e.hitTimer / 3) % 2 === 0) ctx.globalAlpha = 0.5;

  if (e.isBoss) {
    let bossSize = CELL_SIZE * 2 - 4, bImg = ASSETS.BOSSI[e.era];
    if (bImg?.complete && bImg.naturalWidth !== 0) ctx.drawImage(bImg, ex - bossSize / 2, ey - bossSize / 2, bossSize, bossSize);
    else {
      ctx.fillStyle = eraData.colBase; ctx.beginPath(); ctx.roundRect(ex - bossSize / 2, ey - bossSize / 2, bossSize, bossSize, 8); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      drawCrispText(`BOSS ${e.era}`, ex, ey + 4, '900 12px Courier New', '#ffffff', 'center', '#000000', 2);
    }
    ctx.fillStyle = '#080814'; ctx.fillRect(ex - 22, ey - bossSize / 2 - 8, 44, 5);
    ctx.fillStyle = '#ff0055'; ctx.fillRect(ex - 22, ey - bossSize / 2 - 8, 44 * (e.hp / e.maxHp), 5);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.5; ctx.strokeRect(ex - 22, ey - bossSize / 2 - 8, 44, 5);
  } else {
    const armored = e.maxHp > 1;
    const r = 11, mImg = ASSETS.MOSTRI[e.era];
    if (mImg?.complete && mImg.naturalWidth !== 0) {
      if (armored) ctx.filter = eraData.filterTough;
      ctx.drawImage(mImg, ex - r - 2, ey - r - 2, r * 2 + 4, r * 2 + 4);
      ctx.filter = 'none';
    } else {
      ctx.beginPath(); ctx.fillStyle = armored ? eraData.colTough : eraData.colBase;
      ctx.arc(ex, ey - 2, r, Math.PI, 0, false); ctx.lineTo(ex + r, ey + r); ctx.lineTo(ex + r / 2, ey + r - 3);
      ctx.lineTo(ex, ey + r); ctx.lineTo(ex - r / 2, ey + r - 3); ctx.lineTo(ex - r, ey + r); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = '#ffffff'; ctx.arc(ex - 3.5, ey - 3, 2.5, 0, Math.PI * 2); ctx.arc(ex + 3.5, ey - 3, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = '#000000'; ctx.arc(ex - 3.5 + (e.dirX || 0) * 1.2, ey - 3 + (e.dirY || 0) * 1.2, 1.2, 0, Math.PI * 2); ctx.arc(ex + 3.5 + (e.dirX || 0) * 1.2, ey - 3 + (e.dirY || 0) * 1.2, 1.2, 0, Math.PI * 2); ctx.fill();
    }
    if (armored) {
      drawArmorMarker(ex, ey, r * 2 + 4);
      ctx.fillStyle = '#080814'; ctx.fillRect(ex - 10, ey - r - 6, 20, 3);
      ctx.fillStyle = (e.hp === 2) ? eraData.colTough : '#ff0055'; ctx.fillRect(ex - 10, ey - r - 6, 20 * (e.hp / e.maxHp), 3);
    }
  }
  ctx.restore();
}

function drawHeart(c, x, y, size) {
  c.save();
  if (ASSETS.CUORE?.complete && ASSETS.CUORE.naturalWidth !== 0) c.drawImage(ASSETS.CUORE, x - size / 2, y, size, size);
  else {
    c.fillStyle = '#ff0055'; c.shadowColor = '#ff0055'; c.shadowBlur = 6; c.beginPath();
    let topH = size * 0.35; c.moveTo(x, y + topH);
    c.bezierCurveTo(x, y, x - size / 2, y, x - size / 2, y + topH);
    c.bezierCurveTo(x - size / 2, y + (size + topH) / 2, x, y + size, x, y + size);
    c.bezierCurveTo(x, y + size, x + size / 2, y + (size + topH) / 2, x + size / 2, y + topH);
    c.bezierCurveTo(x + size / 2, y, x, y, x, y + topH); c.closePath(); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.stroke();
  }
  c.restore();
}

function drawHUD() {
  ctx.fillStyle = menuColors.sheet; ctx.fillRect(0, 0, CANVAS_W, HUD_HEIGHT);
  ctx.fillStyle = menuColors.edge; ctx.fillRect(0, HUD_HEIGHT - 1, CANVAS_W, 1);
  ctx.fillRect(113, 9, 1, 26); ctx.fillRect(CANVAS_W - 116, 9, 1, 26);
  drawMenuText(currentBoss.name, 9, 12, headingFont(14), menuColors.cyan, 'left');
  drawMenuText(`PTS: ${score}`, 9, 30, countFont(11), menuColors.paper, 'left');
  drawMenuText(`STAGE ${level}/50`, CANVAS_W / 2, 22, headingFont(19), menuColors.gold);
  drawMenuText(`REC: ${hiScore}`, CANVAS_W - 9, 12, countFont(10), menuColors.muted, 'right');
  const visibleLives = Math.min(4, Math.max(lives, 0));
  if (lives > 4) {
    drawMenuText(`VITE: ×${lives}`, CANVAS_W - 24, 31, countFont(11), menuColors.paper, 'right');
    drawHeart(ctx, CANVAS_W - 12, 24, 10);
  } else {
    drawMenuText('VITE:', CANVAS_W - 10 - visibleLives * 13, 31, countFont(10), menuColors.paper, 'right');
    for (let i = 0; i < visibleLives; i++) drawHeart(ctx, CANVAS_W - 12 - i * 13, 24, 10);
  }
  if (state === 'playing' && storyHintTicks > 0) {
    drawMenuPanel(29, CANVAS_H - 39, CANVAS_W - 58, 29);
    drawWrappedText(storyHint, CANVAS_W / 2, CANVAS_H - 24, CANVAS_W - 78, 13, labelFont(13), menuColors.gold);
  }
}

function drawVSButton(x, y, width, height, label, selected, color) {
  ctx.fillStyle = menuColors.shadow;
  ctx.fillRect(x + 1, y + 3, width - 2, height);
  drawMenuPanel(x, y, width, height, selected ? color : menuColors.key, selected ? color : menuColors.edge);
  drawMenuText(label, x + width / 2, y + height / 2, headingFont(19), selected ? menuColors.ground : menuColors.paper);
}

function drawModeSelect() {
  drawMenuSurface();
  drawMenuText('SCEGLI MODALITÀ', CANVAS_W / 2, 54, headingFont(35));
  const options = getModeMenuOptions();
  if (modeMenuIndex >= options.length) modeMenuIndex = 0;
  const bH = options.length === 3 ? 62 : 74, startY = options.length === 3 ? 112 : 140;
  options.forEach((opt, idx) => drawVSButton(42, startY + idx * (bH + 14), CANVAS_W - 84, bH, opt.label, modeMenuIndex === idx, menuColors.gold));
  if (storyMenuMessage) drawMenuText(storyMenuMessage, CANVAS_W / 2, 346, labelFont(11), menuColors.coral);
  drawMenuText('FRECCE E INVIO · O TOCCA', CANVAS_W / 2, 370, labelFont(12), menuColors.muted);
}

function drawVSMenu() {
  drawMenuSurface();
  drawMenuText('MULTIPLAYER VS', CANVAS_W / 2, 62, headingFont(35), menuColors.cyan);
  drawVSButton(28, 150, 130, 74, 'CREA PARTITA', vsMenuIndex === 0, menuColors.gold);
  drawVSButton(180, 150, 130, 74, 'UNISCITI', vsMenuIndex === 1, menuColors.gold);
  drawWrappedText('Il creatore avvia quando tutti hanno scelto e sono pronti.', CANVAS_W / 2, 278, CANVAS_W - 66, 18, labelFont(14), menuColors.paper);
  if (vsStatusMessage) drawWrappedText(vsStatusMessage, CANVAS_W / 2, 338, CANVAS_W - 34, 16, labelFont(13), menuColors.coral);
}

function drawVSJoin() {
  drawMenuSurface();
}

function drawVSLobby() {
  drawMenuSurface();
  drawMenuText(`STANZA: ${vsRoomCode}`, CANVAS_W / 2, 23, countFont(20), menuColors.gold);
  drawMenuText('CONDIVIDI IL CODICE', CANVAS_W / 2, 42, labelFont(13), menuColors.muted);

  const local = vsPlayers[vsClientId];
  if (!local) { drawMenuText(vsStatusMessage || 'CONNESSIONE...', CANVAS_W / 2, 210, headingFont(25), menuColors.gold); return; }
  const slot = VS_SLOTS[local.slotIndex];
  drawMenuText(`RUOLO: ${slot.label} (${slot.corner})`, CANVAS_W / 2, 62, labelFont(13), menuColors.paper);

  const character = CHARACTERS[getVSCharacterKey()];
  if (character.portrait?.complete && character.portrait.naturalWidth) {
    ctx.save(); ctx.beginPath(); ctx.roundRect(CANVAS_W / 2 - 40, 78, 80, 72, 8); ctx.clip();
    ctx.drawImage(character.portrait, CANVAS_W / 2 - 40, 78, 80, 72); ctx.restore();
    ctx.strokeStyle = menuColors.edge; ctx.lineWidth = 1; ctx.strokeRect(CANVAS_W / 2 - 40, 78, 80, 72);
  }
  drawMenuText(`◄ ${character.name} ►`, CANVAS_W / 2, 164, headingFont(16), slot.hex);

  const roundOpt = VS_ROUNDS_OPTIONS[vsRoundsIndex];
  drawVSButton(42, 182, CANVAS_W - 84, 34, `VINCE CHI ARRIVA A ${roundOpt.target}`, vsIsHost, menuColors.gold);

  Object.values(vsPlayers).sort((a, b) => a.slotIndex - b.slotIndex).forEach((item, index) => {
    const itemSlot = VS_SLOTS[item.slotIndex];
    ctx.fillStyle = itemSlot.hex; ctx.fillRect(18, 234 + index * 22, 3, 16);
    drawMenuText(`${itemSlot.label}: ${item.username} · ${item.ready ? 'PRONTO' : 'ATTESA'}`, 26, 242 + index * 22, labelFont(12), menuColors.paper, 'left');
  });

  const canStart = Object.keys(vsPlayers).length >= 2 && Object.values(vsPlayers).every(item => item.ready);
  drawVSButton(vsIsHost ? 22 : 76, 346, vsIsHost ? 140 : 186, 49, local.ready ? 'PRONTO ✓' : 'SONO PRONTO', local.ready, menuColors.cyan);
  if (vsIsHost) drawVSButton(176, 346, 140, 49, 'AVVIA ►', canStart, menuColors.gold);
  if (vsStatusMessage) drawWrappedText(vsStatusMessage, CANVAS_W / 2, 414, CANVAS_W - 26, 12, labelFont(12), menuColors.coral);
}

function drawVSPlayer(item) {
  if (!item.alive) return;
  const image = ASSETS.VS_SPRITES[item.character]?.[item.color], py = item.y + HUD_HEIGHT;
  ctx.save();
  if (item.facingLeft) { ctx.translate(item.x, py); ctx.scale(-1, 1); ctx.translate(-item.x, -py); }
  if (image?.complete && image.naturalWidth) {
    const frameW = image.naturalWidth / 5, activeFrame = item.moving ? Math.floor(animTimer / 5) % 5 : 0;
    ctx.drawImage(image, activeFrame * frameW, 0, frameW, image.naturalHeight, item.x - 15, py - 17, 30, 30);
  } else {
    ctx.fillStyle = VS_SLOTS[item.slotIndex].hex; ctx.beginPath(); ctx.arc(item.x, py, 11, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  drawCrispText(item.username, item.x, py - 21, '900 7px Courier New', VS_SLOTS[item.slotIndex].hex, 'center', '#000000', 2);
}

function drawVSGame() {
  drawGameWorld(false);

  ctx.fillStyle = menuColors.sheet; ctx.fillRect(0, 0, CANVAS_W, HUD_HEIGHT);
  ctx.fillStyle = VS_SLOTS[vsLocalSlot || 0].hex; ctx.fillRect(0, HUD_HEIGHT - 2, CANVAS_W, 2);

  const activePlayers = Object.values(vsPlayers).filter(i => i.alive).length;
  const totalPlayers = Object.keys(vsPlayers).length;
  const opt = VS_ROUNDS_OPTIONS[vsRoundsIndex];

  drawMenuText(`STANZA: ${vsRoomCode}`, 10, 15, countFont(11), menuColors.paper, 'left');
  drawMenuText(`IN VITA: ${activePlayers}/${totalPlayers}`, 10, 31, countFont(10), menuColors.cyan, 'left');

  drawMenuText(`ROUND ${vsCurrentRound}`, CANVAS_W / 2, 14, headingFont(17), menuColors.gold);
  drawMenuText(opt.label, CANVAS_W / 2, 31, labelFont(11), menuColors.paper);

  const myScore = vsScores[vsClientId] || 0;
  drawMenuText(`VITTORIE TU: ${myScore}`, CANVAS_W - 10, 23, countFont(10), menuColors.paper, 'right');

  Object.values(vsPlayers).forEach(drawVSPlayer);
  if (vsRoundFinished && vsStatusMessage) {
    drawMenuPanel(35, CANVAS_H / 2 - 27, CANVAS_W - 70, 54);
    drawWrappedText(vsStatusMessage, CANVAS_W / 2, CANVAS_H / 2, CANVAS_W - 84, 17, labelFont(15), menuColors.gold);
  }
}

function drawVSWinner() {
  drawMenuSurface();
  const top = shortLandscape?.matches ? 12 : 40;
  const step = shortLandscape?.matches ? 29 : 38;
  drawMenuPanel(20, top, CANVAS_W - 40, step * 6);
  const winner = vsWinnerId ? vsPlayers[vsWinnerId] : null, winnerSlot = winner ? VS_SLOTS[winner.slotIndex] : null;
  drawMenuText('PARTITA TERMINATA', CANVAS_W / 2, top + step, labelFont(14), menuColors.muted);
  drawMenuText(winner ? 'VINCITORE MATCH!' : 'PAREGGIO!', CANVAS_W / 2, top + step * 2, headingFont(31), menuColors.gold);
  if (winner) {
    drawWrappedText(winner.username, CANVAS_W / 2, top + step * 3, CANVAS_W - 64, 21, headingFont(24), winnerSlot.hex);
    drawMenuText(`${winnerSlot.label} • ${winner.character}`, CANVAS_W / 2, top + step * 4, labelFont(14));
    drawMenuText(`VITTORIE TOTALI: ${vsScores[winner.id] || 0}`, CANVAS_W / 2, top + step * 5, countFont(13), menuColors.cyan);
  }
}

function drawScreens() {
  const W = CANVAS_W, H = CANVAS_H;
  if (state === 'MODE_SELECT') { drawModeSelect(); return; }
  if (state === 'VS_MENU') { drawVSMenu(); return; }
  if (state === 'VS_JOIN') { drawVSJoin(); return; }
  if (state === 'VS_LOBBY') { drawVSLobby(); return; }
  if (state === 'VS_WINNER') { drawVSWinner(); return; }
  if (state === 'CHAR_SELECT') { drawMenuSurface(); return; }

  if (state === 'COVER') {
    if (ASSETS.COVER?.complete && ASSETS.COVER.naturalWidth !== 0) ctx.drawImage(ASSETS.COVER, 0, 0, W, H);
    else {
      drawMenuSurface();
      drawMenuText('CYBER RUN: BOMBER', W / 2, 180, headingFont(34), menuColors.cyan);
      drawMenuText('AGENCY ARCADE', W / 2, 220, headingFont(21), menuColors.gold);
    }
    drawVSButton((W - 200) / 2, H - 58, 200, 44, 'GIOCA ►', true, menuColors.gold);
    return;
  }

  if (state === 'STORY') {
    drawMenuSurface();
    drawMenuText('LA STORIA', W / 2, 33, headingFont(34));
    drawMenuPanel(15, 65, W - 30, 278);
    ctx.fillStyle = menuColors.cyan;
    ctx.fillRect(15, 65, W - 30, 3);
    drawMenuText('Laura e Guido sono nei guai!', 32, 99, headingFont(23), menuColors.cyan, 'left');
    drawWrappedText(
      'Un’ondata di file corrotti ha invaso il server: grafiche rovinate, export sbagliati e bozze inutilizzabili stanno per compromettere la consegna!',
      32, 172, W - 64, 21, labelFont(16), menuColors.paper, 'left'
    );
    ctx.fillStyle = menuColors.edge; ctx.fillRect(32, 232, W - 64, 1);
    drawWrappedText(
      'Piazza le bombe di Cleanup, fai saltare i file spazzatura e salva più grafiche possibile prima delle 18:30!',
      32, 283, W - 64, 20, labelFont(15), menuColors.gold, 'left'
    );
    drawVSButton((W - 192) / 2, H - 58, 192, 44, 'CONTINUA ►', true, menuColors.gold);
    return;
  }

  if (state === 'RULES') {
    drawMenuSurface();
    const drawRuleCard = (y, color, title, action, drawVisual) => {
      ctx.save();
      drawMenuPanel(12, y, W - 24, 72);
      ctx.fillStyle = color; ctx.fillRect(12, y + 8, 3, 56);
      drawVisual(70, y + 36);
      drawMenuText(title, 126, y + 27, headingFont(20), color, 'left');
      drawMenuText(action, 126, y + 50, labelFont(13), menuColors.paper, 'left');
      ctx.restore();
    };

    drawMenuText('COME SI GIOCA', W / 2, 22, headingFont(30));
    drawMenuText('3 COSE DA RICORDARE', W / 2, 44, labelFont(12), menuColors.muted);

    // Card 1: Bomba ingrandita del 50% (48x48)
    drawRuleCard(58, menuColors.gold, 'PIAZZA LA BOMBA', 'ROMPI I FILE', (x, y) => {
      ctx.imageSmoothingEnabled = false;
      if (ASSETS.BOMBA.complete && ASSETS.BOMBA.naturalWidth) ctx.drawImage(ASSETS.BOMBA, x - 24, y - 24, 48, 48);
      else { ctx.fillStyle = '#ffea00'; ctx.beginPath(); ctx.arc(x, y, 21, 0, Math.PI * 2); ctx.fill(); }
    });

    // Card 2: Bug/Mostri ingranditi del 50% (30x30 ciascuno)
    drawRuleCard(138, menuColors.coral, 'EVITA I BUG', 'ESPLODI E SCAPPA', (x, y) => {
      ctx.imageSmoothingEnabled = false;
      const monsterLayout = [
        { img: ASSETS.MOSTRI[1], x: x - 18, y: y - 12 },
        { img: ASSETS.MOSTRI[3], x: x + 18, y: y - 12 },
        { img: ASSETS.MOSTRI[5], x, y: y + 14 }
      ];
      monsterLayout.forEach((item, idx) => {
        if (item.img?.complete && item.img.naturalWidth) {
          ctx.drawImage(item.img, item.x - 15, item.y - 15, 30, 30);
        } else {
          ctx.fillStyle = ['#ff007f', '#00f0ff', '#00ff66'][idx];
          ctx.fillRect(item.x - 12, item.y - 12, 24, 24);
        }
      });
    });

    // Card 3: Bonus/Powerup ingranditi del 50% (30x30 ciascuno)
    drawRuleCard(218, menuColors.cyan, 'PRENDI I BONUS', 'DIVENTA PIÙ FORTE', (x, y) => {
      ctx.imageSmoothingEnabled = false;
      const bonusLayout = [
        { img: ASSETS.FUOCO, x: x - 18, y: y - 12 },
        { img: ASSETS.SCARPA, x: x + 18, y: y - 12 },
        { img: ASSETS.CUORE, x, y: y + 14 }
      ];
      bonusLayout.forEach(item => {
        if (item.img?.complete && item.img.naturalWidth) {
          ctx.drawImage(item.img, item.x - 15, item.y - 15, 30, 30);
        }
      });
    });

    drawMenuPanel(12, 299, W - 24, 76);
    const controlsY = 328;
    ctx.strokeStyle = menuColors.edge; ctx.lineWidth = 1;
    ctx.fillStyle = menuColors.ground; ctx.beginPath(); ctx.arc(84, controlsY, 21, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = menuColors.cyan; ctx.beginPath(); ctx.arc(80, controlsY - 4, 9, 0, Math.PI * 2); ctx.fill();
    drawMenuText('MUOVITI', 84, 359, labelFont(12));

    ctx.fillStyle = '#674127'; ctx.beginPath(); ctx.arc(254, controlsY, 23, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = menuColors.gold; ctx.lineWidth = 1; ctx.stroke();
    if (ASSETS.BOMBA.complete && ASSETS.BOMBA.naturalWidth) ctx.drawImage(ASSETS.BOMBA, 238, controlsY - 16, 32, 32);
    drawMenuText('BOMBA', 254, 359, labelFont(12));

    drawVSButton((W - 220) / 2, H - 52, 220, 43, 'TOCCA PER CONTINUARE', true, menuColors.gold);
    return;
  }

  if (state === 'POWERUPS_INFO') {
    drawMenuSurface();
    drawMenuText('MODULI & POTENZIAMENTI', W / 2, 31, headingFont(27));
    [
      { key: 'BOMBA', title: 'GOMMA VETTORIALE', desc: '+1 Gomma (Cancella Blocchi)', col: '#ff0055', emoji: '💣' },
      { key: 'FUOCO', title: 'WARP BRUSH', desc: '+1 Raggio Esplosione', col: '#ffaa00', emoji: '🔥' },
      { key: 'SCARPA', title: 'ACCELERATORE ITERAZIONE', desc: '+20% Vel. Elaborazione', col: '#00ffcc', emoji: '👟' },
      { key: 'CAFFE', title: 'CACHE PUNTI LAYERS', desc: '+300 Punti Extra Layers', col: '#ffd700', emoji: '☕' },
      { key: 'CUORE', title: 'CUORE DEL TEMPO', desc: 'Bonus recupero (+1 Vita)', col: '#ff007f', emoji: '❤️' }
    ].forEach((item, index) => {
      const y = 54 + index * 62;
      drawMenuPanel(14, y, W - 28, 54);
      ctx.fillStyle = item.col; ctx.fillRect(14, y + 9, 3, 36);
      if (ASSETS[item.key]?.complete && ASSETS[item.key].naturalWidth !== 0) ctx.drawImage(ASSETS[item.key], 24, y + 13, 28, 28);
      else drawMenuText(item.emoji, 38, y + 27, '20px sans-serif');
      drawMenuText(item.title, 62, y + 18, headingFont(17), menuColors.cyan, 'left');
      drawMenuText(item.desc, 62, y + 38, labelFont(13), menuColors.paper, 'left');
    });
    drawVSButton((W - 192) / 2, H - 58, 192, 44, 'CONTINUA ►', true, menuColors.gold);
    return;
  }

  if (state === 'ERA_INTRO') {
    ctx.fillStyle = '#061119ed'; ctx.fillRect(0, 0, W, H);
    drawMenuPanel(10, 10, W - 20, H - 20);
    const era = ERAS_INFO[currentEraIndex - 1];
    const boss = enemies.find(enemy => enemy.isBoss);
    drawMenuText(`STAGE ${level}/50`, W / 2, 27, countFont(13), menuColors.gold);
    drawMenuText(era.name, W / 2, 50, headingFont(22));
    drawMenuPanel(20, 66, W - 40, 72, menuColors.ground);
    const briefing = boss ? era.storyBoss : era.storyEra;
    drawWrappedText(briefing.join(' '), W / 2, 102, W - 58, 15, labelFont(12), menuColors.paper);

    if (boss) {
      drawMenuPanel(20, 147, W - 40, 151, menuColors.ground);
      ctx.fillStyle = menuColors.coral; ctx.fillRect(20, 147, 3, 151);
      drawMenuText('⚠️ ALLERTA MEGA BOSS (2x2) ⚠️', W / 2, 165, headingFont(16), menuColors.coral);
      const image = ASSETS.BOSSI[boss.era];
      const imageX = W / 2 - 24, imageY = 181;
      drawMenuPanel(imageX - 3, imageY - 3, 54, 54, menuColors.sheet);
      if (image?.complete && image.naturalWidth) ctx.drawImage(image, imageX, imageY, 48, 48);
      else drawMenuText(`BOSS ${boss.era}`, W / 2, imageY + 24, headingFont(13), menuColors.coral);
      drawWrappedText(era.boss, W / 2, 252, W - 56, 16, headingFont(18), menuColors.gold);
      drawMenuText(`RESISTENZA: ${boss.maxHp} COLPI`, W / 2, 278, labelFont(13));
    } else {
      const cardWidth = 142;
      const image = ASSETS.MOSTRI[currentEraIndex];
      for (const armored of [false, true]) {
        const cardX = armored ? W - 20 - cardWidth : 20;
        const x = cardX + cardWidth / 2;
        const accent = armored ? menuColors.gold : menuColors.cyan;
        drawMenuPanel(cardX, 147, cardWidth, 151, menuColors.ground);
        ctx.fillStyle = accent; ctx.fillRect(cardX, 147, cardWidth, 3);
        drawMenuText(armored ? 'CORAZZATO' : 'MOSTRO BASE', x, 165, headingFont(17), accent);
        drawWrappedText(era.monster, x, 187, cardWidth - 16, 13, labelFont(12), menuColors.paper);
        if (image?.complete && image.naturalWidth) {
          ctx.save();
          if (armored) ctx.filter = era.filterTough;
          ctx.drawImage(image, x - 20, 202, 40, 40);
          ctx.restore();
        }
        if (armored) drawArmorMarker(x, 222, 40);
        drawMenuText(armored ? 'RESISTENZA: 2 HP' : 'RESISTENZA: 1 HP', x, 261, labelFont(12));
        drawMenuText(armored ? '+350 PUNTI' : '+200 PUNTI', x, 281, countFont(11), accent);
      }
    }
    drawMenuText(`MOLTIPLICATORE: x${currentBoss.scoreMult}`, W / 2, 313, countFont(11), menuColors.cyan);
    drawMenuText('Pulisci il server dai file corrotti!', W / 2, 332, labelFont(13));
    drawVSButton((W - 200) / 2, 348, 200, 46, 'INIZIA STAGE ►', true, menuColors.gold);
    return;
  }

  if (state === 'PAUSE') {
    ctx.fillStyle = '#061119d9'; ctx.fillRect(0, 0, W, H);
    drawMenuPanel(31, 57, W - 62, 294);
    drawMenuText('IN PAUSA', W / 2, 86, headingFont(35), menuColors.paper);
    drawVSButton(55, 120, W - 110, 50, 'RIPRENDI', true, menuColors.gold);
    if (storyWithoutSave) drawMenuText('PARTITA SENZA SALVATAGGIO', W / 2, 210, labelFont(13), menuColors.muted);
    else drawVSButton(55, 185, W - 110, 50, 'SALVA PARTITA', false, menuColors.cyan);
    drawVSButton(55, 250, W - 110, 50, storyWithoutSave ? 'ESCI' : 'SALVA ED ESCI', false, menuColors.cyan);
    drawWrappedText(saveStoryMessage, W / 2, 326, W - 88, 14, labelFont(13), menuColors.cyan);
    return;
  }

  if (state === 'gameover' || state === 'VICTORY') {
    ctx.fillStyle = '#061119ed'; ctx.fillRect(0, 0, W, H);
    const won = state === 'VICTORY';
    const top = shortLandscape?.matches ? 24 : 102;
    drawMenuPanel(24, top, W - 48, 153);
    drawMenuText(won ? 'VITTORIA!' : 'GAME OVER', W / 2, top + 37, headingFont(39), won ? menuColors.gold : menuColors.coral);
    if (won) drawMenuText('50 LIVELLI COMPLETATI', W / 2, top + 69, labelFont(14), menuColors.cyan);
    drawMenuText(`SCORE: ${score}`, W / 2, top + 96, countFont(19), menuColors.paper);
    drawMenuText(`RECORD: ${hiScore}`, W / 2, top + 123, countFont(14), menuColors.gold);
  }
}

canvas.addEventListener('pointerdown', e => {
  if (storyNavigationPending) return;
  getAC();
  const rect = canvas.getBoundingClientRect();
  const width = canvas.clientWidth || rect.width;
  const height = canvas.clientHeight || rect.height;
  const scale = Math.min(width / CANVAS_W, height / CANVAS_H);
  const x = (e.clientX - rect.left - (canvas.clientLeft || 0) - (width - CANVAS_W * scale) / 2) / scale;
  const y = (e.clientY - rect.top - (canvas.clientTop || 0) - (height - CANVAS_H * scale) / 2) / scale;
  if (x < 0 || y < 0 || x > CANVAS_W || y > CANVAS_H) return;
  if (['COVER', 'STORY', 'RULES', 'POWERUPS_INFO'].includes(state)) { advanceMenuState(); return; }
  if (state === 'MODE_SELECT') {
    const opts = getModeMenuOptions(), bH = opts.length === 3 ? 62 : 74, startY = opts.length === 3 ? 112 : 140;
    const idx = Math.floor((y - startY) / (bH + 14));
    if (idx >= 0 && idx < opts.length && y <= startY + idx * (bH + 14) + bH) { modeMenuIndex = idx; advanceMenuState(); }
    return;
  }
  if (state === 'VS_MENU') {
    if (y >= 150 && y <= 224 && ((x >= 28 && x <= 158) || (x >= 180 && x <= 310))) {
      vsMenuIndex = x < CANVAS_W / 2 ? 0 : 1; advanceMenuState();
    }
    return;
  }
  if (state === 'VS_JOIN') return;
  if (state === 'VS_LOBBY') {
    if (x >= 42 && x <= CANVAS_W - 42 && y >= 182 && y <= 216 && vsIsHost) {
      vsRoundsIndex = (vsRoundsIndex + 1) % VS_ROUNDS_OPTIONS.length;
      sendVSEvent('rounds', { index: vsRoundsIndex });
    } else if (y >= 78 && y <= 172) {
      changeVSCharacter(x < CANVAS_W / 2 ? 0 : 1);
    } else if (y >= 346 && y <= 395) {
      if (vsIsHost && x >= 176 && x <= 316) startVSMatch();
      else if (vsIsHost ? x >= 22 && x <= 162 : x >= 76 && x <= 262) toggleVSReady();
    }
    return;
  }
  if (state === 'ERA_INTRO') { if (x >= (CANVAS_W - 200) / 2 && x <= (CANVAS_W + 200) / 2 && y >= 348 && y <= 394) state = 'playing'; return; }
  if (state === 'PAUSE' && x >= 55 && x <= CANVAS_W - 55) {
    if (y >= 120 && y <= 170) state = 'playing';
    else if (y >= 185 && y <= 235) void saveFromPause();
    else if (y >= 250 && y <= 300) saveStoryAndExit();
  }
});

function update() {
  frame++;
  if (shakeTime > 0) shakeTime--;
  if (state === 'VS_PLAYING') { updateVSGame(); return; }
  if (state !== 'playing') return;
  if (storyHintTicks > 0) storyHintTicks--;
  updatePlayer(); updateEnemies(); updateBombsAndExplosions();
}

function draw() {
  const hidePause = !['playing', 'PAUSE'].includes(state);
  if (btnPauseStory.hidden !== hidePause) btnPauseStory.hidden = hidePause;
  updateFighterPicker();
  ctx.save();
  if (shakeTime > 0) ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
  ctx.fillStyle = menuColors.ground; ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  if (VS_MENU_STATES.includes(state) || ['COVER', 'STORY', 'RULES', 'POWERUPS_INFO', 'CHAR_SELECT'].includes(state)) {
    drawScreens(); ctx.restore(); return;
  }
  if (state === 'VS_PLAYING') { drawVSGame(); ctx.restore(); return; }

  drawGameWorld(); drawHUD();
  if (['ERA_INTRO', 'PAUSE', 'gameover', 'VICTORY'].includes(state)) drawScreens();
  ctx.restore();
}

let lastTime = 0;
const FIXED_STEP = 1000 / 60;
let accumulator = 0;

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  let deltaTime = timestamp - lastTime;
  lastTime = timestamp;
  if (deltaTime > 250) deltaTime = 250;
  accumulator += deltaTime;
  while (accumulator >= FIXED_STEP) { update(); accumulator -= FIXED_STEP; }
  draw();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

ArcadeApi.getSession().then(user => {
  hiScore = Math.max(hiScore, ArcadeScoreManager.normalizeStats(user.stats).cyberRun);
}).catch(error => console.warn('Record non disponibile:', error));
void loadStoryProgress();
