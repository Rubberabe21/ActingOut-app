const ArcadeApi = (() => {
  const endpoint = new URL('../../api/index.php', document.currentScript.src);
  const identityKey = 'arcade-session-identity';
  const rememberedAccountKey = 'arcade-remembered-account';
  let user = null;
  let sessionRequest = null;
  let authRequest = null;
  let sessionVersion = 0;
  let refreshRequired = false;
  let rememberedRestoreAfter = 0;

  const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

  function retryAfterMilliseconds(response) {
    const value = response.headers.get('Retry-After');
    if (!value) return 0;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
  }

  function retryAfterCopy(milliseconds) {
    const seconds = Math.max(1, Math.ceil(milliseconds / 1000));
    if (seconds < 60) return `Riprova tra ${seconds} secondi.`;
    const minutes = Math.ceil(seconds / 60);
    return `Riprova tra circa ${minutes} ${minutes === 1 ? 'minuto' : 'minuti'}.`;
  }

  function request(action, payload = {}, options) {
    if (action !== 'login' && action !== 'register' && action !== 'logout') {
      return sendRequest(action, payload, options);
    }

    // Wait for a pending guest cookie before issuing an authenticated session cookie.
    const task = Promise.resolve(authRequest || sessionRequest).catch(() => {})
      .then(() => sendRequest(action, payload, options))
      .then(data => {
        announceGuestMerge(data);
        if (action === 'logout') forgetRememberedAccount();
        setUser(data.user);
        return data;
      })
      .finally(() => { if (authRequest === task) authRequest = null; });
    authRequest = task;
    return task;
  }

  function announceGuestMerge(data) {
    if (!data.mergedGuestId || !data.user) return;
    window.dispatchEvent(new CustomEvent('arcade:guestmerged', {
      detail: { guestId: data.mergedGuestId, userId: data.user.id }
    }));
  }

  async function sendRequest(action, payload = {}, options = {}) {
    const { signal } = options;
    const timeoutMs = options.timeoutMs ?? (action === 'login' || action === 'register' ? 15000 : 8000);
    const url = new URL(endpoint);
    url.searchParams.set('action', action);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
        cache: 'no-store'
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object') {
        const detail = data?.error;
        const message = (typeof detail === 'string' ? detail : detail?.message) || data?.message;
        const retryAfterMs = response.status === 429 ? retryAfterMilliseconds(response) : 0;
        let errorMessage = message || 'Arcade non disponibile. Riprova tra poco.';
        if (retryAfterMs) {
          errorMessage = errorMessage.replace(/\s*Riprova tra poco\.?$/i, '');
          errorMessage += ` ${retryAfterCopy(retryAfterMs)}`;
        }
        const error = new Error(errorMessage);
        if (!response.ok) error.status = response.status;
        error.code = detail?.code || data?.code;
        if (retryAfterMs) error.retryAfterMs = retryAfterMs;
        if (error.code === 'SESSION_REQUIRED' || error.code === 'IDENTITY_CHANGED') invalidateSession();
        throw error;
      }
      return data;
    } catch (error) {
      if (timedOut && error?.name === 'AbortError') {
        const timeoutError = new Error('Il server sta rispondendo lentamente. Riprova tra poco.');
        timeoutError.code = 'REQUEST_TIMEOUT';
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  async function requestSession() {
    try {
      return await sendRequest('session');
    } catch (error) {
      const retryable = error?.code === 'REQUEST_TIMEOUT' || !error?.status || error.status >= 500;
      if (!retryable || error?.name === 'AbortError') throw error;
      await wait(750 + Math.random() * 1500);
      return sendRequest('session');
    }
  }

  function getLastKnownUserId() {
    try { return JSON.parse(localStorage.getItem(identityKey))?.id || null; }
    catch { return null; }
  }

  function getRememberedAccount() {
    try {
      const stored = JSON.parse(localStorage.getItem(rememberedAccountKey));
      const email = typeof stored?.email === 'string' ? stored.email.trim().toLowerCase() : '';
      if (!email || email.length > 180) return null;
      return { id: typeof stored.id === 'string' ? stored.id : '', email };
    } catch { return null; }
  }

  function rememberAccount(nextUser) {
    if (!nextUser?.account || typeof nextUser.email !== 'string') return;
    const email = nextUser.email.trim().toLowerCase();
    if (!email) return;
    try {
      localStorage.setItem(rememberedAccountKey, JSON.stringify({ id: nextUser.id, email }));
    } catch { /* The server cookie remains the primary session credential. */ }
  }

  function forgetRememberedAccount() {
    rememberedRestoreAfter = 0;
    try { localStorage.removeItem(rememberedAccountKey); }
    catch { /* Nothing else is required for an explicit server logout. */ }
  }

  function rememberedLoginPayload(remembered) {
    const payload = { email: remembered.email };
    if (/^[0-9a-f]{32}$/i.test(remembered.id)) payload.rememberedUserId = remembered.id;
    return payload;
  }

  function handleRememberedRestoreError(error) {
    if (error?.code === 'INVALID_CREDENTIALS') {
      forgetRememberedAccount();
    } else {
      rememberedRestoreAfter = Date.now() + Math.max(error?.retryAfterMs || 0, 5000);
    }
  }

  async function restoreRememberedAccount(nextUser) {
    if (nextUser?.account || Date.now() < rememberedRestoreAfter) return nextUser;
    const remembered = getRememberedAccount();
    if (!remembered) return nextUser;

    try {
      const data = await sendRequest('login', rememberedLoginPayload(remembered), { timeoutMs: 15000 });
      rememberedRestoreAfter = 0;
      announceGuestMerge(data);
      return data.user?.account ? data.user : nextUser;
    } catch (error) {
      handleRememberedRestoreError(error);
      if (error?.code !== 'INVALID_CREDENTIALS') {
        console.warn('Ripristino automatico dell’account non riuscito:', error);
      }
      return nextUser;
    }
  }

  async function resumeRememberedAccount() {
    if (user?.account) return user;
    const remembered = getRememberedAccount();
    if (!remembered) return user;

    try {
      const data = await request('login', rememberedLoginPayload(remembered), { timeoutMs: 15000 });
      if (!data.user?.account) throw new Error('Accesso non disponibile. Riprova tra poco.');
      rememberedRestoreAfter = 0;
      return data.user;
    } catch (error) {
      handleRememberedRestoreError(error);
      throw error;
    }
  }

  function setUser(nextUser, { fromSession = false } = {}) {
    const previous = user;
    user = nextUser;
    const changed = previous?.id !== user?.id || previous?.account !== user?.account || previous?.character !== user?.character;
    if (!fromSession && changed) {
      sessionVersion++;
      refreshRequired = false;
    }
    try {
      if (user) localStorage.setItem(identityKey, JSON.stringify({ id: user.id, account: user.account }));
      else localStorage.removeItem(identityKey);
    } catch { /* Session cookies still work when local storage is unavailable. */ }
    rememberAccount(user);
    if (changed) {
      window.dispatchEvent(new CustomEvent('arcade:sessionchange', { detail: { user } }));
    } else if (previous?.stats !== user?.stats) {
      window.dispatchEvent(new Event('arcade:statschange'));
    }
    return user;
  }

  function mergeConcurrentStats(current, received) {
    const stats = { ...received };
    for (const [key, value] of Object.entries(current)) {
      if (Number.isSafeInteger(value)) {
        stats[key] = Number.isSafeInteger(stats[key]) ? Math.max(value, stats[key]) : value;
      }
    }
    stats.feedbackInvadersStoryCompleted = current.feedbackInvadersStoryCompleted === true ||
      received.feedbackInvadersStoryCompleted === true;
    const receivedCampaigns = Array.isArray(received.completedCampaigns) ? received.completedCampaigns : [];
    const currentCampaigns = Array.isArray(current.completedCampaigns) ? current.completedCampaigns : [];
    stats.completedCampaigns = [...new Set([...receivedCampaigns, ...currentCampaigns])];
    return stats;
  }

  function getSession({ refresh = false } = {}) {
    if (authRequest) return authRequest.then(() => user, () => getSession({ refresh }));
    if (user && !refresh && !refreshRequired) return Promise.resolve(user);
    if (!sessionRequest) {
      const version = sessionVersion;
      const statsAtStart = user?.stats;
      sessionRequest = requestSession()
        .then(async result => {
          if (version !== sessionVersion) return user;
          refreshRequired = false;
          let nextUser = await restoreRememberedAccount(result.user);
          if (version !== sessionVersion) return user;
          if (user?.id === nextUser?.id && user?.stats && user.stats !== statsAtStart && nextUser.stats) {
            nextUser = { ...nextUser, stats: mergeConcurrentStats(user.stats, nextUser.stats) };
          }
          return setUser(nextUser, { fromSession: true });
        })
        .finally(() => { sessionRequest = null; });
    }
    return sessionRequest;
  }

  function invalidateSession() {
    refreshRequired = true;
    queueMicrotask(() => getSession({ refresh: true }).catch(() => {}));
  }

  window.addEventListener('storage', event => {
    if (event.key === identityKey || event.key === rememberedAccountKey) invalidateSession();
  });

  function createEventId() {
    return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
  }

  return {
    request,
    getSession,
    getUser: () => user,
    setUser,
    getLastKnownUserId,
    getRememberedEmail: () => getRememberedAccount()?.email || '',
    resumeRememberedAccount,
    createEventId
  };
})();

window.ArcadeApi = ArcadeApi;
