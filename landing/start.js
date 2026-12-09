const chars=[['Tommaso','tommi.png','Founder'],['Giampaolo','giampa.png','Founder'],['Paolo','bretto.png','Founder'],['Davide','dave.png','Videomaker Senior'],['Tobias','tobi.png','Editor Junior'],['Luca','rabe.png','Videomaker Senior'],['Giulia','giulia.png','Editor Senior'],['Laura','laura.png','Grafica Senior'],['Guido','guido.png','Grafico Junior'],['Iris','iris.png','Producer Junior'],['Cristina','tosatto.png','Producer Senior'],['Rachele','rache.png','Producer Senior']].map(([name,file,role])=>({name,file,role}));
const $ = id => document.getElementById(id);
const norm = value => String(value || '').trim().toLocaleLowerCase('it');
const landingRelease = new URL(document.currentScript.src).searchParams.get('v');
const poseFiles = {
  'iris.png': 'iris_frontale.png',
  'rabe.png': 'rabe_frontale.png',
  'laura.png': 'laura_frontale.png',
  'guido.png': 'guido_frontale.png',
  'bretto.png': 'bretto_frontale.png',
  'tobi.png': 'tobi_frontale.png'
};
let pos = 0;
let promptEvent;

const landingStatusBand = document.querySelector('.landing-status-band');
function updateLandingEdge() {
  const surface = document.querySelector('.overlay:not([hidden])') || document.querySelector('.screen.active');
  const color = getComputedStyle(surface.querySelector('.modal') || surface).backgroundColor;
  if (landingStatusBand.parentElement !== surface) surface.prepend(landingStatusBand);
  document.documentElement.style.setProperty('--arcade-edge-color', color);
  document.querySelector('meta[name="theme-color"]').content = color;
}

const landingEdgeObserver = new MutationObserver(updateLandingEdge);
for (const surface of document.querySelectorAll('.screen, .overlay')) {
  landingEdgeObserver.observe(surface, { attributes: true, attributeFilter: ['class', 'hidden'] });
}
window.addEventListener('pageshow', updateLandingEdge);
updateLandingEdge();

function landingStorage(area, method, ...values) {
  try { return window[area][method](...values); }
  catch { return null; }
}

async function checkLandingSession(options) {
  try { await window.ArcadeApi?.getSession(options); }
  catch (error) { console.warn('Sessione non disponibile:', error); }
  renderLanding();
}

function account() {
  return window.ArcadeApi?.getUser()?.account === true;
}

function scene(id, focusId) {
  document.querySelectorAll('.screen').forEach(element => element.classList.toggle('active', element.id === id));
  $(focusId)?.focus();
}

function enterHub(character) {
  const target = new URL('hub/index.html', location.href);
  if (landingRelease) target.searchParams.set('v', landingRelease);
  if (character) target.hash = new URLSearchParams({ personaggio: character });
  location.replace(target.href);
}

function renderLanding() {
  const signedIn = account();
  $('explore').textContent = signedIn ? 'CONTINUA' : 'INIZIA';
  $('access').textContent = signedIn ? 'ESCI' : 'ACCEDI';
}

function drawCharacter() {
  const character = chars[pos];
  const pose = poseFiles[character.file];
  const image = $('char-img');
  image.classList.remove('pose-animated');
  image.src = pose ? 'assets/hub/pose/' + pose : 'assets/hub/player/' + character.file;
  image.alt = character.name;
  image.closest('.crop').classList.toggle('square-frame', Boolean(pose));
  void image.offsetWidth;
  if (pose) image.classList.add('pose-animated');
  $('char-name').textContent = character.name;
  $('char-role').textContent = character.role;
  $('dots').innerHTML = chars.map((_, i) => '<i class="' + (i === pos ? 'on' : '') + '"></i>').join('');
}

function moveCharacter(direction) {
  pos = (pos + direction + chars.length) % chars.length;
  drawCharacter();
}

$('explore').onclick = async () => {
  const button = $('explore');
  button.disabled = true;
  button.textContent = 'ATTENDI…';
  await landingSession;
  button.disabled = false;
  renderLanding();
  if (account()) {
    enterHub();
  } else {
    const saved = window.ArcadeApi?.getUser()?.character || landingStorage('localStorage', 'getItem', 'arcade_hub_character');
    pos = Math.max(0, chars.findIndex(character => character.file === saved));
    drawCharacter();
    scene('characters', 'choose');
  }
};
$('prev').onclick = () => moveCharacter(-1);
$('next').onclick = () => moveCharacter(1);
$('back').onclick = () => scene('landing', 'explore');
$('choose').onclick = () => {
  const character = chars[pos];
  landingStorage('localStorage', 'setItem', 'arcade_hub_character', character.file);
  landingStorage('localStorage', 'setItem', 'arcade_hub_character_name', character.name);
  if (!account()) {
    landingStorage('localStorage', 'removeItem', 'arcade_player_x');
    landingStorage('localStorage', 'removeItem', 'arcade_hub_intro_seen');
    landingStorage('sessionStorage', 'removeItem', 'arcade_game_pending');
    landingStorage('sessionStorage', 'removeItem', 'arcade_signup_after_game');
    landingStorage('localStorage', 'removeItem', 'arcade_game_pending');
  }
  enterHub(!account() ? character.file : undefined);
};
let startX = null;
$('characters').addEventListener('pointerdown', event => { startX = event.clientX; });
$('characters').addEventListener('pointercancel', () => { startX = null; });
$('characters').addEventListener('pointerup', event => {
  if (startX !== null && Math.abs(event.clientX - startX) > 45) {
    moveCharacter(event.clientX > startX ? -1 : 1);
  }
  startX = null;
});
$('characters').addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    moveCharacter(event.key === 'ArrowLeft' ? -1 : 1);
  }
});

function closeLogin() {
  $('login').hidden = true;
  $('landing').inert = false;
  $('access').focus();
}

$('access').onclick = async () => {
  const button = $('access');
  button.disabled = true;
  await landingSession;
  if (!account()) {
    button.disabled = false;
    $('login-error').textContent = '';
    $('login').hidden = false;
    $('landing').inert = true;
    $('login-email').focus();
    return;
  }
  try {
    await ArcadeApi.request('logout');
    landingStorage('localStorage', 'removeItem', 'arcade_hub_character');
    landingStorage('localStorage', 'removeItem', 'arcade_hub_character_name');
    landingStorage('localStorage', 'removeItem', 'arcade_player_x');
    renderLanding();
  } catch (error) {
    window.alert(error.message);
  } finally {
    button.disabled = false;
  }
};
$('login-x').onclick = closeLogin;
$('login').addEventListener('keydown', event => {
  if (event.key === 'Escape') closeLogin();
});
$('login-form').onsubmit = async event => {
  event.preventDefault();
  const email = norm($('login-email').value), button = event.submitter;
  button.disabled = true;
  $('login-error').textContent = '';
  try {
    if (!window.ArcadeApi) throw new Error('Accesso non disponibile. Riprova tra poco.');
    const { user } = await ArcadeApi.request('login', { email });
    if (user.character) landingStorage('localStorage', 'setItem', 'arcade_hub_character', user.character);
    closeLogin();
    renderLanding();
    enterHub();
  } catch (error) {
    $('login-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

const standalone = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (ios && !standalone) $('install-open').hidden = false;
addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  $('install-open').hidden = standalone;
});
$('install-open').onclick = () => {
  $('install-copy').innerHTML = ios ? 'Tocca <b>tre punti</b>, poi <b>Condividi</b>, <b>Visualizza altro</b> e <b>Aggiungi alla schermata Home</b>.' : 'Installa la web app e aggiungila alla schermata Home.';
  $('install-btn').hidden = !promptEvent;
  $('install').hidden = false;
  $('install-x').focus();
};
$('install-btn').onclick = async () => {
  await promptEvent?.prompt();
  promptEvent = null;
  $('install').hidden = true;
  $('install-open').hidden = true;
};
$('install-x').onclick = () => {
  $('install').hidden = true;
  $('install-open').focus();
};
addEventListener('appinstalled', () => {
  $('install').hidden = true;
  $('install-open').hidden = true;
});
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {}));
}
renderLanding();
let landingSession = checkLandingSession();
window.addEventListener('arcade:sessionchange', renderLanding);
function refreshLandingSession() {
  landingSession = checkLandingSession({ refresh: true });
}
window.addEventListener('online', refreshLandingSession);
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshLandingSession();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshLandingSession();
});
