const ArcadeGameShell = (() => {
  const modalOpeners = new WeakMap();
  const trappedModals = new WeakSet();

  function finishBoot() {
    document.getElementById('arcade-boot')?.remove();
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
    window.location.href = '../../hub/index.html';
  }

  function isGuest() {
    return !ArcadeApi.getUser()?.account;
  }

  function rememberSignupChoice(value) {
    try { sessionStorage.setItem('arcade_signup_after_game', value); }
    catch { /* The game can still be replayed when storage is disabled. */ }
  }

  function showEndActions({ onRetry, onExit, retryLabel = '↻ RIPROVA' } = {}) {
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
