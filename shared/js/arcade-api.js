const ArcadeApi = (() => {
  const endpoint = new URL('../../api/index.php', document.currentScript.src);
  let user = null;
  let sessionRequest = null;

  async function request(action, payload = {}, { signal } = {}) {
    const url = new URL(endpoint);
    url.searchParams.set('action', action);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, 8000);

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
        error.status = response.status;
        error.code = detail?.code || data?.code;
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  function setUser(nextUser) {
    user = nextUser;
    return user;
  }

  function getSession() {
    if (user) return Promise.resolve(user);
    sessionRequest ??= request('session')
      .then(result => user ?? setUser(result.user))
      .finally(() => { sessionRequest = null; });
    return sessionRequest;
  }

  return { request, getSession, getUser: () => user, setUser };
})();

window.ArcadeApi = ArcadeApi;
