const chars=[['Tommaso','tommi.png','Founder'],['Giampaolo','giampa.png','Founder'],['Paolo','bretto.png','Founder'],['Davide','dave.png','Videomaker Senior'],['Tobias','tobi.png','Editor Junior'],['Luca','rabe.png','Videomaker Senior'],['Giulia','giulia.png','Editor Senior'],['Laura','laura.png','Grafica Senior'],['Guido','guido.png','Grafico Junior'],['Iris','iris.png','Producer Junior'],['Cristina','tosatto.png','Producer Senior'],['Rachele','rache.png','Producer Senior']].map(([name,file,role])=>({name,file,role}));
const $ = id => document.getElementById(id);
const norm = value => String(value || '').trim().toLocaleLowerCase('it');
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

function account() {
  return ArcadeApi.getUser()?.account === true;
}

function scene(id, focusId) {
  document.querySelectorAll('.screen').forEach(element => element.classList.toggle('active', element.id === id));
  $(focusId)?.focus();
}

function enterHub() {
  location.replace('hub/index.html');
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

$('explore').onclick = () => {
  if (account()) {
    enterHub();
  } else {
    const saved = localStorage.getItem('arcade_hub_character');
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
  localStorage.setItem('arcade_hub_character', character.file);
  localStorage.setItem('arcade_hub_character_name', character.name);
  if (!account()) {
    localStorage.removeItem('arcade_player_x');
    localStorage.removeItem('arcade_hub_intro_seen');
    sessionStorage.removeItem('arcade_game_pending');
    sessionStorage.removeItem('arcade_signup_after_game');
    localStorage.removeItem('arcade_game_pending');
  }
  enterHub();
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
  if (!account()) {
    $('login-error').textContent = '';
    $('login').hidden = false;
    $('landing').inert = true;
    $('login-email').focus();
    return;
  }
  const button = $('access');
  button.disabled = true;
  try {
    const { user } = await ArcadeApi.request('logout');
    ArcadeApi.setUser(user);
    localStorage.removeItem('arcade_hub_character');
    localStorage.removeItem('arcade_hub_character_name');
    localStorage.removeItem('arcade_player_x');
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
    await ArcadeApi.getSession();
    const { user } = await ArcadeApi.request('login', { email });
    ArcadeApi.setUser(user);
    if (user.character) localStorage.setItem('arcade_hub_character', user.character);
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
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
renderLanding();
ArcadeApi.getSession().then(renderLanding).catch(error => console.warn('Sessione non disponibile:', error));
