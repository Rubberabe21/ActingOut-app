/* Pixel Punch V2 - motore isolato 512x512 / Phaser 3 con AudioManager integrato */
(() => {
  'use strict';

  // Usa il mixer condiviso: BGM 0,35 e SFX 0,85, come negli altri giochi.
  const AudioManager = window.AudioManager;
  ArcadeApi.getSession().catch(error => console.warn('[PixelPunch] Sessione non disponibile:', error));

  function savePixelPunchScore({ score, scoreRun }) {
    if (score <= 0 && !scoreRun.storyCompleted) return Promise.resolve();
    if (!scoreRun.task) {
      scoreRun.task = ArcadeScoreManager.saveGameScore({
        gameKey: 'pixelPunch', score, storyCompleted: scoreRun.storyCompleted === true, run: scoreRun
      }).catch(error => {
        scoreRun.task = null;
        throw error;
      });
    }
    return scoreRun.task;
  }

  function exitPixelPunch() {
    window.location.href = '../../hub/index.html';
  }

  function leavePixelPunchScene(scene, navigate, restore) {
    if (scene.navigationTask) return scene.navigationTask;
    scene.navigationTask = savePixelPunchScore(scene).then(navigate).catch(error => {
      scene.navigationTask = null;
      restore?.();
      throw error;
    });
    return scene.navigationTask;
  }

  function reportScoreSaveFailure(error) {
    console.warn('[PixelPunch] Salvataggio punteggio non riuscito:', error);
  }

  function playSfx(path) {
    if (!AudioManager || AudioManager.isSFXMuted()) return;
    const context = AudioManager.getContext();
    const destination = AudioManager.getSfxDestination();
    if (!context || !destination) return;
    if (context.state === 'suspended') context.resume().catch(() => {});

    const name = path.split('/').pop().replace('sfx_', '').replace('.mp3', '');
    const profiles = {
      punch:   { type: 'square', start: 320, end: 120, duration: 0.08, volume: 0.32 },
      hit:     { type: 'square', start: 520, end: 170, duration: 0.11, volume: 0.36 },
      crate:   { type: 'square', start: 210, end: 70,  duration: 0.13, volume: 0.34 },
      block:   { type: 'triangle', start: 260, end: 420, duration: 0.10, volume: 0.28 },
      hurt:    { type: 'sawtooth', start: 180, end: 45,  duration: 0.25, volume: 0.38 },
      gameover:{ type: 'sawtooth', start: 170, end: 38,  duration: 0.35, volume: 0.40 },
      special: { type: 'triangle', start: 300, end: 900, duration: 0.22, volume: 0.40 },
      pickup:  { type: 'triangle', start: 523, end: 1046,duration: 0.24, volume: 0.34 },
      win:     { type: 'triangle', start: 440, end: 880, duration: 0.30, volume: 0.36 },
      select:  { type: 'sine', start: 440, end: 660, duration: 0.08, volume: 0.24 }
    };
    const profile = profiles[name] || profiles.select;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;

    oscillator.type = profile.type;
    oscillator.frequency.setValueAtTime(profile.start, now);
    oscillator.frequency.exponentialRampToValueAtTime(profile.end, now + profile.duration);
    gain.gain.setValueAtTime(profile.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + profile.duration);
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(now);
    oscillator.stop(now + profile.duration);
  }

  if (!window.Phaser) {
    document.getElementById('arcade-boot')?.remove();
    const error = document.getElementById('boot-error');
    if (error) error.hidden = false;
    return;
  }

  const W = 512;
  const H = 512;
  const MENU_H = Math.round(W * 1747 / 1080);
  const MENU_BUTTON_Y = MENU_H - 61;
  const MENU_BUTTON_HEIGHT = 84;
  const COVER_FALLBACK_FOOTER = 78;
  const canvasContainer = document.getElementById('canvas-container');
  const coverImage = document.getElementById('arcade-boot-cover');
  const coverStart = document.getElementById('punch-cover-start');
  const menuY = y => Math.round(y * MENU_H / H);
  const PUNCH_STYLE = {
    ink: 0x111e19,
    inkHex: '#111e19',
    panel: 0x172b23,
    frame: 0x587767,
    shadow: 0x09130e,
    accent: 0x8ce99d,
    accentHex: '#8ce99d',
    accentPanel: 0x2d4439,
    pink: 0xff6bad,
    paper: 0xfff1dc,
    cream: '#fff1dc',
    mint: '#7ce0cd',
    gold: '#ffd285',
    display: '"Pixel Punch Display", "Arial Narrow", sans-serif',
    text: '"Pixel Punch Text", sans-serif'
  };

  function punchText(scene, x, y, value, size, style = {}) {
    return scene.add.text(x, y, value, {
      fontFamily: PUNCH_STYLE.text, fontSize: `${size}px`, fontStyle: '700', color: PUNCH_STYLE.cream,
      ...style
    });
  }

  function punchTitle(scene, x, y, value, size, style = {}) {
    return punchText(scene, x, y, value, size, {
      fontFamily: PUNCH_STYLE.display, fontStyle: '800', ...style
    });
  }

  function fitPunchText(text, maxWidth, maxHeight = Infinity) {
    return text.setScale(Math.min(1, maxWidth / text.width, maxHeight / text.height));
  }

  function bindIntermissionActions(scene, advance) {
    scene.actionHandler = ({ detail: action }) => {
      if (scene.started || scene.navigationTask) return;
      if (action === 'menu' || action === 'exit') {
        const navigate = action === 'menu' ? () => scene.scene.start('SelectScene') : exitPixelPunch;
        leavePixelPunchScene(scene, navigate).catch(reportScoreSaveFailure);
      } else {
        advance(action);
      }
    };
    window.addEventListener('pixelpunch-action', scene.actionHandler);
    scene.events.once('shutdown', () => window.removeEventListener('pixelpunch-action', scene.actionHandler));
  }

  function selectionHeight() {
    const { width, height } = canvasContainer.getBoundingClientRect();
    return width > 0 && height > 0 ? Math.round(W * height / width) : MENU_H;
  }

  function setPresentation(scene, height, showCover = false, layout = height === H ? 'square' : 'portrait') {
    const hasCoverFooter = showCover && !!coverStart;
    const layoutChanged = canvasContainer.dataset.punchLayout !== layout
      || canvasContainer.hasAttribute('data-punch-cover') !== hasCoverFooter;
    if (layoutChanged) {
      canvasContainer.dataset.punchLayout = layout;
      canvasContainer.toggleAttribute('data-punch-cover', hasCoverFooter);
    }

    if (layout === 'selection') height = selectionHeight();
    const { scale } = scene;
    if (layoutChanged || scale.height !== height) scale.getParentBounds();
    if (scale.height !== height) scale.setGameSize(W, height);
    else if (layoutChanged) scale.refresh();
    const camera = scene.cameras.main;
    if (camera.height !== height) camera.setViewport(0, 0, W, height);
    return height;
  }

  function punchBackdrop(scene, height = MENU_H) {
    const art = scene.add.graphics();
    art.fillStyle(PUNCH_STYLE.ink).fillRect(0, 0, W, height);
    art.fillStyle(0x233d30).fillTriangle(244, 0, W, 0, W, Math.round(height * 171 / H));
    art.fillStyle(0x292034).fillTriangle(0, Math.round(height * 359 / H), 0, height, 248, height);
    art.fillStyle(PUNCH_STYLE.accent, .20);
    for (let x = 340; x < W; x += 13) {
      for (let y = 9; y < (x - 239) / 1.65; y += 13) art.fillCircle(x, y, 2);
    }
    return art;
  }

  function punchPanel(scene, x, y, width, height, fill = PUNCH_STYLE.panel, line = PUNCH_STYLE.frame) {
    const shadow = scene.add.rectangle(4, 4, width, height, PUNCH_STYLE.shadow);
    const face = scene.add.rectangle(0, 0, width, height, fill).setStrokeStyle(2, line);
    return scene.add.container(x, y, [shadow, face]);
  }

  function punchRibbon(scene, x, y, label, width, size = 34, compact = false) {
    const ribbon = punchPanel(scene, x, y, width, compact ? 38 : 54, PUNCH_STYLE.accent, PUNCH_STYLE.paper);
    const title = punchTitle(scene, 0, 0, label, size, { color: PUNCH_STYLE.inkHex }).setOrigin(.5);
    return ribbon.add(title).setAngle(-2);
  }

  function punchButton(scene, x, y, width, height, label, onSelect, secondary = false, size = 25) {
    const fill = secondary ? PUNCH_STYLE.panel : PUNCH_STYLE.accent;
    const button = punchPanel(scene, x, y, width, height, fill, PUNCH_STYLE.paper);
    const face = button.getAt(1);
    face.setInteractive({ useHandCursor: true }).on('pointerdown', onSelect);
    const text = punchTitle(scene, 0, 0, label, size, { color: secondary ? PUNCH_STYLE.cream : PUNCH_STYLE.inkHex }).setOrigin(.5);
    return button.add(text);
  }

  const NATIVE_BACKGROUND_WIDTH = 1920;
  const NATIVE_FLOOR_WIDTH = 6800;
  const NATIVE_BACKGROUND_HEIGHT = 1000;
  const BACKGROUND_SCALE = H / NATIVE_BACKGROUND_HEIGHT;
  const WORLD_W = NATIVE_FLOOR_WIDTH * BACKGROUND_SCALE;
  const BACKGROUND_DISPLAY_W = NATIVE_BACKGROUND_WIDTH * BACKGROUND_SCALE;
  const BACKGROUND_SCROLL_FACTOR = (BACKGROUND_DISPLAY_W - W) / (WORLD_W - W);
  const WORLD_VIEW_TOP = 64;
  const WORLD_VIEW_BOTTOM = H;
  const WORLD_VIEW_HEIGHT = WORLD_VIEW_BOTTOM - WORLD_VIEW_TOP;
  const WORLD_SCALE_Y = BACKGROUND_SCALE;
  const WORLD_RENDER_TOP = 0;
  const MOVEMENT_BOTTOM = H;
  const MOVEMENT_TOP = H - 345 * BACKGROUND_SCALE;
  const LOWER_LANE_TOP = Phaser.Math.Linear(MOVEMENT_TOP, MOVEMENT_BOTTOM, 0.24);
  const BOSS_GRID_COLUMNS = 5;
  const BOSS_GRID_ROWS = 4;
  const SPECIAL_COOLDOWN = 5000;
  const ENTITY_SIZE_MULTIPLIER = 1.2 * 1.15;
  
  const ENTITY_SCALE = 2 * BACKGROUND_SCALE * ENTITY_SIZE_MULTIPLIER;
  const ENEMY_SCALE = ENTITY_SCALE * 0.9;
  const BOSS_SCALE = 2.2 * BACKGROUND_SCALE * ENTITY_SIZE_MULTIPLIER;
  const OBJECT_SCALE = 2.5 * BACKGROUND_SCALE * ENTITY_SIZE_MULTIPLIER;
  const COMBAT_SCALE = BACKGROUND_SCALE * ENTITY_SIZE_MULTIPLIER;
  const RACHE_DISPLAY_HEIGHT = 128 * ENTITY_SCALE * 0.8;
  const TAXI_DISPLAY_HEIGHT = RACHE_DISPLAY_HEIGHT * (160 / 170);
  const TAXI_DISPLAY_WIDTH = TAXI_DISPLAY_HEIGHT * (2478 / 1728);
  const ROOT = 'assets/';

  const PLAYERS = [
    { 
      key: 'cristina', file: 'cri.webp', label: 'CRISTINA', select: 'cri_select.webp', color: 0xff3e91,
      portraitBounds: [91, 12, 286, 232],
      role: 'THE FIXER',
      bio: 'Focalizzata sulla velocità. Sfreccia tra i nemici e ricarica le speciali a tempo record.',
      bonus: '⚡ +20% Velocità di movimento\n⏱️ -20% Ricarica Speciale', 
      malus: '💥 -15% Danno Attacco Base',
      speedMult: 1.20, dmgMult: 0.85, dmgTakenMult: 1.0, cdMult: 0.80, healMult: 1.0 
    },
    { 
      key: 'iris', file: 'iris.webp', label: 'IRIS', select: 'iris_select.webp', color: 0x39dfff,
      portraitBounds: [87, 12, 293, 239],
      role: 'PROMPT PADAWAN',
      bio: 'Potenza pura. Assorbe i colpi senza piegarsi e infligge danni devastanti.',
      bonus: '🥊 +25% Danno Attacco Base\n🛡️ -20% Danni Subiti', 
      malus: '🐢 -15% Velocità di movimento',
      speedMult: 0.85, dmgMult: 1.25, dmgTakenMult: 0.80, cdMult: 1.0, healMult: 1.0 
    },
    { 
      key: 'rache', file: 'rache.webp', label: 'RACHELE', select: 'rache_select.webp', color: 0xffd43b,
      portraitBounds: [87, 15, 292, 236],
      role: 'WORK MACHINE',
      bio: 'Maestra del recupero. Resiste alla pressione grazie a cure potenziate e speciali frequenti.',
      bonus: '🍕 +50% Recupero salute\n⚡ +20% Danno Base · +15% Velocità\n⏱️ −30% Ricarica Speciale',
      malus: '🛡️ Danni subiti normali',
      speedMult: 1.15, dmgMult: 1.20, dmgTakenMult: 1.0, cdMult: 0.70, healMult: 1.50
    }
  ];

  function getPlayerScale(character) {
    return character === 'iris' ? ENTITY_SCALE * 0.75 : ENTITY_SCALE * 0.8;
  }

  const ENEMY_FILES = [
    '1_stagista.webp', '2_manager.webp', '3_copywriter.webp', '4_designer.webp',
    '5_influencer.webp', '6_fonico.webp', '7_cavi.webp', '8_stylist.webp',
    '9_rider.webp', '10_monopattino.webp', '11_turisti.webp', '12_controllore.webp',
    '13_guardia.webp', '14_avvocato.webp', '15_hr.webp', '16_account.webp',
    '17_consulente.webp', '18_investor.webp', '19_techbro.webp', '20_brand.webp'
  ];
  const ENEMY_DOSSIERS = [
    [
      { name: 'LO STAGISTA ETERNO', text: 'Ha un badge provvisorio dal 2019 e combatte per conquistare una scrivania.' },
      { name: 'IL MANAGER URGENTE', text: 'Trasforma ogni richiesta in una priorità assoluta, soprattutto alle 18:29.' },
      { name: 'COPY TERMINATOR', text: 'Corregge headline inesistenti e colpisce con revisioni chilometriche.' },
      { name: 'PIXEL DESIGNER', text: 'Difende font e margini come fossero l’ultima campagna sulla Terra.' }
    ],
    [
      { name: 'INFLUENCER TAKE 99', text: 'Non lascia il set finché la luce non valorizza perfettamente il suo profilo.' },
      { name: 'IL FONICO PERMALOSO', text: 'Sente ogni rumore, tranne quando gli chiedono di abbassare il volume.' },
      { name: 'DOMATORE DI CAVI', text: 'Ha trasformato il pavimento del set in una trappola elettrica.' },
      { name: 'STYLIST DA GUERRA', text: 'Attacca chiunque osi spiegazzare un outfit già approvato.' }
    ],
    [
      { name: 'RIDER TURBO', text: 'Attraversa Via Po senza frenare e considera i pedoni semplici ostacoli.' },
      { name: 'MONOPATTINO MAD', text: 'Sbuca dal nulla sul pavè con traiettorie impossibili da prevedere.' },
      { name: 'TURISTA SELFIE', text: 'Blocca ogni passaggio pur di inquadrare la Mole nel formato giusto.' },
      { name: 'IL CONTROLLORE', text: 'Chiede il biglietto anche a chi sta salvando un progetto milionario.' }
    ],
    [
      { name: 'GUARDIA CORPORATE', text: 'Protegge l’ascensore panoramico e non accetta appuntamenti fuori agenda.' },
      { name: 'AVVOCATO COMMA 12', text: 'Lancia contratti, postille e clausole scritte troppo in piccolo.' },
      { name: 'HR SORRISO FREDDO', text: 'Ti invita a un confronto sereno mentre prepara il downsizing.' },
      { name: 'ACCOUNT ESCALATION', text: 'Rimbalza responsabilità e richieste finché la deadline non esplode.' }
    ],
    [
      { name: 'CONSULENTE PREMIUM', text: 'Presenta soluzioni costosissime a problemi che prima non esistevano.' },
      { name: 'INVESTOR SHARK', text: 'Fiuta l’incertezza e trasforma ogni esitazione in un taglio al budget.' },
      { name: 'TECHBRO DISRUPTOR', text: 'Vuole rivoluzionare il pitch con una piattaforma ancora in beta.' },
      { name: 'BRAND GUARDIAN', text: 'Boccia ogni idea che non usa esattamente il tono di voce del manuale.' }
    ]
  ];
  const BOSS_FILES = ['21_boss_creative.webp', '22_boss_regista.webp', '23_boss_tassista.webp', '24_boss_client.webp', '25_boss_ceo.webp'];
  const BOSS_NAMES = ['IL CREATIVO', 'LA REGISTA VIP', 'IL TAXISTA ARRABBIATO', 'LADY DOWNSIZE', 'IL CEO'];
  const ARENA_X = [900, 1900, 2900, 3900, 4900, 5900].map(x => x * BACKGROUND_SCALE);
  const BOSS_ARENA_INDEX = ARENA_X.length - 1;
  
  const STORY_PAGES = [
    {
      title: 'LA SCADENZA',
      subtitle: 'VENERDÌ ORE 19:00',
      text: 'È venerdì sera a Torino e mancano solo 5 ore alla scadenza improrogabile del progetto della vita.\n\nLa campagna da un milione di euro che salverà ActingOut dal fallimento e dalla vendita alla multinazionale "RAI" è pronta per l\'esportazione.'
    },
    {
      title: 'IL SABOTAGGIO',
      subtitle: 'ATTACCO SU TUTTI I FRONTI',
      text: 'Qualcuno ha piazzato trappole e ostacoli lungo l\'intera filiera!\n\nAccount spietati, troupe impazzite, controllori e rider spericolati hanno sbarrato le strade di Torino per impedire che l\'Hard Drive con il master finale arrivi a destinazione.'
    },
    {
      title: 'LA MISSIONE',
      subtitle: 'PITCH OR DIE',
      text: 'Le tre Producers Cristina, Iris e Rachele devono farsi strada a colpi di tastiera, ciak e caffè bollente.\n\nSgombera ogni area, sconfiggi i Boss di settore e consegna il .def entro la mezzanotte!'
    }
  ];

  const SCENARIO_STORIES = [
    { title: 'OPEN SPACE AGENZIA', subtitle: 'INTERNAL CHAOS', text: 'Il cliente manda i suoi Account e Manager a requisire i computer dell’ufficio per fermare l’esportazione del video. Le Producer devono farsi strada a colpi di tastiera e caffè bollente per portare via l’Hard Drive.' },
    { title: 'SET DOCKS DORA', subtitle: 'IL SET FUORI CONTROLLO', text: 'Bisogna recuperare gli ultimi girati B-roll sul set. Il Regista Capriccioso e la sua troupe sono impazziti e hanno bloccato le uscite: occorre sgomberare l’area tra faretti e cavi scoppiettanti.' },
    { title: 'TORINO CENTRO', subtitle: 'LA CORSA SU VIA PO', text: 'Attraversamento rapido della città verso il grattacielo. Controllori GTT, Rider spericolati e Turisti col selfie-stick cercano di far cadere la borsa con l’Hard Drive lungo il pavè torinese.' },
    { title: 'CORPORATE TOWER', subtitle: 'LA BUROCRAZIA', text: 'Infiltrazione nell’edificio del cliente. Bisogna farsi strada tra Guardie di sicurezza, Avvocati armati di contratti e HR spietati per prendere l’ascensore panoramico.' },
    { title: 'PENTHOUSE VIP', subtitle: 'IL PITCH FINALE', text: 'L’ultimo scontro nel salone barocco. Il CEO e il Client Boss tentano di bocciare il progetto con attacchi finanziari devastanti. La vittoria sblocca PITCH DELIVERED a un secondo dalla mezzanotte.' }
  ];

  const CRATES = [
    ['macchinetta', 'progetti'], ['luce', 'scatola'], ['prope', 'trash'],
    ['acqua', 'cestino'], ['tavolo', 'vaso']
  ];
  const PICKUPS = [
    ['pennetta_littlepoint.webp', 'ssd_midpoint.webp', 'tavoletta_bigpoint.webp'],
    ['ciak_littlepoint.webp', 'roll_midpoint.webp', 'oscar_bigpoint.webp'],
    ['gtt_littlepoint.webp', 'portafoglio_midpoint.webp', 'mole_bigpoint.webp'],
    ['USB_littlepoint.webp', 'memory_midpoint.webp', 'hd_bigpoint.webp'],
    ['orologio_littlepoint.webp', 'soldi_midpoint.webp', 'contratto_bigpoint.webp']
  ];
  const LIVES = [
    ['coffe_littlelife.webp', 'sandwich_biglife.webp'], ['lattina_littlelife.webp', 'pizza_biglife.webp'],
    ['gelato_littlelife.webp', 'toast_biglife.webp'], ['water_littlelife.webp', 'sushi_biglife.webp'],
    ['wine_littlelife.webp', 'dolci_biglife.webp']
  ];

  const POWERUPS = [
    { key: 'coffee', file: 'caffedoppio.webp', name: 'CAFFÈ DOPPIO', unlock: 1, duration: 15000, price: 700, shopDescription: '+20% velocità. Recuperi prima dopo ogni pugno.' },
    { key: 'vip', file: 'Passvip.webp', name: 'PASS VIP', unlock: 1, duration: 10000, price: 900, shopDescription: 'Subisci il 35% di danni in meno.' },
    { key: 'supercharge', file: 'supercarica.webp', name: 'SUPER CARICA', unlock: 1, duration: 10000, price: 850, shopDescription: 'Speciale subito pronta. Ricarica più breve del 35%.' },
    { key: 'doubleDamage', file: 'dannix2.webp', name: 'DANNI ×2', shopName: 'DANNI +35%', unlock: 1, duration: 10000, price: 900, shopDescription: 'Infliggi il 35% di danni in più.' },
    { key: 'vampire', file: 'vampiro.webp', name: 'VAMPIRO', unlock: 2, duration: 15000, price: 800, shopDescription: 'Recuperi 5 HP per ogni nemico sconfitto.' },
    { key: 'wave', file: 'onda.webp', name: 'ONDA COMBO', unlock: 3, duration: 15000, price: 850, shopDescription: 'Il terzo pugno libera un’onda e ha il 25% di portata in più.' },
    { key: 'poison', file: 'veleno.webp', name: 'VELENO', unlock: 4, duration: 15000, price: 950, shopDescription: 'I nemici colpiti perdono l’1% degli HP massimi al secondo (min. 1 HP).' }
  ];

  function availablePowerups(stage, excludedKey = null) {
    return POWERUPS.filter(power => power.unlock <= stage && power.key !== excludedKey);
  }

  function getShopPrice(power, stage) {
    return power.price + (stage - 1) * 100;
  }

  function optionsVisible() {
    return ['settingsModal', 'rulesModal', 'perksModal'].some(id => document.getElementById(id)?.style.display === 'flex');
  }

  const FRAME_MAP = {
    idle: [0, 1, 7], block: [2, 2, 1], walk: [3, 6, 7], atk: [7, 9, 6],
    atk_spec: [10, 12, 6], hurt: [13, 14, 10], ko: [15, 17, 7]
  };
  const ENEMY_FRAME_MAP = {
    idle: [0, 1, 5], walk: [2, 5, 7], atk: [6, 7, 5], hurt: [8, 8, 10], ko: [9, 11, 7]
  };

  function loadImage(scene, key, path) {
    scene.load.image(key, ROOT + path);
  }

  function randomMovementY() {
    const margin = 10 * BACKGROUND_SCALE;
    return Phaser.Math.Between(Math.ceil(LOWER_LANE_TOP + margin), Math.floor(MOVEMENT_BOTTOM - margin));
  }

  function makeRectTexture(scene, key, width, height, color, label = '') {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0x090617, 1).fillRect(0, 0, width, height);
    g.fillStyle(color, 1).fillRoundedRect(3, 3, width - 6, height - 6, 8);
    g.lineStyle(3, 0xffffff, 0.8).strokeRoundedRect(3, 3, width - 6, height - 6, 8);
    g.generateTexture(key, width, height);
    g.destroy();
  }

  function makeSheetTexture(scene, key, frameCount, color) {
    if (scene.textures.exists(key)) return;
    const canvas = document.createElement('canvas');
    canvas.width = 128 * frameCount;
    canvas.height = 128;
    const c = canvas.getContext('2d');
    for (let i = 0; i < frameCount; i++) {
      const x = i * 128;
      c.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      c.fillRect(x + 34, 24 + (i % 3) * 2, 60, 86);
      c.fillStyle = '#ffffff'; c.fillRect(x + 48, 43, 9, 9); c.fillRect(x + 71, 43, 9, 9);
      c.fillStyle = '#111111'; c.fillRect(x + 52, 47, 4, 4); c.fillRect(x + 72, 47, 4, 4);
      c.fillStyle = '#ffffff'; c.font = 'bold 13px monospace'; c.textAlign = 'center'; c.fillText(String(i), x + 64, 104);
    }
    scene.textures.addSpriteSheet(key, canvas, { frameWidth: 128, frameHeight: 128 });
  }

  function ensureActorSheet(scene, key, frameCount, color) {
    const texture = scene.textures.get(key);
    const source = texture?.getSourceImage?.();
    const valid = source && source.width === frameCount * 128 && source.height === 128;
    if (valid) return;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    makeSheetTexture(scene, key, frameCount, color);
  }

  function ensureShotSheet(scene, key, color) {
    const texture = scene.textures.get(key);
    const source = texture?.getSourceImage?.();
    if (source && source.width === 1024 && source.height === 256) return;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 256;
    const c = canvas.getContext('2d');
    for (let frame = 0; frame < 4; frame++) {
      c.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      c.beginPath(); c.arc(frame * 256 + 128, 128, 48 + frame * 4, 0, Math.PI * 2); c.fill();
    }
    scene.textures.addSpriteSheet(key, canvas, { frameWidth: 256, frameHeight: 256 });
  }

  function ensureEnergySheet(scene, key, color) {
    const texture = scene.textures.get(key);
    const source = texture?.getSourceImage?.();
    if (source && source.width === 768 && source.height === 256) return;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = document.createElement('canvas');
    canvas.width = 768; canvas.height = 256;
    const c = canvas.getContext('2d');
    for (let frame = 0; frame < 3; frame++) {
      c.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
      c.lineWidth = 16;
      c.beginPath(); c.arc(frame * 256 + 128, 128, 68 + frame * 10, 0, Math.PI * 2); c.stroke();
    }
    scene.textures.addSpriteSheet(key, canvas, { frameWidth: 256, frameHeight: 256 });
  }

  function fitImage(image, maxWidth, maxHeight) {
    const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
    return image.setScale(scale);
  }

  function ensureImage(scene, key, width, height, color) {
    if (!scene.textures.exists(key)) makeRectTexture(scene, key, width, height, color, key);
  }

  function addAnimations(scene, key, map = FRAME_MAP) {
    Object.entries(map).forEach(([name, [start, end, rate]]) => {
      const animKey = `${key}_${name}`;
      if (!scene.anims.exists(animKey)) {
        scene.anims.create({
          key: animKey,
          frames: scene.anims.generateFrameNumbers(key, { start, end }),
          frameRate: rate,
          repeat: ['idle', 'walk'].includes(name) ? -1 : 0
        });
      }
    });
  }

  class SelectScene extends Phaser.Scene {
    constructor() { 
      super('SelectScene'); 
      this.storyPageIndex = 0;
      this.charSelectIndex = 0;
    }

    preload() {
      this.load.on('loaderror', file => console.info(`[PixelPunchV2] asset assente, uso fallback: ${file.key}`));
      if (!coverImage?.complete) this.load.image('cover', 'assets/copertina.webp');
      loadImage(this, 'select_text', 'selezionepersonaggi/select_text.webp');
      PLAYERS.forEach(p => loadImage(this, `${p.key}_select`, `selezionepersonaggi/${p.select}`));
    }

    create() {
      if (coverImage?.naturalWidth && !this.textures.exists('cover')) {
        this.textures.addImage('cover', coverImage);
      }
      ensureImage(this, 'cover', W, MENU_H, 0x341052);
      ensureImage(this, 'select_text', 300, 66, 0x7d1dff);
      PLAYERS.forEach(p => ensureImage(this, `${p.key}_select`, 104, 190, p.color));
      this.cameras.main.setBackgroundColor(PUNCH_STYLE.inkHex);
      this.page = 'cover'; 
      this.pageObjects = this.add.container();
      
      this.actionHandler = event => this.handleAction(event.detail);
      const coverAction = () => this.advance();
      window.addEventListener('pixelpunch-action', this.actionHandler);
      coverStart?.addEventListener('click', coverAction);
      const selectionObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        if (this.page === 'select' && selectionHeight() !== this.scale.height) {
          this.showSelection(this.charSelectIndex, false);
        }
      }) : null;
      selectionObserver?.observe(canvasContainer);
      this.events.once('shutdown', () => {
        window.removeEventListener('pixelpunch-action', this.actionHandler);
        coverStart?.removeEventListener('click', coverAction);
        selectionObserver?.disconnect();
        if (coverStart) coverStart.hidden = true;
        this.coverArt = null;
      });
      
      this.input.keyboard.on('keydown-SPACE', () => this.advance());
      this.input.keyboard.on('keydown-ENTER', () => this.advance());
      this.input.keyboard.on('keydown-LEFT', () => this.navigateChar(-1));
      this.input.keyboard.on('keydown-RIGHT', () => this.navigateChar(1));
      this.input.keyboard.on('keydown-A', () => this.navigateChar(-1));
      this.input.keyboard.on('keydown-D', () => this.navigateChar(1));

      const requestedPage = this.registry.get('pixelPunchMenuPage');
      this.registry.remove('pixelPunchMenuPage');
      if (requestedPage === 'story') this.showStory(0);
      else if (requestedPage === 'rules') this.showRules();
      else this.showCover();
      this.game.events.once(Phaser.Core.Events.POST_RENDER, () => ArcadeGameShell.finishBoot?.());
    }

    clearPage() {
      this.pageObjects.removeAll(true);
      this.coverArt = null;
      if (coverStart) coverStart.hidden = true;
    }
    
    addTitle(title) {
      this.pageObjects.add(punchRibbon(this, W / 2, menuY(38), title, W - 90));
    }

    addContinue(label) {
      this.pageObjects.add(punchButton(this, W / 2, MENU_BUTTON_Y, W - 48, MENU_BUTTON_HEIGHT, label, () => this.advance()));
    }

    showCover() {
      this.page = 'cover';
      this.clearPage();
      setPresentation(this, coverStart ? MENU_H : MENU_H + COVER_FALLBACK_FOOTER, true);
      this.coverArt = fitImage(this.add.image(W / 2, MENU_H / 2, 'cover'), W, MENU_H);
      this.pageObjects.add(this.coverArt);
      if (coverStart) {
        coverStart.hidden = false;
      } else {
        this.pageObjects.add(punchButton(this, W / 2, MENU_H + COVER_FALLBACK_FOOTER / 2, 258, 56, 'INIZIA ►', () => this.advance()));
      }
    }

    showStory(index = 0) {
      this.page = 'story';
      this.storyPageIndex = index;
      this.clearPage();
      setPresentation(this, MENU_H);
      playSfx('../../assets/audio/sfx_select.mp3');

      const s = STORY_PAGES[this.storyPageIndex];
      this.pageObjects.add(punchBackdrop(this));
      this.addTitle(s.title);
      const panel = punchPanel(this, W / 2, menuY(253), W - 48, menuY(345));
      const subtitle = punchTitle(this, 44, menuY(104), s.subtitle, 30, { color: PUNCH_STYLE.accentHex });
      const copy = punchText(this, 44, menuY(144), s.text, 25, { lineSpacing: 7, wordWrap: { width: W - 88 } });
      const pageIndicator = punchTitle(this, W - 44, menuY(392), `PAGINA ${this.storyPageIndex + 1} DI ${STORY_PAGES.length}`, 21, { color: PUNCH_STYLE.gold }).setOrigin(1, .5);
      this.pageObjects.add([panel, subtitle, copy, pageIndicator]);
      this.addContinue(this.storyPageIndex < STORY_PAGES.length - 1 ? 'PAGINA SUCCESSIVA ►' : 'REGOLE DI GIOCO ►');
    }

    showRules() {
      this.page = 'rules'; 
      this.clearPage();
      setPresentation(this, MENU_H);
      playSfx('../../assets/audio/sfx_select.mp3');
      this.pageObjects.add(punchBackdrop(this));
      this.addTitle('REGOLE DI GIOCO');
      
      const cardsData = [
        {
          color: PUNCH_STYLE.accent,
          colorHex: PUNCH_STYLE.accentHex,
          title: 'JOYSTICK / MOVIMENTO',
          action: 'MUOVI LA PRODUCER IN TUTTE LE DIREZIONI',
          type: 'joy'
        },
        {
          color: 0xffd285,
          colorHex: PUNCH_STYLE.gold,
          title: 'CORSA',
          action: 'TIENI PREMUTO RUN PER MUOVERTI PIÙ VELOCE',
          type: 'btn',
          label: 'R'
        },
        {
          color: PUNCH_STYLE.pink,
          colorHex: '#ff9aca',
          title: 'ATTACCO A',
          action: 'PUGNI BASE E COMBO DEVASTANTI',
          type: 'btn',
          label: 'A'
        },
        {
          color: 0xc19bee,
          colorHex: '#d9b8ff',
          title: 'SPECIALE B',
          action: 'ATTACCO SPECIALE AD AREA AD ALTO DANNO',
          type: 'btn',
          label: 'B'
        },
        {
          color: 0x7ce0cd,
          colorHex: PUNCH_STYLE.mint,
          title: 'PARATA P',
          action: 'ATTIVA LA DIFESA PER BLOCCARE I COLPI',
          type: 'btn',
          label: 'P'
        }
      ];

      cardsData.forEach((item, i) => {
        const y = menuY(107 + i * 69);
        const cardHeight = menuY(60);
        const box = punchPanel(this, W / 2, y, W - 44, cardHeight);
        const bar = this.add.rectangle(25, y, 6, cardHeight, item.color);

        this.pageObjects.add([box, bar]);

        const iconX = 64;
        if (item.type === 'joy') {
          const outer = this.add.circle(iconX, y, 22, PUNCH_STYLE.ink).setStrokeStyle(2, item.color);
          const inner = this.add.circle(iconX - 4, y - 4, 10, PUNCH_STYLE.accent).setStrokeStyle(2, PUNCH_STYLE.paper);
          this.pageObjects.add([outer, inner]);
        } else {
          const btn = this.add.rectangle(iconX, y, 42, 42, item.color).setStrokeStyle(2, PUNCH_STYLE.paper);
          const txt = punchTitle(this, iconX, y, item.label, 25, { color: PUNCH_STYLE.inkHex }).setOrigin(.5);
          this.pageObjects.add([btn, txt]);
        }

        const title = punchTitle(this, 103, y - 29, item.title, 23, { color: item.colorHex });
        const copy = punchText(this, 103, y + 1, item.action, 19, { wordWrap: { width: W - 135 } });

        this.pageObjects.add([title, copy]);
      });

      this.addContinue('SCEGLI LA TUA PRODUCER ►');
    }

    showSelection(charIndex = 0, withSound = true) {
      this.page = 'select';
      this.charSelectIndex = (charIndex + PLAYERS.length) % PLAYERS.length;
      this.clearPage();
      const height = setPresentation(this, MENU_H, false, 'selection');
      if (withSound) playSfx('../../assets/audio/sfx_select.mp3');

      const p = PLAYERS[this.charSelectIndex];
      const inset = 16;
      const panelWidth = W - 2 * inset;
      const heroTop = 73;
      const traitHeight = 200;
      const buttonHeight = 60;
      const buttonY = height - inset - buttonHeight / 2;
      const traitsTop = buttonY - buttonHeight / 2 - 12 - traitHeight;
      const heroBottom = traitsTop - 12;
      const artTop = heroTop + 51;
      const artHeight = heroBottom - artTop - 13;
      const artY = artTop + artHeight / 2;

      const backdrop = punchBackdrop(this, height);
      const header = punchRibbon(this, 206, 34, 'SCEGLI LA TUA PRODUCER', 380, 32);
      const counter = punchTitle(this, W - inset, 34, `${this.charSelectIndex + 1} / ${PLAYERS.length}`, 24,
        { color: PUNCH_STYLE.gold }).setOrigin(1, .5);
      const portraitPanel = punchPanel(this, W / 2, (heroTop + heroBottom) / 2, panelWidth, heroBottom - heroTop, 0x291e34, p.color);
      const nameText = punchTitle(this, inset + 16, heroTop + 9, p.label, 35);
      const roleText = punchTitle(this, W - inset - 16, heroTop + 28, p.role, 21,
        { color: PUNCH_STYLE.gold }).setOrigin(1, .5);

      const portrait = this.add.image(W / 2, artY, `${p.key}_select`);
      const [x, y, width, artSourceHeight] = p.portraitBounds;
      if (portrait.width >= x + width && portrait.height >= y + artSourceHeight) {
        portrait.setOrigin((x + width / 2) / portrait.width, (y + artSourceHeight / 2) / portrait.height);
        portrait.setScale(Math.min(300 / width, artHeight / artSourceHeight));
      } else {
        fitImage(portrait, 300, artHeight);
      }

      const prevBtn = punchButton(this, inset + 44, artY, 72, 66, '‹', () => this.navigateChar(-1), true, 40);
      const nextBtn = punchButton(this, W - inset - 44, artY, 72, 66, '›', () => this.navigateChar(1), true, 40);
      this.pageObjects.add([backdrop, header, counter, portraitPanel, nameText, roleText, portrait, prevBtn, nextBtn]);

      const gap = 12;
      const traitWidth = (panelWidth - gap) / 2;
      [
        { title: '▲ BONUS', detail: p.bonus, color: PUNCH_STYLE.mint },
        { title: '▼ MALUS', detail: p.malus, color: '#ff9aca' }
      ].forEach(({ title, detail, color }, index) => {
        const left = inset + index * (traitWidth + gap);
        const detailWidth = traitWidth - 28;
        const detailText = punchText(this, left + 14, traitsTop + 49, detail, 20, {
          lineSpacing: 3, wordWrap: { width: detailWidth }
        });
        this.pageObjects.add([
          punchPanel(this, left + traitWidth / 2, traitsTop + traitHeight / 2, traitWidth, traitHeight),
          punchTitle(this, left + 14, traitsTop + 11, title, 26, { color }),
          fitPunchText(detailText, detailWidth, traitHeight - 59)
        ]);
      });

      this.pageObjects.add(punchButton(this, W / 2, buttonY, panelWidth, buttonHeight,
        `GIOCA CON ${p.label}  ►`, () => this.advance(), false, 29));
    }

    navigateChar(dir) {
      if (this.page === 'select' && !optionsVisible()) {
        this.showSelection(this.charSelectIndex + dir);
      }
    }

    advance() { 
      if (optionsVisible()) return;
      if (this.page === 'cover') this.showStory(0);
      else if (this.page === 'story') {
        if (this.storyPageIndex < STORY_PAGES.length - 1) this.showStory(this.storyPageIndex + 1);
        else this.showRules();
      }
      else if (this.page === 'rules') this.showSelection(0); 
      else if (this.page === 'select') {
        playSfx('../../assets/audio/sfx_select.mp3');
        const p = PLAYERS[this.charSelectIndex];
        this.scene.start('ScenarioIntroScene', { character: p.key, stage: 1, score: 0 });
      }
    }

    handleAction(action) { 
      if (action === 'menu') this.showCover(); 
      else if (action === 'exit') exitPixelPunch();
      else if (action === 'story') this.showStory(0); 
      else if (action === 'rules') this.showRules(); 
      else if (action === 'attack' || action === 'special') this.advance(); 
    }
  }

  class ScenarioIntroScene extends Phaser.Scene {
    constructor() { super('ScenarioIntroScene'); }

    init(data) {
      this.character = data.character || 'cristina';
      this.stage = Phaser.Math.Clamp(data.stage || 1, 1, 5);
      this.score = data.score || 0;
      this.scoreRun = data.scoreRun ?? ArcadeScoreManager.createScoreRun();
      this.navigationTask = null;
    }

    create() {
      setPresentation(this, MENU_H);
      const story = SCENARIO_STORIES[this.stage - 1];
      punchBackdrop(this);
      punchTitle(this, W / 2, menuY(51), `SCENARIO ${this.stage} DI 5`, 26, { color: PUNCH_STYLE.gold }).setOrigin(.5);
      punchRibbon(this, W / 2, menuY(114), story.title, W - 76, 37);
      punchPanel(this, W / 2, menuY(289), W - 48, menuY(239));
      punchTitle(this, 45, menuY(193), story.subtitle, 29, { color: PUNCH_STYLE.accentHex });
      punchText(this, 45, menuY(235), story.text, 24, { lineSpacing: 8, wordWrap: { width: W - 90 } });
      punchButton(this, W / 2, MENU_BUTTON_Y, W - 48, MENU_BUTTON_HEIGHT, 'INIZIA ►', () => this.startScenario());
      this.started = false;
      bindIntermissionActions(this, action => {
        if (action === 'attack' || action === 'special') this.startScenario();
      });
      this.input.keyboard.on('keydown-SPACE', () => this.startScenario());
      this.input.keyboard.on('keydown-ENTER', () => this.startScenario());
    }

    startScenario() {
      if (this.started || this.navigationTask || optionsVisible()) return;
      this.started = true;
      playSfx('../../assets/audio/sfx_select.mp3');
      const pool = Phaser.Utils.Array.Shuffle(availablePowerups(this.stage));
      const dropPowerKeys = pool.slice(0, 4).map(power => power.key);
      const offers = this.stage === 1 ? [] : pool.filter(power => this.score >= getShopPrice(power, this.stage)).slice(0, 2);
      const stageData = { character: this.character, stage: this.stage, score: this.score, scoreRun: this.scoreRun, dropPowerKeys };
      if (offers.length) this.scene.start('PowerShopScene', { ...stageData, offers });
      else this.scene.start('EnemyBriefingScene', stageData);
    }
  }

  class PowerShopScene extends Phaser.Scene {
    constructor() { super('PowerShopScene'); }

    init(data) {
      this.character = data.character;
      this.stage = data.stage;
      this.score = data.score;
      this.scoreRun = data.scoreRun;
      this.navigationTask = null;
      this.dropPowerKeys = data.dropPowerKeys;
      this.offers = data.offers;
      this.started = false;
      this.selectedIndex = this.offers.length;
      this.stickDirection = 0;
    }

    preload() {
      this.offers.forEach(power => loadImage(this, `shop_power_${power.key}`, `potenziamenti/${power.file}`));
    }

    create() {
      setPresentation(this, MENU_H);
      punchBackdrop(this);
      punchRibbon(this, W / 2, menuY(38), 'POWER SHOP', W - 108);
      punchTitle(this, W / 2, menuY(83), `SCENARIO ${this.stage}  •  CREDITI ★ ${this.score}`, 24, { color: PUNCH_STYLE.gold }).setOrigin(.5);
      punchText(this, W / 2, menuY(112), 'SCEGLI 1 BOOST PER TUTTO IL LIVELLO', 20).setOrigin(.5);

      this.choices = this.offers.map((power, index) => {
        const x = this.offers.length === 1 ? W / 2 : 138 + index * 236;
        this.add.rectangle(x + 4, menuY(256) + 4, 212, menuY(234), PUNCH_STYLE.shadow);
        const card = this.add.rectangle(x, menuY(256), 212, menuY(234), PUNCH_STYLE.panel)
          .setInteractive({ useHandCursor: true });
        card.on('pointerdown', () => this.confirmChoice(index));

        punchTitle(this, x, menuY(161), power.shopName || power.name, 24).setOrigin(.5);
        this.add.rectangle(x, menuY(217), 72, 72, PUNCH_STYLE.ink).setStrokeStyle(1, PUNCH_STYLE.frame);
        this.add.image(x, menuY(217), `shop_power_${power.key}`).setDisplaySize(64, 64);
        punchText(this, x, menuY(295), power.shopDescription, 21, {
          align: 'center', lineSpacing: 2, wordWrap: { width: 186 }
        }).setOrigin(.5);
        this.add.rectangle(x, menuY(350), 190, 36, PUNCH_STYLE.ink).setStrokeStyle(1, PUNCH_STYLE.frame);
        punchTitle(this, x, menuY(350), `COMPRA  ★ ${getShopPrice(power, this.stage)}`, 23, { color: PUNCH_STYLE.gold }).setOrigin(.5);
        return card;
      });

      const skip = punchButton(this, W / 2, MENU_BUTTON_Y - 36, W - 64, MENU_BUTTON_HEIGHT - 8,
        'SALTA ►', () => this.confirmChoice(this.offers.length), true, 28);
      this.choices.push(skip.getAt(1));
      this.showSelection();
      punchText(this, W / 2, MENU_H - 26, 'TOCCA UN BOOST PER ACQUISTARLO', 20).setOrigin(.5);

      bindIntermissionActions(this, action => {
        if (action === 'attack') this.confirmChoice(this.selectedIndex);
      });
      this.input.keyboard.on('keydown-LEFT', () => this.navigate(-1));
      this.input.keyboard.on('keydown-RIGHT', () => this.navigate(1));
      this.input.keyboard.on('keydown-A', () => this.navigate(-1));
      this.input.keyboard.on('keydown-D', () => this.navigate(1));
      this.input.keyboard.on('keydown-ENTER', () => this.confirmChoice(this.selectedIndex));
      this.input.keyboard.on('keydown-SPACE', () => this.confirmChoice(this.selectedIndex));
    }

    update() {
      const x = window.PixelPunchInput?.x || 0;
      if (Math.abs(x) < 0.3) this.stickDirection = 0;
      if (Math.abs(x) >= 0.6 && Math.sign(x) !== this.stickDirection) {
        this.stickDirection = Math.sign(x);
        this.navigate(this.stickDirection);
      }
    }

    navigate(direction) {
      if (this.started || this.navigationTask || optionsVisible()) return;
      const count = this.choices.length;
      this.selectedIndex = (this.selectedIndex + direction + count) % count;
      this.showSelection();
      playSfx('../../assets/audio/sfx_select.mp3');
    }

    showSelection() {
      this.choices.forEach((card, index) => {
        const selected = index === this.selectedIndex;
        card.setFillStyle(selected ? PUNCH_STYLE.accentPanel : PUNCH_STYLE.panel);
        card.setStrokeStyle(selected ? 4 : 2, selected ? PUNCH_STYLE.accent : PUNCH_STYLE.frame);
      });
    }

    confirmChoice(index) {
      if (this.started || this.navigationTask || optionsVisible()) return;
      const power = this.offers[index];
      if (power) {
        const cost = getShopPrice(power, this.stage);
        if (this.score < cost) return;
        this.score -= cost;
        playSfx('../../assets/audio/sfx_pickup.mp3');
      }
      this.started = true;
      this.scene.start('EnemyBriefingScene', {
        character: this.character, stage: this.stage, score: this.score, scoreRun: this.scoreRun,
        stagePower: power?.key ?? null, dropPowerKeys: this.dropPowerKeys
      });
    }
  }


  class EnemyBriefingScene extends Phaser.Scene {
    constructor() { super('EnemyBriefingScene'); }

    init(data) {
      this.character = data.character || 'cristina';
      this.stage = Phaser.Math.Clamp(data.stage || 1, 1, 5);
      this.score = data.score || 0;
      this.scoreRun = data.scoreRun;
      this.navigationTask = null;
      this.stagePower = data.stagePower || null;
      this.dropPowerKeys = data.dropPowerKeys || [];
      this.started = false;
    }

    preload() {
      const firstEnemy = (this.stage - 1) * 4;
      for (let i = 0; i < 4; i++) {
        this.load.spritesheet(`brief_enemy_${firstEnemy + i}`, ROOT + `cattivi/${ENEMY_FILES[firstEnemy + i]}`, {
          frameWidth: 128, frameHeight: 128
        });
      }
    }

    create() {
      setPresentation(this, MENU_H);
      const dossier = ENEMY_DOSSIERS[this.stage - 1];
      punchBackdrop(this);
      punchRibbon(this, W / 2, menuY(30), 'DOSSIER MINACCE', W - 96, 29, true);
      punchTitle(this, W / 2, menuY(63), `SCENARIO ${this.stage} — NEMICI AVVISTATI`, 23, { color: PUNCH_STYLE.gold }).setOrigin(.5);

      dossier.forEach((enemyInfo, index) => {
        const y = menuY(116 + index * 90);
        const cardHeight = menuY(76);
        const spriteKey = `brief_enemy_${(this.stage - 1) * 4 + index}`;
        punchPanel(this, W / 2, y, W - 48, cardHeight);
        this.add.rectangle(25, y, 5, cardHeight, index % 2 ? PUNCH_STYLE.frame : PUNCH_STYLE.pink);
        this.add.rectangle(65, y, 62, 62, PUNCH_STYLE.ink).setStrokeStyle(1, PUNCH_STYLE.frame);
        ensureActorSheet(this, spriteKey, 12, 0xd13757 + (index + 1) * 1600);
        this.add.sprite(65, y, spriteKey, 0).setDisplaySize(70, 70);
        const title = punchTitle(this, 107, y - 41, enemyInfo.name, 25, { color: '#ff9aca' });
        const copyWidth = W - 140;
        const copy = punchText(this, 107, y - 6, enemyInfo.text, 20, { lineSpacing: 4, wordWrap: { width: copyWidth } });
        const textGap = copy.y - title.y;
        const textInset = 8;
        fitPunchText(copy, copyWidth, cardHeight - textGap - 2 * textInset);
        copy.y = Math.min(copy.y, y + cardHeight / 2 - textInset - copy.displayHeight);
        title.y = copy.y - textGap;
      });

      punchButton(this, W / 2, MENU_BUTTON_Y, W - 48, MENU_BUTTON_HEIGHT, 'ENTRA IN AZIONE ►', () => this.startGame());

      bindIntermissionActions(this, action => {
        if (action === 'attack' || action === 'special') this.startGame();
      });
      this.input.keyboard.on('keydown-SPACE', () => this.startGame());
      this.input.keyboard.on('keydown-ENTER', () => this.startGame());
    }

    startGame() {
      if (this.started || this.navigationTask || optionsVisible()) return;
      this.started = true;
      playSfx('../../assets/audio/sfx_select.mp3');
      this.scene.start('GameScene', {
        character: this.character, stage: this.stage, score: this.score, scoreRun: this.scoreRun,
        stagePower: this.stagePower, dropPowerKeys: this.dropPowerKeys
      });
    }
  }

  class GameScene extends Phaser.Scene {
    constructor() { super('GameScene'); }

    init(data) {
      this.character = data.character || 'cristina';
      this.playerStats = PLAYERS.find(p => p.key === this.character) || PLAYERS[0];
      this.stage = Phaser.Math.Clamp(data.stage || 1, 1, 5);
      this.score = data.score || 0;
      this.scoreRun = data.scoreRun;
      this.stagePower = data.stagePower || null;
      this.dropPowerKeys = data.dropPowerKeys || [];
      this.hp = 100;
      this.arenaIndex = 0;
      this.arenaLocked = false;
      this.arenaQuota = 0;
      this.arenaSpawned = 0;
      this.arenaDefeated = 0;
      this.lastSpawnSide = Phaser.Math.Between(0, 1) ? 'left' : 'right';
      this.bossSpawned = false;
      this.arenaRunId = 0;
      this.stageEnded = false;
      this.bossDefeated = false;
      this.attackBusy = false;
      this.isGuarding = false;
      this.isPausedState = false;
      this.optionsOpen = false;
      this.pausedForOptions = false;
      this.gameTime = 0;
      this.comboStep = 0;
      this.comboExpires = 0;
      this.specialReadyAt = 0;
      this.navigationTask = null;
      this.bossHazards = [];
      this.activePowers = {};
      this.nextTimedDropAt = 12000;
      this.timedDropCounter = 0;
    }

    preload() {
      this.load.on('loaderror', file => console.info(`[PixelPunchV2] asset assente, uso fallback: ${file.key}`));
      const s = this.stage;

      [`bg_${s}`, `floor_${s}`].forEach(key => {
        if (this.textures.exists(key)) this.textures.remove(key);
      });
      for (let i = 0; i < 2; i++) {
        if (this.textures.exists(`crate_${i}_whole`)) this.textures.remove(`crate_${i}_whole`);
        if (this.textures.exists(`crate_${i}_broken1`)) this.textures.remove(`crate_${i}_broken1`);
        if (this.textures.exists(`crate_${i}_broken2`)) this.textures.remove(`crate_${i}_broken2`);
        if (this.textures.exists(`life_${i}`)) this.textures.remove(`life_${i}`);
      }
      for (let i = 0; i < 3; i++) {
        if (this.textures.exists(`point_${i}`)) this.textures.remove(`point_${i}`);
      }
      loadImage(this, `bg_${s}`, `sfondi/scenario_${s}_BG.webp`);
      loadImage(this, `floor_${s}`, `sfondi/scenario_${s}_strada.webp`);
      ['gameover', 'go', 'lock_warning', 'overhead_player', 'stageclear'].forEach(key => loadImage(this, key, `grafichegioco/${key}.webp`));
      ['aurea', 'dustcloud', 'hitspark'].forEach(effect => {
        for (let frame = 1; frame <= 3; frame++) {
          const key = `${effect}_${frame}`;
          if (!this.textures.exists(key)) loadImage(this, key, `colpi/${effect}${frame}.webp`);
        }
      });
      if (!this.textures.exists(this.character)) {
        this.load.spritesheet(this.character, ROOT + `player/${this.playerStats.file}`, {
          frameWidth: 128,
          frameHeight: 128
        });
      }
      POWERUPS.forEach(power => {
        if (!this.textures.exists(`power_${power.key}`)) loadImage(this, `power_${power.key}`, `potenziamenti/${power.file}`);
      });
      if (!this.textures.exists(`energy_${this.character}`)) {
        this.load.spritesheet(`energy_${this.character}`, ROOT + `potenziamenti/${{
          cristina: 'energiacri.webp', iris: 'energiairis.webp', rache: 'energiarache.webp'
        }[this.character]}`, { frameWidth: 256, frameHeight: 256 });
      }
      
      // Le animazioni di Phaser sopravvivono alla scena e mantengono i riferimenti ai fotogrammi.
      for (let i = 0; i < 4; i++) {
        const enemyNumber = (s - 1) * 4 + i;
        const key = `enemy_${enemyNumber + 1}`;
        if (!this.textures.exists(key)) {
          this.load.spritesheet(key, ROOT + `cattivi/${ENEMY_FILES[enemyNumber]}`, { frameWidth: 128, frameHeight: 128 });
        }
      }
      if (!this.textures.exists(`boss_${s}`)) {
        this.load.spritesheet(`boss_${s}`, ROOT + `boss/${BOSS_FILES[s - 1]}`, { frameWidth: 128, frameHeight: 128 });
      }
      if (s !== 3 && !this.textures.exists(`boss_shot_${s}`)) {
        this.load.spritesheet(`boss_shot_${s}`, ROOT + `shot/boss${s}.webp`, { frameWidth: 256, frameHeight: 256 });
      }

      CRATES[s - 1].forEach((name, i) => {
        const base = `oggettidistruttibili/Scenario${s}/${name}_crate_`;
        loadImage(this, `crate_${i}_whole`, base + 'whole.webp');
        const separator = s === 1 ? '' : '_';
        loadImage(this, `crate_${i}_broken1`, base + `broken${separator}1.webp`);
        loadImage(this, `crate_${i}_broken2`, base + `broken${separator}2.webp`);
      });
      PICKUPS[s - 1].forEach((file, i) => loadImage(this, `point_${i}`, `raccoglibili/Scenario${s}/${file}`));
      LIVES[s - 1].forEach((file, i) => loadImage(this, `life_${i}`, `vite/Scenario${s}/${file}`));

      if (s === 3) {
        loadImage(this, 'taxi_vehicle', 'cattivi/taxi.webp');
      }
    }

    create() {
      setPresentation(this, H);
      this.time.paused = false;
      this.createFallbacks();
      this.createAnimations();
      
      this.physics.world.setBounds(0, MOVEMENT_TOP, WORLD_W, MOVEMENT_BOTTOM - MOVEMENT_TOP);
      
      this.createWorld();
      this.createPlayer();
      this.createObjects();
      this.createHud();
      this.bindControls();
      this.applyPurchasedPower();
      if (this.stage === 1) {
        const help = this.add.text(W / 2, 156, 'JOYSTICK  ·  A COLPISCI  ·  B SPECIALE', {
          fontFamily: 'monospace', fontSize: '13px', color: '#ffffff', fontStyle: 'bold',
          backgroundColor: '#21072f', padding: { x: 10, y: 8 }
        }).setOrigin(0.5).setScrollFactor(0).setDepth(14000);
        this.time.delayedCall(5000, () => help.destroy());
      }

      this.cameras.main.setBounds(0, 0, WORLD_W, H);
      this.cameras.main.startFollow(this.player, true, 0.12, 0.12, -55, 0);
      this.cameras.main.setDeadzone(115, 250);
      this.cameras.main.fadeIn(250);
      
      this.actionHandler = event => this.handleExternalAction(event.detail);
      window.addEventListener('pixelpunch-action', this.actionHandler);
      this.events.once('shutdown', () => window.removeEventListener('pixelpunch-action', this.actionHandler));
      if (document.hidden) this.handleExternalAction('focus-loss');
    }

    createFallbacks() {
      ensureImage(this, `bg_${this.stage}`, NATIVE_BACKGROUND_WIDTH, NATIVE_BACKGROUND_HEIGHT, 0x24123c);
      ensureImage(this, `floor_${this.stage}`, NATIVE_FLOOR_WIDTH, NATIVE_BACKGROUND_HEIGHT, 0x321b47);
      ensureImage(this, 'gameover', 280, 100, 0xc71950);
      ensureImage(this, 'go', 150, 70, 0x25d987);
      ensureImage(this, 'lock_warning', 240, 80, 0xff8b19);
      ensureImage(this, 'overhead_player', 38, 24, 0xffffff);
      ensureImage(this, 'stageclear', 285, 100, 0x25b7ff);
      ['aurea', 'dustcloud', 'hitspark'].forEach((effect, effectIndex) => {
        for (let frame = 1; frame <= 3; frame++) {
          ensureImage(this, `${effect}_${frame}`, 243, 256, [0x8f52ff, 0xc9a27a, 0xffea00][effectIndex]);
        }
      });
      
      ensureActorSheet(this, this.character, 18, this.playerStats.color);
      
      const startEnemy = (this.stage - 1) * 4 + 1;
      for (let i = startEnemy; i < startEnemy + 4; i++) {
        ensureActorSheet(this, `enemy_${i}`, 12, 0xd13757 + i * 1200);
      }
      ensureActorSheet(this, `boss_${this.stage}`, 18, 0x8c2cff + this.stage * 1600);
      if (this.stage !== 3) ensureShotSheet(this, `boss_shot_${this.stage}`, 0xff4b85 + this.stage * 1200);

      CRATES[this.stage - 1].forEach((_, i) => {
        ensureImage(this, `crate_${i}_whole`, 66, 66, 0xa3612c);
        ensureImage(this, `crate_${i}_broken1`, 66, 66, 0x81512e);
        ensureImage(this, `crate_${i}_broken2`, 66, 66, 0x4f3429);
      });
      [0x56f7ff, 0xffdb42, 0xff54b3].forEach((color, i) => ensureImage(this, `point_${i}`, 40, 40, color));
      [0x5cff72, 0x39ffbc].forEach((color, i) => ensureImage(this, `life_${i}`, 40, 40, color));
      POWERUPS.forEach((power, index) => ensureImage(this, `power_${power.key}`, 64, 64, 0x7b32d5 + index * 900));
      ensureEnergySheet(this, `energy_${this.character}`, this.playerStats.color);
      if (this.stage === 3) ensureImage(this, 'taxi_vehicle', 120, 50, 0xffea00);
    }

    createAnimations() {
      addAnimations(this, this.character);
      const energyAnim = `energy_${this.character}_pulse`;
      if (!this.anims.exists(energyAnim)) {
        this.anims.create({ key: energyAnim, frames: this.anims.generateFrameNumbers(`energy_${this.character}`, { start: 0, end: 2 }), frameRate: 8, repeat: -1 });
      }
      const startEnemy = (this.stage - 1) * 4 + 1;
      for (let i = startEnemy; i < startEnemy + 4; i++) {
        addAnimations(this, `enemy_${i}`, ENEMY_FRAME_MAP);
      }
      addAnimations(this, `boss_${this.stage}`);
      if (this.stage !== 3) {
        const shotAnim = `boss_shot_${this.stage}_fly`;
        if (!this.anims.exists(shotAnim)) {
          this.anims.create({ key: shotAnim, frames: this.anims.generateFrameNumbers(`boss_shot_${this.stage}`, { start: 0, end: 3 }), frameRate: 9, repeat: -1 });
        }
      }
    }

    createWorld() {
      this.farBg = this.add.image(0, WORLD_RENDER_TOP, `bg_${this.stage}`)
        .setOrigin(0, 0)
        .setScale(BACKGROUND_SCALE)
        .setScrollFactor(BACKGROUND_SCROLL_FACTOR)
        .setDepth(-20);
      this.floor = this.add.image(0, WORLD_RENDER_TOP, `floor_${this.stage}`)
        .setOrigin(0)
        .setScale(BACKGROUND_SCALE)
        .setDepth(-10);
      ARENA_X.forEach((x, i) => {
        this.add.text(x, MOVEMENT_TOP + 12, i === BOSS_ARENA_INDEX ? 'BOSS' : `LOCK ${i + 1}`, {
          fontFamily: 'monospace', fontSize: '11px', color: '#ffffff66'
        }).setOrigin(0.5).setDepth(MOVEMENT_TOP + 12);
      });
    }

    createPlayer() {
      const startY = Phaser.Math.Linear(MOVEMENT_TOP, MOVEMENT_BOTTOM, 0.65);
      this.player = this.physics.add.sprite(100, startY, this.character, 0)
        .setOrigin(0.5, 1)
        .setScale(getPlayerScale(this.character))
        .setVisible(true)
        .setActive(true)
        .setAlpha(1);
      this.player.setDepth(this.player.y);
      this.player.clearTint();
      
      this.player.setCollideWorldBounds(true);
      this.player.body.onWorldBounds = true;
      
      this.player.body.setSize(50, 32).setOffset(39, 96).setAllowGravity(false);
      this.player.body.enable = true;
      this.player.body.reset(100, startY);
      this.player.speed = 210 * BACKGROUND_SCALE * (this.playerStats.speedMult || 1.0);
      this.player.facing = 1;
      this.player.invulnerableUntil = 0;
      this.bindActorAnimationEvents(this.player, this.character, 17, true);
      this.player.play(`${this.character}_idle`);

      this.playerOverhead = this.add.image(this.player.x, this.player.y - this.player.displayHeight - 8, 'overhead_player')
        .setDisplaySize(34, 36)
        .setTint(this.playerStats.color)
        .setDepth(this.player.y + 1);
      this.tweens.add({
        targets: this.playerOverhead,
        scaleX: this.playerOverhead.scaleX * 1.08,
        scaleY: this.playerOverhead.scaleY * 1.08,
        duration: 340,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
      this.time.delayedCall(3000, () => {
        if (!this.playerOverhead?.active) return;
        this.tweens.killTweensOf(this.playerOverhead);
        this.tweens.add({
          targets: this.playerOverhead,
          alpha: 0,
          duration: 220,
          onComplete: () => {
            this.playerOverhead?.destroy();
            this.playerOverhead = null;
          }
        });
      });
    }

    createObjects() {
      this.enemies = this.physics.add.group();
      this.crates = this.physics.add.group({ immovable: true });
      this.pickupGroup = this.physics.add.group({ allowGravity: false });
      const positions = [500, 1050, 1550, 2150, 2700, 3300, 3850, 4450, 5000, 5550, 6150, 6550]
        .map(x => x * BACKGROUND_SCALE);
      positions.forEach((x, i) => {
        const variant = i % 2;
        const crate = this.crates.create(x, randomMovementY(), `crate_${variant}_whole`).setOrigin(0.5, 1);
        crate.hp = 3; crate.variant = variant;
        crate.assetName = CRATES[this.stage - 1][variant];
        crate.isCoffeeMachine = this.stage === 1 && variant === 0;
        this.resizeCrate(crate, `crate_${variant}_whole`);
      });
      this.physics.add.collider(this.player, this.crates);
      
      this.physics.add.overlap(this.player, this.pickupGroup, this.collectPickup, undefined, this);
    }

    resizeCrate(crate, textureKey) {
      const frame = this.textures.getFrame(textureKey);
      let multiplier = crate.isCoffeeMachine ? 1.15 : 1;
      if (this.stage === 2 && crate.variant === 0) {
        multiplier *= 2;
      }
      if (crate.assetName === 'cestino') multiplier *= 0.7;
      if (crate.assetName === 'acqua') multiplier *= 1.3;
      const maxDimension = 54 * OBJECT_SCALE * multiplier;
      const scale = maxDimension / Math.max(frame.width, frame.height);
      const width = frame.width * scale;
      const height = frame.height * scale;
      crate.setDisplaySize(width, height);
      crate.body.setSize(frame.width * 0.7, frame.height * 0.25);
      crate.body.setOffset(frame.width * 0.15, frame.height * 0.75);
    }

    createHud() {
      this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(10000);
      const playerColor = this.playerStats.color;
      this.hudBack = this.add.rectangle(0, 0, W, 62, PUNCH_STYLE.ink, 0.96)
        .setOrigin(0, 0)
        .setStrokeStyle(2, PUNCH_STYLE.frame);

      this.leftHudPanel = this.add.rectangle(101, 31, 190, 48, PUNCH_STYLE.panel).setStrokeStyle(1, PUNCH_STYLE.frame);
      this.centerHudPanel = this.add.rectangle(W / 2, 31, 104, 48, PUNCH_STYLE.accentPanel).setStrokeStyle(1, PUNCH_STYLE.frame);
      this.rightHudPanel = this.add.rectangle(W - 101, 31, 190, 48, PUNCH_STYLE.panel).setStrokeStyle(1, PUNCH_STYLE.frame);

      this.hpLabel = punchTitle(this, 13, 9, `♥ ${this.playerStats.label}`, 17);
      this.hpValueText = punchText(this, 189, 12, '100 HP', 13, { color: PUNCH_STYLE.cream }).setOrigin(1, 0);
      this.hpBack = this.add.rectangle(13, 38, 176, 13, 0x260817).setOrigin(0, 0.5)
        .setStrokeStyle(1, 0xffffff, 0.25);
      this.hpBar = this.add.rectangle(15, 38, 172, 9, playerColor).setOrigin(0, 0.5);
      this.hpShine = this.add.rectangle(16, 35, 168, 2, 0xffffff, 0.38).setOrigin(0, 0.5);

      this.stageText = punchTitle(this, W / 2, 31, `STAGE ${this.stage}/5\nFIGHT 1/5`, 17, { align: 'center' }).setOrigin(.5);

      this.scoreText = punchTitle(this, W - 13, 7, '', 22, { color: PUNCH_STYLE.gold }).setOrigin(1, 0);
      this.specialLabel = punchTitle(this, W - 13, 34, 'SPECIAL', 13, { color: PUNCH_STYLE.accentHex }).setOrigin(1, .5);
      this.specialBack = this.add.rectangle(W - 13, 47, 90, 8, PUNCH_STYLE.accentPanel).setOrigin(1, 0.5)
        .setStrokeStyle(1, PUNCH_STYLE.accent, 0.28);
      this.specialBar = this.add.rectangle(W - 101, 47, 86, 4, PUNCH_STYLE.accent).setOrigin(0, 0.5);
      this.powerStatusBack = this.add.rectangle(8, 67, 238, 43, PUNCH_STYLE.panel, 0.98)
        .setOrigin(0, 0).setStrokeStyle(2, PUNCH_STYLE.accent).setScrollFactor(0).setDepth(10002);
      this.powerStatusTitle = punchTitle(this, 17, 70, '⚡ BOOST ATTIVO', 15, { color: PUNCH_STYLE.accentHex }).setScrollFactor(0).setDepth(10003);
      this.powerStatusText = punchTitle(this, 17, 88, '', 17, {
        color: PUNCH_STYLE.cream, wordWrap: { width: W - 34 }
      }).setScrollFactor(0).setDepth(10003);

      this.hud.add([
        this.hudBack, this.leftHudPanel, this.centerHudPanel, this.rightHudPanel,
        this.hpLabel, this.hpBack, this.hpBar, this.hpShine, this.hpValueText,
        this.stageText, this.scoreText, this.specialLabel, this.specialBack, this.specialBar
      ]);
      this.refreshHud();
    }

    bindControls() {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = this.input.keyboard.addKeys('W,A,S,D,J,K,L,P');
      this.runKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
      this.input.keyboard.on('keydown-J', () => {
        if (this.optionsOpen) return;
        if (this.isPausedState) this.resumeGame();
        else this.normalAttack();
      });
      this.input.keyboard.on('keydown-K', () => this.specialAttack());
      this.input.keyboard.on('keydown-L', () => this.toggleGuard());
      this.input.keyboard.on('keydown-P', () => this.togglePause());
    }

    isPowerActive(key) {
      return this.stagePower === key || (this.activePowers[key] || 0) > this.gameTime;
    }

    applyPurchasedPower() {
      if (!this.stagePower) return;
      const power = POWERUPS.find(item => item.key === this.stagePower);
      if (!power) return;
      this.showPowerNotice(`${power.shopName || power.name} ATTIVO • TUTTO LO SCENARIO`);
      if (power.key === 'supercharge') {
        this.specialReadyAt = 0;
        this.createEnergyAura();
      }
      if (power.key === 'vip') this.createVipAura();
    }

    showPowerNotice(message) {
      const text = punchTitle(this, W / 2, 76, message, 19, {
        color: PUNCH_STYLE.inkHex, backgroundColor: PUNCH_STYLE.accentHex, padding: { x: 10, y: 6 }
      }).setOrigin(.5).setScrollFactor(0).setDepth(15000);
      this.tweens.add({ targets: text, alpha: 0, y: 62, delay: 900, duration: 350, onComplete: () => text.destroy() });
    }

    activatePower(power) {
      this.activePowers[power.key] = this.gameTime + power.duration;
      this.showPowerNotice(`${power.name} • ${Math.round(power.duration / 1000)} SEC`);
      if (power.key === 'supercharge') {
        this.specialReadyAt = 0;
        this.createEnergyAura();
      }
      if (power.key === 'vip') this.createVipAura();
    }

    createEnergyAura() {
      this.energyAura?.destroy();
      this.energyAura = this.add.sprite(this.player.x, this.player.y - this.player.displayHeight * 0.48 - 26, `energy_${this.character}`)
        .setScale(0.62 * ENTITY_SIZE_MULTIPLIER)
        .setDepth(this.player.y - 1)
        .setAlpha(0.9)
        .play(`energy_${this.character}_pulse`);
    }

    createVipAura() {
      this.vipAura?.destroy();
      this.vipAura = this.add.graphics().setDepth(this.player.y - 2);
    }

    updatePowerEffects(time) {
      const statuses = [];
      if (this.stagePower) {
        const purchased = POWERUPS.find(power => power.key === this.stagePower);
        if (purchased) statuses.push(`${purchased.shopName || purchased.name} ∞`);
      }
      POWERUPS.forEach(power => {
        const remaining = (this.activePowers[power.key] || 0) - time;
        if (remaining > 0) statuses.push(`${power.name} ${Math.ceil(remaining / 1000)}s`);
      });
      const hasStatuses = statuses.length > 0;
      this.powerStatusBack?.setVisible(hasStatuses);
      this.powerStatusTitle?.setVisible(hasStatuses);
      const statusText = this.powerStatusText?.setVisible(hasStatuses);
      const statusLine = statuses.join('  •  ');
      if (statusText && statusText.text !== statusLine) {
        statusText.setText(statusLine);
        this.powerStatusBack.setSize(Math.max(238, statusText.width + 18), Math.max(43, statusText.height + 26));
      }
      if (this.energyAura?.active) {
        if (!this.isPowerActive('supercharge') || this.stagePower === 'supercharge') {
          if (!this.isPowerActive('supercharge')) { this.energyAura.destroy(); this.energyAura = null; }
        }
        if (this.energyAura?.active) {
          this.energyAura.setPosition(this.player.x, this.player.y - this.player.displayHeight * 0.48 - 26);
          this.energyAura.setDepth(Math.round(this.player.y) - 1);
        }
      }
      if (this.vipAura?.active) {
        if (!this.isPowerActive('vip')) { this.vipAura.destroy(); this.vipAura = null; }
        else {
          const { x, y, displayHeight } = this.player;
          const centerY = y - displayHeight / 2;
          const radius = displayHeight * 0.46;
          const pulse = 0.16 + (Math.sin(time / 90) + 1) * 0.08;
          this.vipAura.clear().fillStyle(0xffea00, pulse).fillCircle(x, centerY, radius);
          this.vipAura.lineStyle(4, 0xffffff, 0.75).strokeCircle(x, centerY, radius);
          this.vipAura.setDepth(Math.round(y) - 2);
        }
      }

      this.enemies?.getChildren().forEach(enemy => {
        if (!enemy.active || !enemy.poisonUntil) return;
        if (time >= enemy.poisonUntil) {
          enemy.poisonUntil = 0;
          enemy.clearTint();
          return;
        }
        enemy.setTint(Math.floor(time / 130) % 2 ? 0xbb55ff : 0x7130a8);
        if (time >= (enemy.nextPoisonTick || 0)) {
          enemy.nextPoisonTick = time + 1000;
          const rate = this.stagePower === 'poison' ? 0.01 : 0.03;
          this.damageEnemy(enemy, Math.max(1, enemy.maxHp * rate), true);
        }
      });
    }

    updateTimedDrops(time) {
      if (time < this.nextTimedDropAt || this.stageEnded) return;
      this.timedDropCounter++;
      this.nextTimedDropAt = time + Phaser.Math.Between(14000, 19000);
      const dropLife = this.timedDropCounter % 3 === 0;
      const cameraLeft = this.cameras.main.scrollX;
      const x = Phaser.Math.Clamp(this.player.x + Phaser.Math.Between(-150, 150), cameraLeft + 55, cameraLeft + W - 55);
      const y = randomMovementY();

      let pickup;
      if (dropLife) {
        const lifeIndex = Math.random() < 0.72 ? 0 : 1;
        pickup = this.pickupGroup.create(x, y, `life_${lifeIndex}`).setDisplaySize(46, 46);
        pickup.kind = 'life'; pickup.value = lifeIndex === 1 ? 100 : 25;
      } else {
        const pool = availablePowerups(this.stage, this.stagePower)
          .filter(power => !this.dropPowerKeys.length || this.dropPowerKeys.includes(power.key));
        if (!pool.length) return;
        const power = Phaser.Math.RND.pick(pool);
        pickup = this.pickupGroup.create(x, y, `power_${power.key}`).setDisplaySize(48, 48);
        pickup.kind = 'power'; pickup.powerKey = power.key;
      }
      pickup.setOrigin(0.5, 1).setDepth(y);
      pickup.body.setCircle(Math.min(pickup.frame.width, pickup.frame.height) * 0.35);
      this.tweens.add({ targets: pickup, y: y - 9, duration: 420, yoyo: true, repeat: -1 });
      this.time.delayedCall(11000, () => { if (pickup?.active && !pickup.collecting) pickup.destroy(); });
    }

    togglePause() {
      if (this.stageEnded || this.optionsOpen) return;
      if (this.isPausedState) {
        this.resumeGame();
      } else {
        this.pauseGame();
      }
    }

    pauseGame(showOverlay = true) {
      if (this.isPausedState || this.stageEnded) return;
      this.isPausedState = true;
      this.stopGuard();
      this.player.setVelocity(0);
      this.physics.pause();
      this.time.paused = true;
      this.pausedAnimations = [this.player, ...this.enemies.getChildren(), this.energyAura,
        ...this.bossHazards.map(hazard => hazard.sprite)]
        .filter(actor => actor?.anims?.isPlaying);
      this.pausedAnimations.forEach(actor => actor.anims.pause());
      if (showOverlay) this.showPauseOverlay();
    }

    showPauseOverlay() {
      this.pauseOverlay = this.add.container(0, 0).setScrollFactor(0).setDepth(30000);
      const bg = this.add.rectangle(W / 2, H / 2, W, H, PUNCH_STYLE.ink, 0.84).setInteractive();
      const panel = punchPanel(this, W / 2, H / 2, W - 80, 146);
      const text = punchRibbon(this, W / 2, H / 2 - 33, 'GIOCO IN PAUSA', 275, 34);
      const sub = punchButton(this, W / 2, H / 2 + 40, W - 112, 50, 'RIPRENDI ►', () => this.resumeGame(), true, 22);
      bg.on('pointerdown', () => this.resumeGame());
      this.pauseOverlay.add([bg, panel, text, sub]);
    }

    resumeGame() {
      if (!this.isPausedState || this.optionsOpen || this.navigationTask) return;
      this.isPausedState = false;
      this.physics.resume();
      this.time.paused = false;
      this.pausedAnimations?.forEach(actor => {
        if (actor.active) actor.anims.resume();
      });
      this.pausedAnimations = [];
      if (this.pauseOverlay) {
        this.pauseOverlay.destroy();
        this.pauseOverlay = null;
      }
    }

    handleExternalAction(action) {
      if (this.navigationTask) return;
      if (action === 'focus-loss') {
        if (this.stageEnded) return;
        this.input.keyboard.resetKeys();
        if (this.pausedForOptions) {
          this.pausedForOptions = false;
          this.showPauseOverlay();
        } else {
          this.pauseGame();
        }
        return;
      }
      if (action === 'options-open') {
        this.optionsOpen = true;
        this.pausedForOptions = !this.isPausedState && !this.stageEnded;
        if (this.pausedForOptions) this.pauseGame(false);
        return;
      }
      if (action === 'options-close') {
        this.optionsOpen = false;
        if (this.pausedForOptions) this.resumeGame();
        this.pausedForOptions = false;
        return;
      }
      if (this.optionsOpen) return;
      if (action === 'attack') {
        if (this.isPausedState) this.resumeGame();
        else this.normalAttack();
      }
      else if (action === 'special') this.specialAttack();
      else if (action === 'guard-toggle') this.toggleGuard();
      else if (action === 'pause-toggle') this.togglePause();
      else if (action === 'pause') this.pauseGame();
      else if (action === 'resume') this.resumeGame();
      else if (action === 'exit') this.exitToHub().catch(reportScoreSaveFailure);
      else if (action === 'menu' || action === 'story' || action === 'rules') {
        this.returnToMenu(action).catch(reportScoreSaveFailure);
      }
    }

    returnToMenu(page = 'menu') {
      return this.leaveGame(() => {
        if (page !== 'menu') this.registry.set('pixelPunchMenuPage', page);
        this.scene.start('SelectScene');
      });
    }

    exitToHub() {
      return this.leaveGame(exitPixelPunch);
    }

    leaveGame(navigate) {
      if (this.navigationTask) return this.navigationTask;
      const wasPaused = this.isPausedState;
      const clockWasPaused = this.time.paused;
      this.stopGuard();
      this.pauseGame(false);
      // Durante lo stacco fra i livelli, impedisce che il timer apra lo scenario successivo.
      this.time.paused = true;
      return leavePixelPunchScene(this, navigate, () => {
        if (!wasPaused) this.resumeGame();
        this.time.paused = clockWasPaused;
      });
    }

    update(_time, delta) {
      if (this.stageEnded || this.isPausedState) return;
      this.gameTime += delta;
      const time = this.gameTime;
      this.updatePlayerMovement();
      this.collectNearbyPickups();
      this.updateArena();
      this.updateEnemies(time);
      this.updateBossHazards(time, delta);
      this.updateTimedDrops(time);
      this.updatePowerEffects(time);
      this.updateDepths();
      this.updateCooldown(time);
      this.refreshHud();
    }

    updatePlayerMovement() {
      if (!this.player.active || this.attackBusy || this.isGuarding) { this.player.setVelocity(0); return; }
      const externalInput = window.PixelPunchInput || { x: 0, y: 0 };
      let x = externalInput.x || 0, y = externalInput.y || 0;
      if (this.cursors.left.isDown || this.wasd.A.isDown) x -= 1;
      if (this.cursors.right.isDown || this.wasd.D.isDown) x += 1;
      if (this.cursors.up.isDown || this.wasd.W.isDown) y -= 1;
      if (this.cursors.down.isDown || this.wasd.S.isDown) y += 1;
      const v = new Phaser.Math.Vector2(x, y);
      if (v.lengthSq() > 1) v.normalize();
      const running = Boolean(externalInput.running || this.runKey?.isDown);
      const speedMultiplier = running ? 1.65 : 1;
      const coffeeMultiplier = this.isPowerActive('coffee') ? (this.stagePower === 'coffee' ? 1.20 : 1.40) : 1;
      this.player.setVelocity(v.x * this.player.speed * speedMultiplier * coffeeMultiplier, v.y * this.player.speed * 0.72 * speedMultiplier * coffeeMultiplier);
      this.player.y = Phaser.Math.Clamp(this.player.y, MOVEMENT_TOP, MOVEMENT_BOTTOM);
      if (this.arenaLocked) {
        const center = ARENA_X[this.arenaIndex];
        this.player.x = Phaser.Math.Clamp(this.player.x, center - W * 0.42, center + W * 0.42);
      }
      if (v.x !== 0) { this.player.facing = Math.sign(v.x); this.player.setFlipX(v.x < 0); }
      const desired = v.lengthSq() ? `${this.character}_walk` : `${this.character}_idle`;
      if (this.player.anims.currentAnim?.key !== desired) this.player.play(desired, true);
    }

    updateArena() {
      if (this.arenaLocked || this.arenaIndex >= ARENA_X.length) return;
      if (this.player.x >= ARENA_X[this.arenaIndex] - 105 * BACKGROUND_SCALE) this.lockArena();
    }

    lockArena() {
      this.arenaLocked = true;
      this.arenaRunId++;
      this.arenaQuota = this.arenaIndex === BOSS_ARENA_INDEX
        ? 0
        : Math.min(3 + (this.stage - 1) * 2 + Math.floor(this.arenaIndex / 2), 10);
      this.arenaSpawned = 0;
      this.arenaDefeated = 0;
      this.bossSpawned = false;
      const center = ARENA_X[this.arenaIndex];
      this.cameras.main.stopFollow();
      this.cameras.main.pan(Phaser.Math.Clamp(center, W / 2, WORLD_W - W / 2), H / 2, 300, 'Sine.easeInOut');
      this.showBanner('lock_warning', 720);
      if (this.arenaIndex === BOSS_ARENA_INDEX) {
        this.crates.getChildren().slice().forEach(crate => {
          if (crate.active && Math.abs(crate.x - center) <= W * 0.55) crate.destroy();
        });
        this.bossSpawned = true;
        const runId = this.arenaRunId;
        this.time.delayedCall(900, () => {
          if (this.arenaLocked && !this.stageEnded && this.arenaRunId === runId) this.spawnBoss(center);
        });
      } else {
        this.scheduleArenaSpawn(1500, this.arenaRunId);
      }
    }

    scheduleArenaSpawn(delay = Phaser.Math.Between(1500, 2500), runId = this.arenaRunId) {
      this.time.delayedCall(delay, () => {
        if (!this.arenaLocked || this.stageEnded || runId !== this.arenaRunId || this.arenaSpawned >= this.arenaQuota) return;
        const activeMinions = this.enemies.getChildren().filter(enemy => enemy.active && !enemy.isBoss).length;
        const maxSimultaneous = Math.min(1 + Math.floor((this.stage - 1) / 2) + 1, 3);
        if (activeMinions >= maxSimultaneous) {
          this.scheduleArenaSpawn(700, runId);
          return;
        }
        this.spawnEnemy((this.arenaIndex + this.arenaSpawned) % 4);
        this.arenaSpawned++;
        if (this.arenaSpawned < this.arenaQuota) this.scheduleArenaSpawn(Phaser.Math.Between(1500, 2500), runId);
      });
    }

    getSpawnLaneY() {
      const occupied = this.enemies.getChildren().filter(enemy => enemy.active).map(enemy => enemy.y);
      for (let attempt = 0; attempt < 14; attempt++) {
        const y = randomMovementY();
        if (occupied.every(otherY => Math.abs(otherY - y) >= 44 * BACKGROUND_SCALE)) return y;
      }
      const lanes = [0.18, 0.52, 0.86].map(t => Phaser.Math.Linear(LOWER_LANE_TOP, MOVEMENT_BOTTOM, t));
      return lanes.sort((a, b) => Math.min(...occupied.map(y => Math.abs(a - y)), Infinity) - Math.min(...occupied.map(y => Math.abs(b - y)), Infinity)).pop();
    }

    spawnEnemy(variant) {
      const number = (this.stage - 1) * 4 + variant + 1;
      const useOppositeSide = Math.random() < 0.78;
      const side = useOppositeSide ? (this.lastSpawnSide === 'left' ? 'right' : 'left') : (Math.random() < 0.5 ? 'left' : 'right');
      this.lastSpawnSide = side;
      const cameraLeft = this.cameras.main.scrollX;
      const spawnMargin = 60 * BACKGROUND_SCALE;
      const spawnX = side === 'left' ? cameraLeft - spawnMargin : cameraLeft + W + spawnMargin;
      
      const enemy = this.physics.add.sprite(spawnX, this.getSpawnLaneY(), `enemy_${number}`, 0).setOrigin(0.5, 1).setScale(ENEMY_SCALE).setVisible(true);
      enemy.setDepth(enemy.y);
      
      enemy.hp = 30 + this.stage * 10; 
      enemy.maxHp = enemy.hp; 
      enemy.damage = 3 + this.stage * 2; 
      enemy.speed = (60 + this.stage * 6) * BACKGROUND_SCALE;
      enemy.nextAttack = 0; enemy.isBoss = false; enemy.facing = -1;
      enemy.setCollideWorldBounds(true);
      enemy.body.setSize(40, 20).setOffset(44, 108);
      this.bindActorAnimationEvents(enemy, `enemy_${number}`, 11);
      enemy.play(`enemy_${number}_idle`);
      this.enemies.add(enemy);
    }

    spawnBoss(center) {
      const cameraLeft = this.cameras.main.scrollX;
      const side = Math.random() < 0.5 ? 'left' : 'right';
      const spawnMargin = 64 * BOSS_SCALE + 6;
      const spawnX = side === 'left' ? cameraLeft + spawnMargin : cameraLeft + W - spawnMargin;

      const boss = this.physics.add.sprite(spawnX, Phaser.Math.Linear(MOVEMENT_TOP, MOVEMENT_BOTTOM, 0.72), `boss_${this.stage}`, 0)
        .setOrigin(0.5, 1)
        .setScale(BOSS_SCALE)
        .setVisible(true);
      
      boss.setDepth(boss.y);
      boss.hp = 200 + this.stage * 50; boss.maxHp = boss.hp; boss.damage = 18 + this.stage * 3;
      boss.speed = (70 + this.stage * 4) * BACKGROUND_SCALE * 1.05;
      boss.nextAttack = this.gameTime + 1900; boss.isBoss = true; boss.facing = side === 'left' ? 1 : -1;
      boss.pattern = this.stage;
      boss.shotKey = this.stage === 3 ? null : `boss_shot_${this.stage}`;
      
      boss.mode = 'cast'; 
      boss.castWavesDone = 0;
      boss.castQuota = 5;
      boss.rushTimeEnd = 0;

      boss.body.setSize(40, 20).setOffset(44, 108);
      boss.setCollideWorldBounds(true);
      this.bindActorAnimationEvents(boss, `boss_${this.stage}`, 17);
      boss.play(`boss_${this.stage}_idle`);
      this.enemies.add(boss);
      
      this.bossBarBack = this.add.rectangle(W / 2, 74, W * 0.72, 12, 0x25091b).setScrollFactor(0).setDepth(10001);
      this.bossBar = this.add.rectangle(W * 0.14, 74, W * 0.72 - 4, 8, 0xc53cff).setOrigin(0, 0.5).setScrollFactor(0).setDepth(10002);
      this.bossNameText = this.add.text(W / 2, 88, BOSS_NAMES[this.stage - 1], {
        fontFamily: 'monospace', fontSize: '13px', color: '#ffffff', fontStyle: 'bold',
        stroke: '#000000', strokeThickness: 4
      }).setOrigin(0.5).setScrollFactor(0).setDepth(10002);
      this.powerStatusBack.setY(136);
      this.powerStatusTitle.setY(141);
      this.powerStatusText.setY(157);
      this.showBossCallout(['BRIEF BOMB', 'CIACK! CAMBIO CORSIA', 'TAXI DRIFT', 'REVISIONE', 'FINAL PITCH'][this.stage - 1]);
    }

    updateEnemies(time) {
      this.enemies.getChildren().forEach(enemy => {
        if (!enemy.active || enemy.stateLocked) return;
        enemy.y = Phaser.Math.Clamp(enemy.y, MOVEMENT_TOP, MOVEMENT_BOTTOM);
        if (enemy.isBoss) {
          this.updateBoss(enemy, time);
          if (this.bossBar) this.bossBar.width = (W * 0.72 - 4) * Math.max(0, enemy.hp / enemy.maxHp);
          return;
        }
        const dx = this.player.x - enemy.x, dy = this.player.y - enemy.y;
        const sameLane = Math.abs(dy) < 34 * COMBAT_SCALE;
        const distance = Math.abs(dx);
        enemy.facing = dx < 0 ? -1 : 1; enemy.setFlipX(enemy.facing < 0);
        if (sameLane && distance < 116 * COMBAT_SCALE) {
          enemy.setVelocity(0);
          if (time >= enemy.nextAttack) this.enemyAttack(enemy, time);
          else this.playActorAnim(enemy, 'idle', true);
        } else {
          const v = new Phaser.Math.Vector2(dx, dy * 1.25).normalize();
          enemy.setVelocity(v.x * enemy.speed, v.y * enemy.speed * 0.7);
          this.playActorAnim(enemy, 'walk', true);
        }
      });
    }

    updateBoss(boss, time) {
      const cameraLeft = this.cameras.main.scrollX;

      if (boss.mode === 'cast') {
        const bossMargin = 64 * BOSS_SCALE + 6;
        const sideTargetX = boss.facing < 0 ? cameraLeft + W - bossMargin : cameraLeft + bossMargin;
        const dxSide = sideTargetX - boss.x;

        if (Math.abs(dxSide) > 12) {
          boss.setVelocityX(Math.sign(dxSide) * boss.speed * 1.2);
          this.playActorAnim(boss, 'walk', true);
        } else {
          boss.setVelocity(0);
          this.playActorAnim(boss, 'idle', true);
        }

        if (time >= boss.nextAttack) {
          this.triggerBossPattern(boss, time);
        }
        return;
      }

      if (boss.mode === 'rush') {
        if (time >= boss.rushTimeEnd) {
          boss.mode = 'cast';
          boss.castWavesDone = 0;
          boss.castQuota = Math.min(12, boss.castQuota + 3);
          boss.nextAttack = time + 1900;
          return;
        }

        const dx = this.player.x - boss.x;
        const dy = this.player.y - boss.y;
        boss.facing = dx < 0 ? -1 : 1;
        boss.setFlipX(boss.facing < 0);

        if (Math.abs(dx) > 85 * COMBAT_SCALE || Math.abs(dy) > 24 * COMBAT_SCALE) {
          const v = new Phaser.Math.Vector2(dx, dy * 1.25).normalize();
          boss.setVelocity(v.x * boss.speed * 0.88, v.y * boss.speed * 0.7);
          this.playActorAnim(boss, 'walk', true);
        } else {
          boss.setVelocity(0);
          if (time >= boss.nextAttack) {
            this.enemyAttack(boss, time);
          } else {
            this.playActorAnim(boss, 'idle', true);
          }
        }
      }
    }

    showBossCallout(label) {
      const text = this.add.text(W / 2, 108, label, {
        fontFamily: 'monospace', fontSize: '20px', color: '#ffea00', fontStyle: 'bold',
        backgroundColor: '#21072f', padding: { x: 14, y: 8 }, stroke: '#000', strokeThickness: 4
      }).setOrigin(0.5).setScrollFactor(0).setDepth(14000);
      this.tweens.add({ targets: text, alpha: 0, y: 88, delay: 900, duration: 500, onComplete: () => text.destroy() });
    }

    playFrameEffect(type, x, y, options = {}) {
      const frames = [`${type}_1`, `${type}_2`, `${type}_3`];
      const effect = this.add.image(x, y, frames[0])
        .setOrigin(0.5)
        .setDepth(options.depth || 9500)
        .setScale(options.scale || 0.28 * ENTITY_SIZE_MULTIPLIER)
        .setAlpha(options.alpha ?? 1);
      if (options.tint) effect.setTint(options.tint);
      if (options.rotation) effect.setRotation(options.rotation);

      let frameIndex = 0;
      this.time.addEvent({
        delay: options.frameDelay || 55,
        repeat: 2,
        callback: () => {
          frameIndex = Math.min(frameIndex + 1, frames.length - 1);
          if (effect.active) effect.setTexture(frames[frameIndex]);
        }
      });
      this.tweens.add({
        targets: effect,
        x: x + (options.dx || 0),
        y: y + (options.dy || 0),
        scaleX: effect.scaleX * (options.grow || 1.15),
        scaleY: effect.scaleY * (options.grow || 1.15),
        alpha: 0,
        angle: effect.angle + (options.spin || 0),
        duration: options.duration || 230,
        ease: options.ease || 'Quad.easeOut',
        onComplete: () => effect.destroy()
      });
      return effect;
    }

    playSpecialAura() {
      const tint = { cristina: 0x3ffcff, iris: 0xb86cff, rache: 0xff4f91 }[this.character];
      const baseY = this.player.y - 42 * COMBAT_SCALE;

      if (this.character === 'cristina') {
        [-1, 0, 1].forEach((lane, index) => this.playFrameEffect('aurea', this.player.x, baseY + lane * 18, {
          tint, scale: (0.22 + index * 0.035) * 1.55, dx: this.player.facing * (92 + index * 30),
          spin: this.player.facing * (35 + index * 20), duration: 260 + index * 45, grow: 0.75
        }));
      } else if (this.character === 'iris') {
        [0.38, 0.53, 0.7].forEach((scale, index) => this.time.delayedCall(index * 65, () => {
          if (this.player.active) this.playFrameEffect('aurea', this.player.x, baseY, {
            tint, scale, duration: 360, grow: 1.9, spin: index % 2 ? -50 : 50, alpha: 0.88
          });
        }));
      } else {
        [-1, 1].forEach(direction => this.playFrameEffect('aurea', this.player.x + direction * 22, baseY, {
          tint, scale: 0.48, dx: direction * 78, dy: -38, spin: direction * 210,
          duration: 430, grow: 1.35, ease: 'Sine.easeOut'
        }));
        this.playFrameEffect('aurea', this.player.x, baseY, { tint, scale: 0.68, spin: 120, duration: 500, grow: 1.65 });
      }
    }

    addBossHazard({ x, y, width, height, delay = 850, duration = 350, color = 0xff0055, vx = 0, circle = false, spriteKey = null, spriteWidth = width, spriteHeight = height }) {
      delay *= 1.55;
      duration *= 1.2;
      const cameraLeft = this.cameras.main.scrollX;
      const halfWidth = width / 2;
      const halfHeight = height / 2;
      x = Phaser.Math.Clamp(x, cameraLeft + halfWidth, cameraLeft + W - halfWidth);
      y = Phaser.Math.Clamp(y, MOVEMENT_TOP + halfHeight, MOVEMENT_BOTTOM - halfHeight);
      const graphics = this.add.graphics().setDepth(8999);
      let sprite = null;

      if (spriteKey) {
        sprite = this.physics.add.sprite(x, y, spriteKey)
          .setDepth(MOVEMENT_TOP - 1)
          .setVisible(true)
          .setAlpha(1);
        fitImage(sprite, spriteWidth, spriteHeight);
        if (spriteKey === 'boss_shot_1') sprite.setTint(0x35eaff);
        const shotAnim = `${spriteKey}_fly`;
        if (this.anims.exists(shotAnim)) sprite.play(shotAnim);
      }

      this.bossHazards.push({
        x, y, width, height,
        delayEnds: this.gameTime + delay,
        ends: this.gameTime + delay + duration,
        color, vx, circle, graphics, sprite,
        totalDelay: delay,
        hasHit: false
      });
    }

    updateBossHazards(time, delta) {
      this.bossHazards = this.bossHazards.filter(hazard => {
        if (hazard.vx && time >= hazard.delayEnds) {
          hazard.x += hazard.vx * delta / 1000;
          if (hazard.sprite) {
            hazard.sprite.x = hazard.x;
          }
        }

        hazard.graphics.clear();

        if (time < hazard.delayEnds) {
          if (hazard.sprite) return true;

          const progress = 1 - ((hazard.delayEnds - time) / hazard.totalDelay);
          const pulse = Math.floor(time / 60) % 2 === 0;

          if (hazard.circle) {
            hazard.graphics.fillStyle(hazard.color, pulse ? 0.38 : 0.15);
            hazard.graphics.fillCircle(hazard.x, hazard.y, hazard.width / 2);
            hazard.graphics.lineStyle(4, 0xffffff, pulse ? 0.9 : 0.4);
            hazard.graphics.strokeCircle(hazard.x, hazard.y, hazard.width / 2);
            
            hazard.graphics.lineStyle(3, 0xffea00, 0.9);
            hazard.graphics.strokeCircle(hazard.x, hazard.y, (hazard.width / 2) * progress);
          } else {
            hazard.graphics.fillStyle(hazard.color, pulse ? 0.32 : 0.14);
            hazard.graphics.fillRect(hazard.x - hazard.width / 2, hazard.y - hazard.height / 2, hazard.width, hazard.height);
            hazard.graphics.lineStyle(4, 0xffffff, pulse ? 0.9 : 0.4);
            hazard.graphics.strokeRect(hazard.x - hazard.width / 2, hazard.y - hazard.height / 2, hazard.width, hazard.height);

            hazard.graphics.fillStyle(0xffea00, 0.5);
            hazard.graphics.fillRect(hazard.x - hazard.width / 2, hazard.y - hazard.height / 2, hazard.width * progress, hazard.height);
          }
          return true;
        }

        if (!hazard.sprite) {
          hazard.graphics.fillStyle(hazard.color, 0.78);
          hazard.graphics.lineStyle(4, 0xffffff, 1);

          if (hazard.circle) {
            hazard.graphics.fillCircle(hazard.x, hazard.y, hazard.width / 2);
            hazard.graphics.strokeCircle(hazard.x, hazard.y, hazard.width / 2);
          } else {
            hazard.graphics.fillRect(hazard.x - hazard.width / 2, hazard.y - hazard.height / 2, hazard.width, hazard.height);
            hazard.graphics.strokeRect(hazard.x - hazard.width / 2, hazard.y - hazard.height / 2, hazard.width, hazard.height);
          }
        }

        if (!hazard.hasHit) {
          const hit = hazard.circle
            ? Phaser.Math.Distance.Between(this.player.x, this.player.y, hazard.x, hazard.y) < (hazard.width / 2 + 15 * COMBAT_SCALE)
            : Math.abs(this.player.x - hazard.x) < (hazard.width / 2 + 15 * COMBAT_SCALE) && Math.abs(this.player.y - hazard.y) < (hazard.height / 2 + 15 * COMBAT_SCALE);

          if (hit) {
            this.damagePlayer(15 + this.stage * 3);
            hazard.hasHit = true;
          }
        }

        if (time < hazard.ends) return true;

        hazard.graphics.destroy();
        if (hazard.sprite) {
          this.playFrameEffect('dustcloud', hazard.x, hazard.y, {
            depth: MOVEMENT_TOP - 0.5,
            scale: 0.42,
            grow: 1.55,
            duration: 380,
            alpha: 0.95
          });
          hazard.sprite.destroy();
        }
        return false;
      });
    }

    triggerBossPattern(boss, time) {
      this.playActorAnim(boss, 'atk');
      const cameraLeft = this.cameras.main.scrollX;
      const grid = this.getBossGrid(cameraLeft);
      const enraged = boss.hp <= boss.maxHp * 0.5;
      const addCells = (indices, color, delay = 720, duration = 300) => {
        [...new Set(indices)].forEach(index => {
          const cell = grid.cells[index];
          if (!cell) return;
          this.addBossHazard({
            x: cell.x, y: cell.y, width: grid.cellW * 0.76, height: grid.cellH * 0.72,
            delay, duration, color, spriteKey: boss.shotKey,
            spriteWidth: grid.cellW * 1.28, spriteHeight: grid.cellH * 1.58
          });
        });
      };

      if (boss.pattern === 1) {
        const playerCell = this.getBossGridIndex(grid, this.player.x, this.player.y);
        const pool = Phaser.Utils.Array.Shuffle([...Array(BOSS_GRID_COLUMNS * BOSS_GRID_ROWS).keys()].filter(index => index !== playerCell));
        addCells(pool.slice(0, enraged ? 9 : 6), 0xff3e91, 760, 310);
      } else if (boss.pattern === 2) {
        const first = Phaser.Math.Between(0, BOSS_GRID_COLUMNS - 1);
        const second = (first + 2) % BOSS_GRID_COLUMNS;
        const columns = enraged ? [first, second, (first + 4) % BOSS_GRID_COLUMNS] : [first, second];
        addCells(columns.flatMap(column => Array.from({ length: BOSS_GRID_ROWS }, (_, row) => row * BOSS_GRID_COLUMNS + column)), 0xffea00, 820, 340);
      } else if (boss.pattern === 3) {
        const targetRow = Phaser.Math.Clamp(Math.floor((this.player.y - MOVEMENT_TOP) / grid.cellH), 0, 3);
        const fromLeft = boss.x < cameraLeft + W / 2;
        this.addBossHazard({
          x: fromLeft ? cameraLeft + 70 : cameraLeft + W - 70,
          y: grid.rows[targetRow], width: 140, height: grid.cellH * 0.72,
          delay: 750, duration: 1100, color: 0x00f0ff,
          vx: (fromLeft ? 560 : -560) * BACKGROUND_SCALE,
          spriteKey: 'taxi_vehicle', spriteWidth: TAXI_DISPLAY_WIDTH * 1.18, spriteHeight: TAXI_DISPLAY_HEIGHT * 1.18
        });
      } else if (boss.pattern === 4) {
        const parity = boss.castWavesDone % 2;
        const checker = grid.cells.map((_, index) => index).filter(index => ((index % BOSS_GRID_COLUMNS) + Math.floor(index / BOSS_GRID_COLUMNS)) % 2 === parity);
        addCells(checker.filter((_, index) => !enraged && index % 3 === 0 ? false : true), 0xa260ff, 900, 330);
      } else {
        const reverse = boss.castWavesDone % 2 === 1;
        const diagonal = Array.from({ length: BOSS_GRID_ROWS }, (_, row) => row).flatMap(row => {
          const column = reverse ? BOSS_GRID_COLUMNS - 1 - row : row;
          return enraged
            ? [row * BOSS_GRID_COLUMNS + column, row * BOSS_GRID_COLUMNS + Phaser.Math.Clamp(column + (reverse ? -1 : 1), 0, BOSS_GRID_COLUMNS - 1)]
            : [row * BOSS_GRID_COLUMNS + column];
        });
        addCells(diagonal, 0xff0055, 620, 280);
      }

      boss.castWavesDone++;

      if (boss.castWavesDone >= boss.castQuota) {
        boss.mode = 'rush';
        boss.rushTimeEnd = time + 9000;
        boss.nextAttack = time + 350;
        this.showBossCallout('ORA COLPISCI!');
      } else {
        boss.nextAttack = time + 2400;
      }
    }

    getBossGrid(cameraLeft) {
      const paddingX = 12;
      const cellW = (W - paddingX * 2) / BOSS_GRID_COLUMNS;
      const cellH = (MOVEMENT_BOTTOM - MOVEMENT_TOP) / BOSS_GRID_ROWS;
      const columns = Array.from({ length: BOSS_GRID_COLUMNS }, (_, column) => cameraLeft + paddingX + cellW * (column + 0.5));
      const rows = Array.from({ length: BOSS_GRID_ROWS }, (_, row) => MOVEMENT_TOP + cellH * (row + 0.5));
      return { cellW, cellH, columns, rows, cells: rows.flatMap(y => columns.map(x => ({ x, y }))) };
    }

    getBossGridIndex(grid, x, y) {
      const column = Phaser.Math.Clamp(Math.floor((x - this.cameras.main.scrollX - 12) / grid.cellW), 0, BOSS_GRID_COLUMNS - 1);
      const row = Phaser.Math.Clamp(Math.floor((y - MOVEMENT_TOP) / grid.cellH), 0, BOSS_GRID_ROWS - 1);
      return row * BOSS_GRID_COLUMNS + column;
    }

    enemyAttack(enemy, time) {
      enemy.nextAttack = time + (enemy.isBoss ? 1100 : Math.max(1400, 2200 - this.stage * 150));
      enemy.stateLocked = true; enemy.setVelocity(0); this.playActorAnim(enemy, 'atk');
      const attack = (enemy.attackVersion || 0) + 1;
      enemy.attackVersion = attack;
      this.time.delayedCall(enemy.isBoss ? 450 : 220, () => {
        if (!enemy.active || enemy.attackVersion !== attack || this.stageEnded) return;
        if (Math.abs(this.player.x - enemy.x) < (enemy.isBoss ? 155 : 118) * COMBAT_SCALE && Math.abs(this.player.y - enemy.y) < 54 * COMBAT_SCALE) {
          this.playFrameEffect('hitspark', this.player.x, this.player.y - 38 * COMBAT_SCALE, { tint: 0xff6a4d, scale: 0.25, spin: 35 });
          this.damagePlayer(enemy.damage);
        }
      });
    }

    normalAttack() {
      if (this.isGuarding) this.stopGuard();
      if (this.attackBusy || this.stageEnded || this.isPausedState) return;
      playSfx('../../assets/audio/sfx_punch.mp3');
      const now = this.gameTime;
      this.comboStep = now <= this.comboExpires ? (this.comboStep % 3) + 1 : 1;
      this.comboExpires = now + 650;
      const waveMultiplier = this.comboStep === 3 && this.isPowerActive('wave')
        ? (this.stagePower === 'wave' ? 1.25 : 1.7)
        : 1;
      if (waveMultiplier > 1) {
        this.playFrameEffect('aurea', this.player.x, this.player.y - 35, {
          tint: 0x58e8ff, scale: 0.3, dx: this.player.facing * 115, duration: 330, grow: 0.75
        });
      }
      this.performAttack('atk', 18 + this.comboStep * 4, 125 * COMBAT_SCALE * waveMultiplier, 55 * COMBAT_SCALE, 250);
      if (this.isPowerActive('coffee')) {
        this.time.delayedCall(this.stagePower === 'coffee' ? 280 : 110, () => {
          if (!this.player?.active || this.stageEnded) return;
          this.attackBusy = false;
          this.player.play(`${this.character}_idle`, true);
        });
      }
    }

    specialAttack() {
      if (this.isGuarding) this.stopGuard();
      const superMultiplier = this.isPowerActive('supercharge') ? (this.stagePower === 'supercharge' ? 0.65 : 0) : 1;
      const cd = SPECIAL_COOLDOWN * (this.playerStats.cdMult || 1.0) * superMultiplier;
      if (this.attackBusy || this.stageEnded || this.isPausedState || this.gameTime < this.specialReadyAt) return;
      playSfx('../../assets/audio/sfx_special.mp3');
      this.specialReadyAt = this.gameTime + cd;
      this.playSpecialAura();
      this.performAttack('atk_spec', 58, 190 * COMBAT_SCALE, 90 * COMBAT_SCALE, 250);
      this.cameras.main.shake(180, 0.006);
    }

    startGuard() {
      if (!this.player?.active || this.attackBusy || this.stageEnded || this.isPausedState || this.isGuarding) return;
      if (this.player.anims.currentAnim?.key === `${this.character}_hurt`) return;
      playSfx('../../assets/audio/sfx_block.mp3');
      this.isGuarding = true;
      this.player.setVelocity(0);
      this.player.anims.stop();
      this.player.setFrame(2);
      window.dispatchEvent(new CustomEvent('pixelpunch-guard-state', { detail: true }));
    }

    toggleGuard() {
      if (this.isGuarding) this.stopGuard();
      else this.startGuard();
    }

    stopGuard() {
      if (!this.isGuarding) return;
      this.isGuarding = false;
      window.dispatchEvent(new CustomEvent('pixelpunch-guard-state', { detail: false }));
      if (this.player?.active && !this.stageEnded) this.player.play(`${this.character}_idle`, true);
    }

    performAttack(anim, damage, reach, lane, impactDelay) {
      this.attackBusy = true; this.player.setVelocity(0); this.player.play(`${this.character}_${anim}`, true);
      const facing = this.player.facing;
      const powerDamage = this.isPowerActive('doubleDamage') ? (this.stagePower === 'doubleDamage' ? 1.35 : 2) : 1;
      const totalDmg = damage * (this.playerStats.dmgMult || 1.0) * powerDamage;

      this.time.delayedCall(impactDelay, () => {
        if (!this.player.active || this.stageEnded) return;
        const { x, y } = this.player;
        const hitX = x + facing * reach * 0.55;
        this.enemies.getChildren().slice().forEach(enemy => {
          if (!enemy.active) return;
          const inFront = facing > 0 ? enemy.x >= x - 8 * COMBAT_SCALE : enemy.x <= x + 8 * COMBAT_SCALE;
          if (inFront && Math.abs(enemy.x - hitX) <= reach * 0.65 && Math.abs(enemy.y - y) <= lane) this.damageEnemy(enemy, totalDmg);
        });
        this.crates.getChildren().slice().forEach(crate => {
          const inFront = facing > 0 ? crate.x >= x - 8 * COMBAT_SCALE : crate.x <= x + 8 * COMBAT_SCALE;
          if (crate.active && inFront && Math.abs(crate.x - hitX) <= reach * 0.7 && Math.abs(crate.y - y) <= lane + 10 * COMBAT_SCALE) this.damageCrate(crate, totalDmg);
        });
      });
    }

    damageEnemy(enemy, damage, isPoisonTick = false) {
      if (this.stageEnded || enemy.stateLocked === 'ko') return;
      if (enemy.isBoss && enemy.mode !== 'rush') {
        playSfx('../../assets/audio/sfx_block.mp3');
        enemy.setTint(0x66eaff);
        this.time.delayedCall(90, () => { if (enemy.active) enemy.clearTint(); });
        return;
      }
      playSfx('../../assets/audio/sfx_hit.mp3');
      this.playFrameEffect('hitspark', enemy.x, enemy.y - 42 * COMBAT_SCALE, {
        tint: enemy.isBoss ? 0xffd43b : 0xffffff,
        scale: enemy.isBoss ? 0.34 : 0.25,
        dx: this.player.facing * 12,
        spin: this.player.facing * 45
      });
      enemy.hp -= damage; enemy.setVelocity(0); enemy.stateLocked = true;
      enemy.attackVersion = (enemy.attackVersion || 0) + 1;
      if (!isPoisonTick && this.isPowerActive('poison')) {
        if (!(enemy.poisonUntil > this.gameTime)) enemy.nextPoisonTick = this.gameTime + 1000;
        enemy.poisonUntil = this.activePowers.poison || Number.MAX_SAFE_INTEGER;
      }
      if (enemy.hp <= 0) {
        if (enemy.isBoss) this.bossDefeated = true;
        enemy.stateLocked = 'ko'; this.playActorAnim(enemy, 'ko');
        this.playFrameEffect('dustcloud', enemy.x, enemy.y - 12 * COMBAT_SCALE, {
          scale: enemy.isBoss ? 0.52 : 0.34, grow: 1.6, duration: 420, alpha: 0.9
        });
        this.score += enemy.isBoss ? 5000 : 250;
        if (enemy.isBoss && this.stage === 5) {
          this.scoreRun.storyCompleted = true;
          ArcadeScoreManager.saveGameScore({
            gameKey: 'pixelPunch', score: this.score, storyCompleted: true, countGame: false,
            run: this.scoreRun, eventId: `${this.scoreRun.eventId}-victory`
          }).catch(reportScoreSaveFailure);
        }
        this.time.delayedCall(520, () => {
          if (!enemy.active) return;
          const x = enemy.x, y = enemy.y, wasBoss = enemy.isBoss;
          enemy.destroy();
          if (!wasBoss) {
            this.arenaDefeated++;
            this.maybeDropPickup(x, y, false);
          }
          if (this.isPowerActive('vampire')) {
            const healing = this.stagePower === 'vampire' ? 5 : 10;
            this.hp = Math.min(100, this.hp + healing);
            this.refreshHud();
          }
          this.checkArenaClear();
        });
      } else {
        this.playActorAnim(enemy, 'hurt');
      }
    }

    damageCrate(crate, damage) {
      if (!crate.active || crate.hitLock) return;
      playSfx('../../assets/audio/sfx_crate.mp3');
      this.playFrameEffect('hitspark', crate.x, crate.y - 22 * COMBAT_SCALE, { tint: 0xffd089, scale: 0.22, spin: 70 });
      crate.hitLock = true; crate.hp -= damage >= 50 ? 2 : 1;
      if (crate.hp <= 0) {
        const x = crate.x, y = crate.y; const textureKey = `crate_${crate.variant}_broken2`;
        this.playFrameEffect('dustcloud', x, y - 8 * COMBAT_SCALE, { scale: 0.3, grow: 1.5, duration: 360 });
        crate.setTexture(textureKey); this.resizeCrate(crate, textureKey);
        this.time.delayedCall(180, () => { crate.destroy(); this.maybeDropPickup(x, y, false, true); });
      } else {
        const textureKey = `crate_${crate.variant}_broken1`;
        crate.setTexture(textureKey); this.resizeCrate(crate, textureKey);
        this.time.delayedCall(140, () => { if (crate.active) crate.hitLock = false; });
      }
    }

    maybeDropPickup(x, y, boss = false, guaranteed = false) {
      if (boss) return;
      if (!guaranteed && Math.random() > 0.45) return;
      
      let key, value, kind;
      if (Math.random() < 0.3) {
        const big = Math.random() < 0.35; key = `life_${big ? 1 : 0}`; value = big ? 100 : 25; kind = 'life';
      } else {
        const roll = Math.random(); const tier = roll < 0.55 ? 0 : roll < 0.86 ? 1 : 2;
        key = `point_${tier}`; value = [100, 300, 500][tier]; kind = 'points';
      }

      const minCamX = this.cameras.main.scrollX + 60;
      const maxCamX = this.cameras.main.scrollX + W - 60;
      const safeX = Phaser.Math.Clamp(x, Math.max(minCamX, 60), Math.min(maxCamX, WORLD_W - 60));
      const safeY = Phaser.Math.Clamp(y, LOWER_LANE_TOP + 20 * BACKGROUND_SCALE, MOVEMENT_BOTTOM - 20 * BACKGROUND_SCALE);

      const pickup = this.pickupGroup.create(safeX, safeY, key).setOrigin(0.5, 1).setDisplaySize(38 * OBJECT_SCALE, 38 * OBJECT_SCALE);
      pickup.kind = kind; pickup.value = value;
      
      const pickupFrame = pickup.frame;
      pickup.body.setSize(pickupFrame.width * 0.8, pickupFrame.height * 0.8);
      pickup.body.setOffset(pickupFrame.width * 0.1, pickupFrame.height * 0.1);
      this.tweens.add({ targets: pickup, y: safeY - 8 * BACKGROUND_SCALE, duration: 430, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    collectNearbyPickups() {
      this.pickupGroup.getChildren().forEach(pickup => {
        if (!pickup.active || pickup.collecting) return;
        if (Math.abs(this.player.x - pickup.x) <= 90 * COMBAT_SCALE && Math.abs(this.player.y - pickup.y) <= 72 * COMBAT_SCALE) {
          this.collectPickup(this.player, pickup);
        }
      });
    }

    collectPickup(_player, pickup) {
      if (!pickup.active) return;
      pickup.collecting = true;
      playSfx('../../assets/audio/sfx_pickup.mp3');
      let feedback;
      if (pickup.kind === 'life') {
        const healValue = pickup.value * (this.playerStats.healMult || 1.0);
        const nextHp = Math.min(100, this.hp + healValue);
        feedback = `+${Math.round(nextHp - this.hp)} HP`;
        this.hp = nextHp;
      } else if (pickup.kind === 'power') {
        const power = POWERUPS.find(item => item.key === pickup.powerKey);
        if (power) this.activatePower(power);
        feedback = power ? power.name : 'POWER UP';
      } else {
        this.score += pickup.value;
        feedback = `+${pickup.value}`;
      }
      const text = this.add.text(pickup.x, pickup.y - 38, feedback, { fontFamily: 'monospace', fontSize: '16px', color: pickup.kind === 'life' ? '#55ff88' : '#ffea00', fontStyle: 'bold', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(12000);
      this.tweens.add({ targets: text, y: text.y - 24, alpha: 0, duration: 420, onComplete: () => text.destroy() });
      pickup.destroy(); this.refreshHud();
    }

    damagePlayer(damage) {
      if (this.gameTime < this.player.invulnerableUntil || this.stageEnded || this.bossDefeated || this.isPausedState) return;

      if (this.isPowerActive('vip') && this.stagePower !== 'vip') {
        playSfx('../../assets/audio/sfx_block.mp3');
        this.player.invulnerableUntil = this.gameTime + 220;
        return;
      }

      if (this.isGuarding) {
        playSfx('../../assets/audio/sfx_block.mp3');
        this.player.setTint(0x66eaff);
        this.cameras.main.shake(70, 0.002);
        this.time.delayedCall(90, () => { if (this.player.active) this.player.clearTint(); });
        return;
      }

      playSfx('../../assets/audio/sfx_hurt.mp3');
      const vipReduction = this.stagePower === 'vip' ? 0.65 : 1;
      const actualDmg = damage * (this.playerStats.dmgTakenMult || 1.0) * vipReduction;
      this.hp = Math.max(0, this.hp - actualDmg); this.player.invulnerableUntil = this.gameTime + 700;
      this.player.setTintFill(0xffffff); this.player.play(`${this.character}_hurt`, true);
      this.cameras.main.shake(130, 0.008);
      this.time.delayedCall(120, () => { if (this.player.active) this.player.clearTint(); });
      if (this.hp <= 0) this.gameOver();
    }

    checkArenaClear() {
      if (this.stageEnded || !this.arenaLocked || this.enemies.countActive(true) > 0) return;
      const quotaComplete = this.arenaSpawned >= this.arenaQuota && this.arenaDefeated >= this.arenaQuota;
      if (!quotaComplete) return;
      if (this.arenaIndex === BOSS_ARENA_INDEX) {
        if (this.bossSpawned) this.stageClear();
      } else {
        this.showBanner('go', 900);
        this.arenaLocked = false;
        this.arenaRunId++;
        this.arenaIndex++;
        this.cameras.main.startFollow(this.player, true, 0.12, 0.12, -55, 0);
      }
    }

    showBanner(key, duration) {
      const image = fitImage(this.add.image(W / 2, H / 2, key), W * 0.9, H * 0.35).setScrollFactor(0).setDepth(12000).setAlpha(0);
      const targetScale = image.scaleX;
      image.setScale(targetScale * 0.62);
      this.tweens.add({ targets: image, alpha: 1, scale: targetScale, duration: 180, yoyo: true, hold: duration, onComplete: () => image.destroy() });
    }

    stageClear() {
      if (this.stageEnded) return;
      this.stageEnded = true; this.player.setVelocity(0); this.showBanner('stageclear', 1250);
      playSfx('../../assets/audio/sfx_win.mp3');
      this.time.delayedCall(1750, () => {
        if (this.stage < 5) this.scene.start('ScenarioIntroScene', {
          character: this.character, stage: this.stage + 1, score: this.score, scoreRun: this.scoreRun
        });
        else this.showFinalVictory();
      });
    }

    showFinalVictory() {
      playSfx('../../assets/audio/sfx_win.mp3');
      this.cameras.main.setScroll(0, 0);
      punchPanel(this, W / 2, 213, 358, 178).setScrollFactor(0).setDepth(13001);
      punchTitle(this, W / 2, 211, 'PIXEL PUNCH\nCOMPLETATO!', 45, { align: 'center', color: PUNCH_STYLE.accentHex })
        .setOrigin(.5).setScrollFactor(0).setDepth(13002);
      ArcadeGameShell.showEndActions({ onRetry: () => this.returnToMenu(), onExit: () => this.exitToHub() });
      savePixelPunchScore(this).catch(reportScoreSaveFailure);
    }

    gameOver() {
      if (this.stageEnded) return;
      this.stageEnded = true; this.player.setVelocity(0); this.player.play(`${this.character}_ko`, true);
      this.playFrameEffect('dustcloud', this.player.x, this.player.y - 10 * COMBAT_SCALE, { scale: 0.38, grow: 1.7, duration: 460 });
      playSfx('../../assets/audio/sfx_gameover.mp3');
      const shade = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.72).setScrollFactor(0).setDepth(12500);
      const over = fitImage(this.add.image(W / 2, H / 2, 'gameover'), W * 0.9, H * 0.35).setScrollFactor(0).setDepth(12501);
      ArcadeGameShell.showEndActions({
        onRetry: () => this.leaveGame(() => this.scene.start('ScenarioIntroScene', { character: this.character, stage: 1, score: 0 })),
        onExit: () => this.exitToHub()
      });
      savePixelPunchScore(this).catch(reportScoreSaveFailure);
      void shade; void over;
    }

    playActorAnim(actor, name, ignoreIfPlaying = false) {
      const key = actor.texture.key;
      const anim = `${key}_${name}`;
      if (!ignoreIfPlaying || actor.anims.currentAnim?.key !== anim) actor.play(anim, true);
    }

    bindActorAnimationEvents(actor, textureKey, koFrame, isPlayer = false) {
      const restoreIdle = () => {
        if (!actor.active || actor.stateLocked === 'ko' || (isPlayer && this.stageEnded)) return;
        actor.stateLocked = false;
        if (isPlayer) this.attackBusy = false;
        actor.play(`${textureKey}_idle`, true);
      };

      actor.on(`animationcomplete-${textureKey}_atk`, restoreIdle);
      actor.on(`animationcomplete-${textureKey}_atk_spec`, restoreIdle);
      actor.on(`animationcomplete-${textureKey}_hurt`, restoreIdle);
      actor.on(`animationcomplete-${textureKey}_ko`, () => {
        if (!actor.active) return;
        actor.anims.stop();
        actor.setFrame(koFrame);
      });
    }

    updateDepths() {
      this.player.setDepth(Math.round(this.player.y));
      if (this.playerOverhead?.active) {
        this.playerOverhead.x = this.player.x;
        this.playerOverhead.y = this.player.y - this.player.displayHeight - 8;
        this.playerOverhead.setDepth(Math.round(this.player.y) + 1);
      }
      this.enemies.getChildren().forEach(e => e.setDepth(Math.round(e.y)));
      this.crates.getChildren().forEach(o => o.setDepth(Math.round(o.y)));
      this.pickupGroup.getChildren().forEach(o => o.setDepth(Math.round(o.y)));
    }

    updateCooldown(time) {
      const superMultiplier = this.isPowerActive('supercharge') ? (this.stagePower === 'supercharge' ? 0.65 : 0) : 1;
      const cd = SPECIAL_COOLDOWN * (this.playerStats.cdMult || 1.0) * superMultiplier;
      const progress = cd === 0 ? 1 : Phaser.Math.Clamp(1 - (this.specialReadyAt - time) / cd, 0, 1);
      this.specialBar.width = 86 * progress;
      const fill = document.getElementById('specialFill');
      if (fill) fill.style.height = `${Math.round(progress * 100)}%`;
    }

    refreshHud() {
      if (!this.hpBar) return;
      this.hpBar.width = 172 * (this.hp / 100);
      this.hpShine.width = 168 * (this.hp / 100);
      this.hpValueText.setText(`${Math.ceil(this.hp)} HP`);
      const scoreLabel = `★ ${this.score.toString().padStart(6, '0')}`;
      if (this.scoreText.text !== scoreLabel) {
        this.scoreText.setText(scoreLabel);
        fitPunchText(this.scoreText, this.rightHudPanel.width - 14);
      }
      if (!this.arenaLocked) {
        this.stageText.setText(`STAGE ${this.stage}/5\nFIGHT ${Math.min(this.arenaIndex + 1, 5)}/5`);
      } else if (this.arenaIndex === BOSS_ARENA_INDEX) {
        this.stageText.setText(`STAGE ${this.stage}/5\n⚠ BOSS ⚠`);
      } else {
        this.stageText.setText(`FIGHT ${this.arenaIndex + 1}/5\nKO ${Math.min(this.arenaDefeated, this.arenaQuota)}/${this.arenaQuota}`);
      }
    }
  }

  function bindCanvasInputBounds(game) {
    const { canvas, scale } = game;
    const listeners = new AbortController();
    const { signal } = listeners;
    let frame = 0;

    function syncBounds() {
      if (document.hidden) return;
      // Refresh Phaser's input mapping without resizing or restarting the scene.
      scale.updateBounds();
      const { width, height } = scale.canvasBounds;
      if (width > 0 && height > 0) {
        scale.displayScale.set(scale.baseSize.width / width, scale.baseSize.height / height);
      }
    }

    function syncAfterLayout() {
      if (document.hidden || frame) return;
      frame = requestAnimationFrame(() => {
        syncBounds();
        // Safari may finish restoring the viewport a frame after it shows the page.
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncBounds();
        });
      });
    }

    for (const event of ['focus', 'pageshow', 'resize']) window.addEventListener(event, syncAfterLayout, { signal });
    document.addEventListener('visibilitychange', syncAfterLayout, { signal });
    window.visualViewport?.addEventListener('resize', syncAfterLayout, { signal });
    window.visualViewport?.addEventListener('scroll', syncAfterLayout, { signal });
    // The first tap can arrive before the restored viewport emits a resize event.
    for (const event of ['touchstart', 'mousedown']) {
      canvas.addEventListener(event, syncBounds, { capture: true, passive: true, signal });
    }
    game.events.once(Phaser.Core.Events.DESTROY, () => {
      listeners.abort();
      cancelAnimationFrame(frame);
    });
    syncAfterLayout();
  }

  const config = {
    type: Phaser.AUTO,
    parent: 'pixel-punch-v2',
    width: W,
    height: MENU_H,
    backgroundColor: '#080412',
    pixelArt: true,
    roundPixels: true,
    scale: { mode: Phaser.Scale.FIT, width: W, height: MENU_H },
    physics: {
      default: 'arcade',
      arcade: { gravity: { y: 0 }, debug: false }
    },
    input: { activePointers: 4 },
    callbacks: { postBoot: bindCanvasInputBounds },
    scene: [SelectScene, ScenarioIntroScene, PowerShopScene, EnemyBriefingScene, GameScene]
  };

  window.PixelPunchV2 = { config, PLAYERS, ENEMY_FILES, BOSS_FILES };
  const launch = () => { window.pixelPunchV2Game = new Phaser.Game(config); };
  const firstFrameAssets = [];
  if (coverImage?.decode) firstFrameAssets.push(coverImage.decode());
  if (document.fonts?.load) {
    firstFrameAssets.push(
      document.fonts.load('800 32px "Pixel Punch Display"'),
      document.fonts.load('700 18px "Pixel Punch Text"')
    );
  }
  Promise.allSettled(firstFrameAssets).then(launch);
})();
