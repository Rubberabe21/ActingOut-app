(()=>{
const $=id=>document.getElementById(id),chars=[['Tommaso','tommi.png','Founder'],['Giampaolo','giampa.png','Founder'],['Paolo','bretto.png','Founder'],['Davide','dave.png','Videomaker Senior'],['Tobias','tobi.png','Editor Junior'],['Luca','rabe.png','Videomaker Senior'],['Giulia','giulia.png','Editor Senior'],['Laura','laura.png','Grafica Senior'],['Guido','guido.png','Grafico Junior'],['Iris','iris.png','Producer Junior'],['Cristina','tosatto.png','Producer Senior'],['Rachele','rache.png','Producer Senior']];
const norm=v=>String(v||'').trim().toLocaleLowerCase('it');let charPos=0;
const isGuest = () => !ArcadeApi.getUser()?.account;

function overlay(id, html) {
  let node = $(id);
  if (!node) {
    node = document.createElement('div');
    node.id = id;
    node.className = 'flow-overlay';
    document.body.append(node);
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
    $('header-games-btn').focus();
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
    $('header-user-btn').focus();
  };
  $('hub-login-email').focus();
}

async function register(event) {
  event.preventDefault();
  const username = $('new-name').value.trim();
  const email = norm($('new-email').value);
  const character = localStorage.getItem('arcade_hub_character') || undefined;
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
  const scene = game?.scene.getScene('MainHub');
  const preferredSkin = localStorage.getItem('arcade_hub_character');
  if (scene?.selectedSkin && preferredSkin && scene.selectedSkin !== preferredSkin) location.reload();
  else $('header-user-btn').focus();
}

async function authenticate(form, errorMessage, action, payload) {
  const buttons = form.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  errorMessage.textContent = '';
  try {
    await ArcadeApi.getSession();
    const { user } = await ArcadeApi.request(action, payload);
    ArcadeApi.setUser(user);
    if (!localStorage.getItem('arcade_hub_character')) {
      const character = chars.find(item => item[1] === user.character);
      if (character) rememberCharacter(character);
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

function rememberCharacter(character) {
  localStorage.setItem('arcade_hub_character', character[1]);
  localStorage.setItem('arcade_hub_character_name', character[0]);
}

function characterPicker(){const saved=localStorage.getItem('arcade_hub_character') || ArcadeApi.getUser()?.character,at=chars.findIndex(c=>c[1]===saved);charPos=at<0?0:at;drawCharacter()}
const poseFiles = {
  'iris.png': 'iris_frontale.png',
  'rabe.png': 'rabe_frontale.png',
  'laura.png': 'laura_frontale.png',
  'guido.png': 'guido_frontale.png',
  'bretto.png': 'bretto_frontale.png',
  'tobi.png': 'tobi_frontale.png'
};
function drawCharacter() {
  const character = chars[charPos];
  const [name, file, role] = character;
  const pose = poseFiles[file];
  const src = pose ? `../assets/hub/pose/${pose}` : `../assets/hub/player/${file}`;
  overlay('character-picker', `
    <div id="character-picker-title" class="flow-picker-title">CHI VUOI USARE<br>DI ACTING?</div>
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
  $('flow-prev').onclick = () => { charPos = (charPos + chars.length - 1) % chars.length; drawCharacter(); };
  $('flow-next').onclick = () => { charPos = (charPos + 1) % chars.length; drawCharacter(); };
  $('flow-cancel-char').onclick = () => close('character-picker');
  $('flow-save-char').onclick = async () => {
    const buttons = $('character-picker').querySelectorAll('button');
    buttons.forEach(button => { button.disabled = true; });
    const errorMessage = $('flow-character-error');
    errorMessage.hidden = true;
    try {
      const { user } = await ArcadeApi.request('update-account', { character: file, expectedUserId: ArcadeApi.getUser()?.id });
      ArcadeApi.setUser(user);
      rememberCharacter(character);
      location.reload();
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  };
}
function addProfileActions(){const tabs=document.querySelector('.profile-tabs');if(!tabs||$('change-acting-character'))return;const char=document.createElement('button');char.id='change-acting-character';char.className='auth-btn profile-character-button';char.textContent='CAMBIA PERSONAGGIO DI ACTING';char.onclick=characterPicker;tabs.before(char)}
$('header-user-btn').addEventListener('click', () => isGuest() ? loginForm() : openProfileModal());
$('header-score-btn').addEventListener('click', () => isGuest() ? accountForm() : openProfileModal());
function showGamePointer(){if(document.querySelector('.game-pointer'))return;const tip=document.createElement('div');tip.className='game-pointer';tip.innerHTML='<img src="../assets/hub/freccia_giocare.png" alt="Per giocare, vai a destra">';($('game-wrapper')||document.body).append(tip)}
const storyModal=$('intro-story-modal'),storyObserver=new MutationObserver(()=>{if(storyModal.style.display==='none'&&localStorage.getItem('arcade_hub_intro_seen')==='true')showGamePointer()});storyObserver.observe(storyModal,{attributes:true,attributeFilter:['style']});
function offerGameSignup(user) {
  if (!user) return;
  const signupAfterGame = sessionStorage.getItem('arcade_signup_after_game');
  const gamePending = sessionStorage.getItem('arcade_game_pending') === 'true'
    || localStorage.getItem('arcade_game_pending') === 'true';
  sessionStorage.removeItem('arcade_signup_after_game');
  sessionStorage.removeItem('arcade_game_pending');
  localStorage.removeItem('arcade_game_pending');
  if (user.account || signupAfterGame === 'shown' || (!gamePending && signupAfterGame !== 'requested')) return;
  setTimeout(() => {
    if (!isGuest() || $('account-choice')?.hidden === false) return;
    if (signupAfterGame === 'requested') accountForm();
    else accountChoice();
  }, 700);
}
hubSession.then(offerGameSignup);
window.addEventListener('online', () => ArcadeApi.getSession().then(offerGameSignup).catch(() => {}));
addProfileActions();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !window.Phaser || typeof game === 'undefined') return;
  const scene = game.scene.getScene('MainHub');
  if (scene) {
    scene.isMovingLeft = false;
    scene.isMovingRight = false;
    scene.player?.setVelocityX(0);
  }
});
})();
