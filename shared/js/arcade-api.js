const ArcadeApi = (() => {
  const endpoint = new URL('../../api/index.php', document.currentScript.src);
  const identityKey = 'arcade-session-identity';
  let user = null;
  let sessionRequest = null;
  let authRequest = null;
  let sessionVersion = 0;
  let refreshRequired = false;

  function request(action, payload = {}, options) {
    if (action !== 'login' && action !== 'register' && action !== 'logout') {
      return sendRequest(action, payload, options);
    }

    // Wait for a pending guest cookie before issuing an authenticated session cookie.
    const task = Promise.resolve(authRequest || sessionRequest).catch(() => {})
      .then(() => sendRequest(action, payload, options))
      .then(data => {
        if (data.mergedGuestId && data.user) {
          window.dispatchEvent(new CustomEvent('arcade:guestmerged', {
            detail: { guestId: data.mergedGuestId, userId: data.user.id }
          }));
        }
        setUser(data.user);
        return data;
      })
      .finally(() => { if (authRequest === task) authRequest = null; });
    authRequest = task;
    return task;
  }

  async function sendRequest(action, payload, { signal, timeoutMs = 8000 } = {}) {
    const url = new URL(endpoint);
    url.searchParams.set('action', action);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, timeoutMs);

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
        const error = new Error(message || 'Arcade non disponibile. Riprova tra poco.');
        if (!response.ok) error.status = response.status;
        error.code = detail?.code || data?.code;
        if (error.code === 'SESSION_REQUIRED' || error.code === 'IDENTITY_CHANGED') invalidateSession();
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  function getLastKnownUserId() {
    try { return JSON.parse(localStorage.getItem(identityKey))?.id || null; }
    catch { return null; }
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
      sessionRequest = request('session')
        .then(result => {
          if (version !== sessionVersion) return user;
          refreshRequired = false;
          let nextUser = result.user;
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
    if (event.key === identityKey) invalidateSession();
  });

  function createEventId() {
    return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
  }

  return { request, getSession, getUser: () => user, setUser, getLastKnownUserId, createEventId };
})();

window.ArcadeApi = ArcadeApi;
