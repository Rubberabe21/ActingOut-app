const chars = StudioCharacters.roster;
const $ = id => document.getElementById(id);
const norm = value => String(value || '').trim().toLocaleLowerCase('it');
const landingRelease = new URL(document.currentScript.src).searchParams.get('v');
let pos = 0;
let promptEvent;
let landingSessionReady = false;
let landingActionPending = false;

const landingLogo = $('landing-logo');
const logoIntro = $('logo-intro');
const logoFrame = $('logo-frame');
const logoVideo = logoFrame && logoIntro instanceof HTMLVideoElement ? logoIntro : null;
const logoPlayButton = $('logo-play');
const updateAppButton = $('app-update');
const updateAppCopy = $('app-update-copy');
const videoFrameCallbacks = Boolean(logoVideo?.requestVideoFrameCallback && logoVideo?.cancelVideoFrameCallback);
let logoPageShown = false;
let logoPlayed = false;
let logoPlaybackRequest;
let logoPlaybackAttempt = 0;
let logoFrameRequest = 0;
let previousLogoFrame = -1;
let compositeLogoFrame;

function clearLandingLogoFrame() {
  if (videoFrameCallbacks) logoVideo.cancelVideoFrameCallback(logoFrameRequest);
  else cancelAnimationFrame(logoFrameRequest);
  logoFrameRequest = 0;
  previousLogoFrame = -1;
  logoVideo.hidden = true;
  logoFrame.hidden = true;
}

function showStaticLogo() {
  clearLandingLogoFrame();
  landingLogo.removeAttribute('data-intro-pending');
}

function resetLandingLogo() {
  if (!logoVideo) return;
  cancelAnimationFrame(logoPlaybackRequest);
  logoPlaybackAttempt++;
  logoVideo.pause();
  if (logoVideo.currentTime > 0) logoVideo.currentTime = 0;
  clearLandingLogoFrame();
  landingLogo.setAttribute('data-intro-pending', '');
  logoPlayButton.hidden = true;
  logoPlayed = false;
}

function renderLandingLogo() {
  if (!compositeLogoFrame && typeof createLogoCompositor === 'function') compositeLogoFrame = createLogoCompositor(logoFrame);
  if (!compositeLogoFrame) {
    showStaticLogo();
    return;
  }
  const attempt = ++logoPlaybackAttempt;
  logoPlayButton.hidden = true;
  landingLogo.setAttribute('data-intro-pending', '');
  logoVideo.hidden = false;
  logoVideo.play().catch(error => {
    if (attempt !== logoPlaybackAttempt) return;
    showStaticLogo();
    logoPlayButton.hidden = error.name !== 'NotAllowedError';
  });
}

function queueLogoFrame() {
  logoFrameRequest = videoFrameCallbacks
    ? logoVideo.requestVideoFrameCallback(drawLogoFrame)
    : requestAnimationFrame(drawLogoFrame);
}

function drawLogoFrame() {
  logoFrameRequest = 0;
  if (logoVideo.hidden || logoVideo.paused) return;

  const frame = Math.floor(logoVideo.currentTime * 25);
  if (logoVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && (videoFrameCallbacks || frame !== previousLogoFrame)) {
    if (!compositeLogoFrame(logoVideo)) {
      logoVideo.pause();
      showStaticLogo();
      return;
    }
    logoFrame.hidden = false;
    previousLogoFrame = frame;
  }
  queueLogoFrame();
}

function playLandingLogo() {
  if (!logoVideo?.src || !logoPageShown || logoPlayed || document.hidden || !$('landing').classList.contains('active')) return;
  if (logoVideo.error) {
    showStaticLogo();
    return;
  }

  logoPlayed = true;
  logoPlaybackRequest = requestAnimationFrame(renderLandingLogo);
}

if (logoVideo) {
  logoVideo.addEventListener('playing', () => {
    if (!logoVideo.hidden && !logoFrameRequest) queueLogoFrame();
  });
  logoVideo.addEventListener('ended', showStaticLogo);
  logoVideo.addEventListener('error', showStaticLogo);
  logoPlayButton.addEventListener('click', renderLandingLogo);
  logoVideo.src = logoVideo.dataset.src;
}
window.addEventListener('pageshow', () => {
  logoPageShown = true;
  playLandingLogo();
});
window.addEventListener('pagehide', () => {
  logoPageShown = false;
  resetLandingLogo();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) resetLandingLogo();
  else playLandingLogo();
});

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
  finally {
    landingSessionReady = true;
    renderLanding();
  }
}

function account() {
  return window.ArcadeApi?.getUser()?.account === true;
}

function rememberedAccount() {
  return Boolean(window.ArcadeApi?.getRememberedEmail?.());
}

function returningAccount() {
  return account() || rememberedAccount();
}

function scene(id, focusId) {
  document.querySelectorAll('.screen').forEach(element => element.classList.toggle('active', element.id === id));
  if (id === 'landing') playLandingLogo();
  else resetLandingLogo();
  $(focusId)?.focus();
}

function enterHub(character) {
  const target = new URL('hub/index.html', location.href);
  if (landingRelease) target.searchParams.set('v', landingRelease);
  if (character) target.hash = new URLSearchParams({ personaggio: character });
  location.replace(target.href);
}

function renderLanding() {
  const returning = landingSessionReady && returningAccount();
  $('explore').textContent = landingSessionReady ? (returning ? 'CONTINUA' : 'INIZIA') : 'ATTENDI…';
  $('access').textContent = landingSessionReady ? (returning ? 'ESCI' : 'ACCEDI') : 'ATTENDI…';
  $('explore').disabled = !landingSessionReady || landingActionPending;
  $('access').disabled = !landingSessionReady || landingActionPending;
}

function drawCharacter() {
  const character = chars[pos];
  StudioCharacters.renderPreview($('char-img'), character);
  $('char-name').textContent = character.name;
  $('char-role').textContent = character.role;
  $('dots').innerHTML = chars.map((_, i) => '<i class="' + (i === pos ? 'on' : '') + '"></i>').join('');
}

function moveCharacter(direction) {
  pos = (pos + direction + chars.length) % chars.length;
  drawCharacter();
}

$('explore').onclick = async () => {
  const resumeRequested = landingSessionReady && returningAccount();
  landingActionPending = true;
  renderLanding();
  await landingSession;

  let resumeError;
  if (!account() && resumeRequested) {
    try { await window.ArcadeApi?.resumeRememberedAccount?.(); }
    catch (error) { resumeError = error; }
  }

  landingActionPending = false;
  renderLanding();
  if (account()) {
    enterHub();
  } else if (resumeRequested) {
    openLogin(resumeError?.message || 'Accesso non disponibile. Riprova tra poco.');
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

const loginDialog = $('login');
const loginForm = $('login-form');
const loginEmail = $('login-email');
let loginViewportBaseline = 0;
let loginViewportFrame = 0;

function syncLoginViewport(keepFieldVisible = false) {
  loginViewportFrame = 0;
  if (loginDialog.hidden) return;

  const viewport = window.visualViewport;
  const height = Math.max(1, Math.round(viewport?.height || window.innerHeight));
  const offsetTop = Math.max(0, Math.round(viewport?.offsetTop || 0));
  loginViewportBaseline = Math.max(loginViewportBaseline, height);
  loginDialog.style.setProperty('--login-vv-height', `${height}px`);
  loginDialog.style.setProperty('--login-vv-top', `${offsetTop}px`);

  const keyboardOpen = document.activeElement === loginEmail && loginViewportBaseline - height > 100;
  loginDialog.classList.toggle('keyboard-open', keyboardOpen);
  if (keyboardOpen && keepFieldVisible) {
    // Keep keyboard-induced scrolling inside the form, away from the page viewport.
    const formTop = loginForm.getBoundingClientRect().top + loginForm.clientTop;
    const field = loginEmail.getBoundingClientRect();
    const top = formTop + 8;
    const bottom = formTop + loginForm.clientHeight - 8;
    if (field.top < top) loginForm.scrollTop += field.top - top;
    else if (field.bottom > bottom) loginForm.scrollTop += field.bottom - bottom;
  }
}

function queueLoginViewport(keepFieldVisible = false) {
  cancelAnimationFrame(loginViewportFrame);
  loginViewportFrame = requestAnimationFrame(() => syncLoginViewport(keepFieldVisible));
}

function openLogin(errorMessage = '') {
  $('login-error').textContent = errorMessage;
  const rememberedEmail = window.ArcadeApi?.getRememberedEmail?.();
  if (!loginEmail.value && rememberedEmail) loginEmail.value = rememberedEmail;
  loginDialog.hidden = false;
  loginDialog.scrollTop = 0;
  loginForm.scrollTop = 0;
  $('landing').inert = true;
  const viewport = window.visualViewport;
  loginViewportBaseline = Math.max(window.innerHeight, viewport?.height || 0);
  syncLoginViewport();
  requestAnimationFrame(() => {
    loginEmail.focus({ preventScroll: true });
    queueLoginViewport(true);
  });
}

function closeLogin() {
  if (loginDialog.hidden) return;
  cancelAnimationFrame(loginViewportFrame);
  loginViewportFrame = 0;
  loginEmail.blur();
  loginDialog.hidden = true;
  loginDialog.classList.remove('keyboard-open');
  loginDialog.style.removeProperty('--login-vv-height');
  loginDialog.style.removeProperty('--login-vv-top');
  loginViewportBaseline = 0;
  $('landing').inert = false;
  $('access').focus({ preventScroll: true });
}

window.visualViewport?.addEventListener('resize', () => queueLoginViewport(true));
window.visualViewport?.addEventListener('scroll', () => queueLoginViewport(true));
window.addEventListener('resize', () => queueLoginViewport(true));
loginEmail.addEventListener('focus', () => queueLoginViewport(true));
loginEmail.addEventListener('blur', () => queueLoginViewport());

$('access').onclick = async () => {
  // Preserve the action the player actually saw: an ACCEDI tap made while the
  // session is loading must never turn into ESCI after the session resolves.
  const logoutRequested = landingSessionReady && returningAccount();
  landingActionPending = true;
  renderLanding();
  await landingSession;
  if (!logoutRequested) {
    landingActionPending = false;
    renderLanding();
    if (account()) {
      return;
    }
    openLogin();
    return;
  }
  if (!returningAccount()) {
    landingActionPending = false;
    renderLanding();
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
    landingActionPending = false;
    renderLanding();
  }
};
$('login-x').onclick = closeLogin;
loginDialog.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeLogin();
});
loginForm.onsubmit = async event => {
  event.preventDefault();
  const email = norm($('login-email').value);
  const button = event.submitter || loginForm.querySelector('.login-submit');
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
    queueLoginViewport(true);
  } finally {
    button.disabled = false;
  }
};

const standalone = matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installDialog = $('install');
const openInstallButton = $('install-open');
const closeInstallButton = $('install-x');
const installButton = $('install-btn');

function closeInstall() {
  if (installDialog.hidden) return;
  installDialog.hidden = true;
  $('landing').inert = false;
  (openInstallButton.hidden ? $('explore') : openInstallButton).focus();
}

if (ios && !standalone) openInstallButton.hidden = false;
addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  openInstallButton.hidden = standalone;
});
openInstallButton.onclick = () => {
  $('install-copy').innerHTML = ios ? 'Tocca <b>tre punti</b>, poi <b>Condividi</b>, <b>Visualizza altro</b> e <b>Aggiungi alla schermata Home</b>.' : 'Installa la web app e aggiungila alla schermata Home.';
  installButton.hidden = !promptEvent;
  installDialog.hidden = false;
  $('landing').inert = true;
  closeInstallButton.focus();
};
installButton.onclick = async () => {
  await promptEvent?.prompt();
  promptEvent = null;
  openInstallButton.hidden = true;
  closeInstall();
};
closeInstallButton.onclick = closeInstall;
installDialog.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeInstall();
  } else if (event.key === 'Tab') {
    const last = installButton.hidden ? closeInstallButton : installButton;
    const edge = event.shiftKey ? closeInstallButton : last;
    if (document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? last : closeInstallButton).focus();
    }
  }
});
addEventListener('appinstalled', () => {
  openInstallButton.hidden = true;
  closeInstall();
});

let updateLabelTimer;
function restoreUpdateLabel(delay = 2200) {
  clearTimeout(updateLabelTimer);
  updateLabelTimer = setTimeout(() => {
    updateAppButton.disabled = false;
    updateAppButton.textContent = 'AGGIORNA APP';
  }, delay);
}

function waitForWorkerActivation(registration, timeoutMs = 8000) {
  const worker = registration.installing || registration.waiting;
  if (!worker || worker.state === 'activated') return Promise.resolve();
  return new Promise(resolve => {
    const timeout = setTimeout(finish, timeoutMs);
    function finish() {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', checkState);
      resolve();
    }
    function checkState() {
      if (worker.state === 'activated' || worker.state === 'redundant') finish();
    }
    worker.addEventListener('statechange', checkState);
    checkState();
  });
}

function refreshAppShell(worker, timeoutMs = 12000) {
  if (!worker) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => reject(new Error('Aggiornamento cache scaduto.')), timeoutMs);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      if (event.data?.ok) resolve();
      else reject(new Error('Aggiornamento cache non completato.'));
    };
    worker.postMessage({ type: 'ARCADE_REFRESH_SHELL' }, [channel.port2]);
  });
}

const updateReleaseKey = 'arcade_app_updated_release';
const currentUpdateRelease = landingRelease || 'current';
const updateSuccessCopy = 'Tutto aggiornato. I pixel sono freschi di giornata.';
if (landingStorage('localStorage', 'getItem', updateReleaseKey) === currentUpdateRelease) {
  updateAppCopy.textContent = updateSuccessCopy;
}

updateAppButton.onclick = async () => {
  if (updateAppButton.disabled) return;
  clearTimeout(updateLabelTimer);

  if (!navigator.onLine) {
    updateAppButton.disabled = true;
    updateAppButton.textContent = 'NESSUNA CONNESSIONE';
    restoreUpdateLabel();
    return;
  }

  updateAppButton.disabled = true;
  updateAppButton.textContent = 'AGGIORNAMENTO…';

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration()
        || await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      await registration.update();
      await waitForWorkerActivation(registration);
      try {
        await refreshAppShell(registration.active || navigator.serviceWorker.controller);
      } catch (error) {
        console.warn('Aggiornamento completo della cache non riuscito, uso il ricaricamento diretto:', error);
      }
    }

    await fetch(location.href, { cache: 'reload', credentials: 'same-origin' });
    landingStorage('localStorage', 'setItem', updateReleaseKey, currentUpdateRelease);
    updateAppCopy.textContent = updateSuccessCopy;
    const target = new URL(location.href);
    target.searchParams.set('app-update', Date.now().toString());
    target.hash = '';
    location.replace(target.href);
  } catch (error) {
    console.warn('Aggiornamento app non riuscito:', error);
    updateAppButton.textContent = 'RIPROVA';
    restoreUpdateLabel();
  }
};

if ('serviceWorker' in navigator) {
  addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      if (navigator.onLine) await registration.update();
    } catch { /* L'app resta utilizzabile anche senza service worker. */ }
  });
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
