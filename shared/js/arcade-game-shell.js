const ArcadeGameShell = (() => {
  const modalOpeners = new WeakMap();
  const trappedModals = new WeakSet();
  const firstSignupKey = 'arcade_first_game_signup_seen';
  const signupStorage = ['localStorage', 'sessionStorage'];
  let firstSignupStarted = false;
  let firstSignupSeen = false;
  let signupOnExit = false;

  function finishBoot() {
    document.getElementById('arcade-boot')?.remove();
    const api = window.ArcadeApi;
    if (!api || firstSignupStarted) return;
    firstSignupStarted = true;

    if (hasSeenFirstSignup() || api.getRememberedEmail?.()) {
      markSignupShownThisVisit();
      return;
    }
    window.addEventListener('arcade:sessionchange', () => offerFirstGameSignup(api.getUser()));
    api.getSession().then(offerFirstGameSignup, () => { /* Wait for a confirmed guest session. */ });
  }

  function renderAudioOptions(musicButton, sfxButton) {
    const musicMuted = window.AudioManager
      ? AudioManager.isMusicMuted()
      : false;
    const sfxMuted = window.AudioManager
      ? AudioManager.isSFXMuted()
      : false;

    musicButton.className = `toggle-btn ${!musicMuted ? 'active' : ''}`;
    musicButton.innerText = !musicMuted ? 'ON 🎵' : 'OFF 🔇';

    sfxButton.className = `toggle-btn ${!sfxMuted ? 'active' : ''}`;
    sfxButton.innerText = !sfxMuted ? 'ON 🔊' : 'OFF 🔇';
  }

  function bindAudioOptions(musicButton, sfxButton) {
    const render = () => renderAudioOptions(musicButton, sfxButton);

    musicButton.onclick = () => {
      if (window.AudioManager) AudioManager.toggleMusic();
      render();
    };

    sfxButton.onclick = () => {
      if (window.AudioManager) AudioManager.toggleSFX();
      render();
    };

    render();
    return render;
  }

  function showModal(modal) {
    if (!modal.contains(document.activeElement)) modalOpeners.set(modal, document.activeElement);
    modal.style.display = 'flex';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const title = modal.querySelector('.modal-title')?.textContent?.trim();
    if (title && !modal.hasAttribute('aria-labelledby')) modal.setAttribute('aria-label', title);
    const focusable = () => [...modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])')]
      .filter(element => element.getClientRects().length > 0);
    if (!trappedModals.has(modal)) {
      modal.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const elements = focusable();
        if (!elements.length) return;
        const index = elements.indexOf(document.activeElement);
        if (index >= 0 && (event.shiftKey ? index > 0 : index < elements.length - 1)) return;
        event.preventDefault();
        (event.shiftKey ? elements.at(-1) : elements[0]).focus();
      });
      trappedModals.add(modal);
    }
    focusable()[0]?.focus({ preventScroll: true });
  }

  function hideModal(modal) {
    const hasFocus = modal.contains(document.activeElement);
    modal.style.display = 'none';
    if (hasFocus) modalOpeners.get(modal)?.focus({ preventScroll: true });
  }

  function bindModalTransition(button, fromModal, toModal) {
    button.onclick = () => {
      hideModal(fromModal);
      showModal(toModal);
    };
  }

  function isSfxAllowed() {
    return window.AudioManager ? !AudioManager.isSFXMuted() : true;
  }

  function navigateToHub() {
    if (signupOnExit) rememberSignupChoice('requested');
    window.location.href = '../../hub/index.html';
  }

  function isGuest() {
    return !ArcadeApi.getUser()?.account;
  }

  function rememberSignupChoice(value) {
    try { sessionStorage.setItem('arcade_signup_after_game', value); }
    catch { /* The game can still be replayed when storage is disabled. */ }
  }

  function hasSeenFirstSignup() {
    return firstSignupSeen || signupStorage.some(area => {
      try { return window[area].getItem(firstSignupKey) === '1'; }
      catch { return false; }
    });
  }

  function markSignupShownThisVisit() {
    try {
      if (sessionStorage.getItem('arcade_signup_after_game') !== 'requested') rememberSignupChoice('shown');
    } catch { /* Storage is optional for the invitation itself. */ }
  }

  function offerFirstGameSignup(user) {
    const previous = document.getElementById('arcade-first-game-signup');
    if (user?.account === true) {
      previous?.remove();
      signupOnExit = false;
      return;
    }
    if (window.ArcadeApi.getRememberedEmail?.()) {
      previous?.remove();
      signupOnExit = false;
      markSignupShownThisVisit();
      return;
    }
    if (user?.account !== false || previous || document.getElementById('arcade-end-actions')) return;
    if (hasSeenFirstSignup()) {
      markSignupShownThisVisit();
      return;
    }

    const notice = document.createElement('aside');
    notice.id = 'arcade-first-game-signup';
    notice.setAttribute('aria-labelledby', 'arcade-first-game-signup-title');
    notice.innerHTML = `
      <h2 id="arcade-first-game-signup-title">Entra in classifica</h2>
      <p>Crea un account per ritrovare i tuoi punteggi e progressi.</p>
      <div class="arcade-first-signup-actions">
        <button type="button" data-action="signup">CREA ACCOUNT</button>
        <button type="button" data-action="dismiss">GIOCA COME OSPITE</button>
      </div>`;
    const exitButton = document.getElementById('btnExitTop');
    exitButton?.addEventListener('click', event => {
      if (event.isTrusted) signupOnExit = false;
    }, { capture: true });
    notice.querySelector('[data-action="signup"]').onclick = () => {
      if (exitButton?.disabled) return;
      signupOnExit = true;
      // Reuse the game's normal exit so a run already in progress can save.
      if (exitButton) exitButton.click();
      else navigateToHub();
    };
    function dismiss() {
      signupOnExit = false;
      notice.remove();
    }
    notice.querySelector('[data-action="dismiss"]').onclick = dismiss;
    notice.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') dismiss();
    });
    notice.addEventListener('keyup', event => event.stopPropagation());

    const host = document.querySelector('#game-wrapper, #wrapper') || document.body;
    host.append(notice);
    firstSignupSeen = true;
    for (const area of signupStorage) {
      try { window[area].setItem(firstSignupKey, '1'); break; }
      catch { /* Try the next available storage. */ }
    }
    markSignupShownThisVisit();
  }

  function showEndActions({ onRetry, onExit, retryLabel = '↻ RIPROVA' } = {}) {
    document.getElementById('arcade-first-game-signup')?.remove();
    signupOnExit = false;
    const previousOverlay = document.getElementById('arcade-end-actions');
    if (previousOverlay) {
      previousOverlay._cleanup?.();
      previousOverlay.remove();
    }

    const host = document.getElementById('canvas-container') || document.body;
    const overlay = document.createElement('div');
    overlay.id = 'arcade-end-actions';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Fine partita');
    const guest = isGuest();
    overlay.innerHTML = `<div class="arcade-end-card">
      ${guest ? `<div class="arcade-end-signup">
        <p>VUOI ENTRARE NELLA CLASSIFICA MONDIALE <strong>O RESTARE NELL’OMBRA?</strong></p>
        <button type="button" data-action="signup">CREA ACCOUNT</button>
      </div>` : ''}
      <div class="arcade-end-tabs">
        <button type="button" data-action="retry">↻ RIPROVA</button>
        <button type="button" data-action="exit">↗ ESCI</button>
      </div>
      <p class="arcade-end-feedback" role="status" hidden></p>
    </div>`;
    const signup = overlay.querySelector('[data-action="signup"]');
    const retry = overlay.querySelector('[data-action="retry"]');
    const exit = overlay.querySelector('[data-action="exit"]');
    const feedback = overlay.querySelector('.arcade-end-feedback');
    const actions = [signup, retry, exit].filter(Boolean);
    let leaving = false;
    retry.textContent = retryLabel;
    if (guest) rememberSignupChoice('shown');
    host.append(overlay);

    const lockedElements = [...document.querySelectorAll('.top-header, .control-deck, canvas, #pixel-punch-v2')]
      .filter(element => !overlay.contains(element))
      .map(element => ({ element, inert: element.inert, pointerEvents: element.style.pointerEvents }));
    lockedElements.forEach(({ element }) => {
      element.inert = true;
      element.style.pointerEvents = 'none';
    });

    const handleKeyboard = event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.stopImmediatePropagation();
      if (event.key === 'Tab' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        if (leaving) return;
        const from = actions.indexOf(document.activeElement);
        const step = event.shiftKey || event.key === 'ArrowLeft' ? -1 : 1;
        const next = from < 0 ? retry : actions[(from + step + actions.length) % actions.length];
        next.focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!leaving && !event.repeat) {
          (actions.includes(document.activeElement) ? document.activeElement : retry).click();
        }
      }
    };
    window.addEventListener('keydown', handleKeyboard, true);

    const cleanup = () => {
      window.removeEventListener('keydown', handleKeyboard, true);
      lockedElements.forEach(({ element, inert, pointerEvents }) => {
        element.inert = inert;
        element.style.pointerEvents = pointerEvents;
      });
    };
    overlay._cleanup = cleanup;

    function setBusy(busy) {
      leaving = busy;
      actions.forEach(button => { button.disabled = busy; });
      if (busy) feedback.hidden = true;
    }

    function showOperationFailure(message, button) {
      setBusy(false);
      feedback.textContent = message;
      feedback.hidden = false;
      button.focus();
    }

    retry.onclick = async () => {
      if (leaving) return;
      setBusy(true);
      try {
        await onRetry?.();
        cleanup();
        overlay.remove();
      } catch (error) {
        console.warn('Ripartenza non riuscita:', error);
        showOperationFailure('Ripartenza non riuscita. Riprova tra poco.', retry);
      }
    };
    async function leave(openSignup) {
      if (leaving) return;
      setBusy(true);
      if (openSignup) rememberSignupChoice('requested');
      try {
        if (onExit) await onExit();
        else navigateToHub();
      } catch (error) {
        console.warn('Uscita non riuscita:', error);
        if (openSignup) rememberSignupChoice('shown');
        showOperationFailure('Uscita non riuscita. Riprova tra poco.', openSignup ? signup : exit);
      }
    }
    exit.onclick = () => leave(false);
    if (signup) signup.onclick = () => leave(true);
    retry.focus({ preventScroll: true });
  }

  return {
    bindAudioOptions,
    bindModalTransition,
    finishBoot,
    hideModal,
    isSfxAllowed,
    navigateToHub,
    showEndActions,
    showModal
  };
})();

window.ArcadeGameShell = ArcadeGameShell;
