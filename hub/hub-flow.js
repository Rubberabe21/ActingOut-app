(()=>{
const $=id=>document.getElementById(id),chars=[['Tommaso','tommi.png','Founder'],['Giampaolo','giampa.png','Founder'],['Paolo','bretto.png','Founder'],['Davide','dave.png','Videomaker Senior'],['Tobias','tobi.png','Editor Junior'],['Luca','rabe.png','Videomaker Senior'],['Giulia','giulia.png','Editor Senior'],['Laura','laura.png','Grafica Senior'],['Guido','guido.png','Grafico Junior'],['Iris','iris.png','Producer Junior'],['Cristina','tosatto.png','Producer Senior'],['Rachele','rache.png','Producer Senior']];
const norm=v=>String(v||'').trim().toLocaleLowerCase('it');
let charPos = 0;
let pickerTrigger;
let pickerUserId;
const isGuest = () => !window.ArcadeApi?.getUser()?.account;

function overlay(id, html) {
  let node = $(id);
  if (!node) {
    node = document.createElement('div');
    node.id = id;
    node.className = 'flow-overlay';
    node.hidden = true;
    document.body.append(node);
    window.observeStudioLayer?.(node);
    if (id === 'account-choice') bindDialogKeys(node, () => {
      node.querySelector('#login-back, #account-back, #stay-anon')?.click();
    });
  }
  node.innerHTML = `<section class="flow-card" role="dialog" aria-modal="true" aria-labelledby="${id}-title">${html}</section>`;
  node.hidden = false;
}

function close(id) {
  const node = $(id);
  if (node) node.hidden = true;
}

function accountChoice() {
  overlay('account-choice', `
    <h2 id="account-choice-title" class="account-choice-title">VUOI ENTRARE NELLA CLASSIFICA MONDIALE <span>O RESTARE NELL’OMBRA?</span></h2>
    <button id="create-account" class="flow-primary">CREA ACCOUNT</button>
    <button id="stay-anon" class="flow-secondary">RESTA ANONIMO</button>`);
  $('stay-anon').onclick = () => {
    close('account-choice');
    menuButton.focus();
  };
  $('create-account').onclick = () => accountForm();
  $('create-account').focus();
}

function accountForm(back = accountChoice) {
  overlay('account-choice', `
    <h2 id="account-choice-title">CREA IL TUO ACCOUNT</h2>
    <p>La mail sarà la tua unica credenziale di accesso. Ricontrollala bene.</p>
    <form id="account-form">
      <label for="new-name">NOME</label>
      <input id="new-name" autocomplete="given-name" maxlength="18" required>
      <label for="new-email">MAIL DI ACCESSO</label>
      <input id="new-email" type="email" autocomplete="email" autocapitalize="none" required>
      <p id="account-error" class="flow-error" role="status"></p>
      <button type="submit" class="flow-primary">CREA ACCOUNT</button>
      <button type="button" id="account-back" class="flow-secondary">INDIETRO</button>
    </form>`);
  $('account-back').onclick = back;
  $('account-form').onsubmit = register;
  $('new-name').focus();
}

function loginForm() {
  overlay('account-choice', `
    <h2 id="account-choice-title">ACCEDI</h2>
    <p>Inserisci la mail scelta quando hai creato l’account.</p>
    <form id="hub-login-form">
      <label for="hub-login-email">MAIL DI ACCESSO</label>
      <input id="hub-login-email" type="email" autocomplete="email" autocapitalize="none" required>
      <p id="hub-login-error" class="flow-error" role="status"></p>
      <button type="submit" class="flow-primary">ENTRA</button>
      <button type="button" id="new-account" class="flow-secondary">CREA ACCOUNT</button>
      <button type="button" id="login-back" class="flow-secondary">INDIETRO</button>
    </form>`);
  $('hub-login-form').onsubmit = login;
  $('new-account').onclick = () => accountForm(loginForm);
  $('login-back').onclick = () => {
    close('account-choice');
    openStudioMenu($('header-user-btn'));
  };
  $('hub-login-email').focus();
}

async function register(event) {
  event.preventDefault();
  const username = $('new-name').value.trim();
  const email = norm($('new-email').value);
  const character = preferredStudioCharacter();
  const user = await authenticate(event.currentTarget, $('account-error'), 'register', {
    username, email, character, isAnonymous: true
  });
  if (user) openProfileModal();
}

async function login(event) {
  event.preventDefault();
  const email = norm($('hub-login-email').value);
  const user = await authenticate(event.currentTarget, $('hub-login-error'), 'login', { email });
  if (!user) return;
  if (studioState === 'ready') menuButton.focus();
}

async function authenticate(form, errorMessage, action, payload) {
  const buttons = form.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  errorMessage.textContent = '';
  try {
    if (!window.ArcadeApi) throw new Error('Accesso non disponibile. Riprova tra poco.');
    const { user } = await ArcadeApi.request(action, payload);
    if (isStudioCharacter(user.character)) {
      clearRequestedCharacter();
      rememberCharacter(user.character);
    }
    form.reset();
    close('account-choice');
    updateHeaderDOM();
    return user;
  } catch (error) {
    errorMessage.textContent = error.message;
    return null;
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}

function rememberCharacter(file) {
  studioPrefs.set('arcade_hub_character', file);
  studioPrefs.set('arcade_hub_character_name', STUDIO_NAMES[file]);
}

function characterPicker(trigger) {
  pickerTrigger = trigger;
  const user = window.ArcadeApi?.getUser();
  pickerUserId = user?.id;
  const saved = preferredStudioCharacter();
  charPos = Math.max(0, chars.findIndex(character => character[1] === saved));
  drawCharacter();
  $('flow-save-char').focus();
}

async function saveCharacter(file) {
  const api = window.ArcadeApi;
  if (!api) throw new Error('Connessione non disponibile. Riprova per salvare il personaggio.');
  const actor = await api.getSession();
  if (!actor || (pickerUserId && actor.id !== pickerUserId)) throw new Error('È cambiato il giocatore. Riapri la scelta del personaggio.');
  const { user } = await api.request('update-account', { character: file, expectedUserId: actor.id });
  if (api.getUser()?.id !== actor.id) throw new Error('È cambiato il giocatore.');
  clearRequestedCharacter();
  rememberCharacter(file);
  close('character-picker');
  $('profile-modal').style.display = 'none';
  api.setUser(user);
  if (studioState === 'ready') menuButton.focus();
}
const poseFiles = {
  'iris.png': 'iris_frontale.png',
  'rabe.png': 'rabe_frontale.png',
  'laura.png': 'laura_frontale.png',
  'guido.png': 'guido_frontale.png',
  'bretto.png': 'bretto_frontale.png',
  'tobi.png': 'tobi_frontale.png'
};
function drawCharacter() {
  const [name, file, role] = chars[charPos];
  const pose = poseFiles[file];
  const src = pose ? `../assets/hub/pose/${pose}` : `../assets/hub/player/${file}`;
  overlay('character-picker', `
    <div id="character-picker-title" class="flow-picker-title">SCEGLI IL TUO<br>PERSONAGGIO</div>
    <div class="flow-char-row">
      <button id="flow-prev" aria-label="Precedente">‹</button>
      <article>
        <div class="flow-char-preview ${pose ? 'square-frame' : ''}"><img class="${pose ? 'pose-animated' : ''}" src="${src}" alt="${name}"></div>
        <h2>${name}</h2><p>${role}</p>
        <div class="flow-char-dots">${chars.map((_,i) => `<i class="${i === charPos ? 'active' : ''}"></i>`).join('')}</div>
      </article>
      <button id="flow-next" aria-label="Successivo">›</button>
    </div>
    <p id="flow-character-error" class="flow-error" role="status" hidden></p>
    <button id="flow-save-char" class="flow-primary">SCEGLI</button>
    <button id="flow-cancel-char" class="flow-secondary">ANNULLA</button>`);
  const step = (direction, id) => {
    charPos = (charPos + direction + chars.length) % chars.length;
    drawCharacter();
    $(id).focus();
  };
  $('flow-prev').onclick = () => step(-1, 'flow-prev');
  $('flow-next').onclick = () => step(1, 'flow-next');
  const cancel = $('flow-cancel-char');
  cancel.onclick = () => {
    close('character-picker');
    if (pickerTrigger === $('menu-character-btn')) openStudioMenu(pickerTrigger);
    else pickerTrigger?.focus();
  };
  $('character-picker').onkeydown = event => {
    if (cancel.disabled) return;
    if (event.key === 'Escape') { event.preventDefault(); cancel.click(); }
    if (event.key !== 'Tab') return;
    const buttons = Array.from($('character-picker').querySelectorAll('button:not([hidden]):not(:disabled)'));
    if (event.shiftKey && document.activeElement === buttons[0]) {
      event.preventDefault(); buttons[buttons.length - 1].focus();
    } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
      event.preventDefault(); buttons[0].focus();
    }
  };
  $('flow-save-char').onclick = async () => {
    const buttons = $('character-picker').querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; });
    const errorMessage = $('flow-character-error');
    errorMessage.hidden = true;
    try {
      await saveCharacter(file);
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  };
}
function addProfileActions() {
  const tabs = document.querySelector('.profile-tabs');
  if (!tabs || $('change-acting-character')) return;
  const button = document.createElement('button');
  button.id = 'change-acting-character';
  button.className = 'auth-btn profile-character-button';
  button.textContent = 'PERSONAGGIO DELLO STUDIO';
  button.onclick = () => characterPicker(button);
  tabs.before(button);
}
$('header-user-btn').addEventListener('click', () => {
  leaveStudioMenu();
  if (isGuest()) loginForm();
  else {
    openProfileModal();
    $('toggle-edit-btn').focus();
  }
});
$('menu-character-btn').addEventListener('click', event => {
  leaveStudioMenu();
  characterPicker(event.currentTarget);
});
bindDialogKeys($('profile-modal'), () => $('profile-close-btn').click());
function showGamePointer(){if(document.querySelector('.game-pointer'))return;const tip=document.createElement('div');tip.className='game-pointer';tip.innerHTML='<img src="../assets/hub/freccia_giocare.png" alt="Per giocare, vai a destra">';($('game-wrapper')||document.body).append(tip)}
const storyModal=$('intro-story-modal'),storyObserver=new MutationObserver(()=>{if(storyModal.style.display==='none'&&studioPrefs.get('arcade_hub_intro_seen')==='true')showGamePointer()});storyObserver.observe(storyModal,{attributes:true,attributeFilter:['style']});
function offerGameSignup(user) {
  if (!user) return;
  const signupAfterGame = studioSessionPrefs.get('arcade_signup_after_game');
  const gamePending = studioSessionPrefs.get('arcade_game_pending') === 'true'
    || studioPrefs.get('arcade_game_pending') === 'true';
  studioSessionPrefs.remove('arcade_signup_after_game');
  studioSessionPrefs.remove('arcade_game_pending');
  studioPrefs.remove('arcade_game_pending');
  if (user.account || signupAfterGame === 'shown' || (!gamePending && signupAfterGame !== 'requested')) return;
  function showWhenAvailable() {
    if (!isGuest() || $('account-choice')?.hidden === false) return;
    const activePanel = document.querySelector('.flow-overlay:not([hidden])');
    if (activePanel) {
      const observer = new MutationObserver(() => {
        if (!activePanel.hidden) return;
        observer.disconnect();
        showWhenAvailable();
      });
      observer.observe(activePanel, { attributes: true, attributeFilter: ['hidden'] });
      return;
    }
    if (signupAfterGame === 'requested') accountForm();
    else accountChoice();
  }
  setTimeout(showWhenAvailable, 700);
}
hubSession.then(offerGameSignup);
window.addEventListener('arcade:sessionchange', () => offerGameSignup(window.ArcadeApi?.getUser()));
addProfileActions();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  const scene = game?.scene.getScene('MainHub');
  if (scene) {
    scene.isMovingLeft = false;
    scene.isMovingRight = false;
    scene.player?.setVelocityX(0);
  }
});
})();
