const ArcadeScoreManager = (() => {
  const GAME_KEYS = [
    'feedbackInvaders', 'feedbackInvadersEndless', 'cyberRun', 'pixelPunch', 'deadlineDrive'
  ];
  const CAMPAIGN_KEYS = GAME_KEYS.filter(key => key !== 'feedbackInvadersEndless');
  const pendingPrefix = 'arcade-pending-score:';
  const mergedPrefix = 'arcade-merged-guest:';
  const eventIdPattern = /^[a-zA-Z0-9_-]{1,64}$/;
  const submissions = new Map();
  const mergedGuests = new Map();
  const damagedEntries = new Set();
  let retryTimer;
  let statusTimer;
  let flushTask;
  let flushRequested = false;
  let announcedPendingOwner;
  let retryAttempt = 0;

  function toSafeInteger(value) {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  }

  function normalizeStats(value) {
    const stats = value && typeof value === 'object' ? value : {};
    const result = { gamesPlayed: toSafeInteger(stats.gamesPlayed) };
    for (const key of GAME_KEYS) result[key] = toSafeInteger(stats[key]);
    const wins = new Set(Array.isArray(stats.completedCampaigns) ? stats.completedCampaigns : []);
    if (stats.feedbackInvadersStoryCompleted === true || result.feedbackInvadersEndless > 0) wins.add('feedbackInvaders');
    result.completedCampaigns = CAMPAIGN_KEYS.filter(key => wins.has(key));
    result.feedbackInvadersStoryCompleted = wins.has('feedbackInvaders');
    return result;
  }

  function notify(message) {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => notify(message), { once: true });
      return;
    }
    let status = document.getElementById('arcade-score-status');
    if (!status) {
      status = document.createElement('p');
      status.id = 'arcade-score-status';
      status.setAttribute('role', 'status');
      document.body.append(status);
    }
    status.textContent = message;
    status.hidden = false;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status.hidden = true; }, 6500);
  }

  function ownerOf(id) {
    if (mergedGuests.has(id)) return mergedGuests.get(id);
    try { return localStorage.getItem(mergedPrefix + id) || id; }
    catch { return id; }
  }

  function rememberScore(payload) {
    try {
      localStorage.setItem(pendingPrefix + payload.eventId, JSON.stringify(payload));
      return true;
    } catch { return false; }
  }

  function forgetScore(eventId) {
    try { localStorage.removeItem(pendingPrefix + eventId); }
    catch { /* The server deduplicates a later retry by event ID. */ }
  }

  function readPendingScore(key, stored) {
    try {
      const payload = JSON.parse(stored);
      if (typeof payload?.eventId === 'string' && eventIdPattern.test(payload.eventId) &&
          key === pendingPrefix + payload.eventId && typeof payload.expectedUserId === 'string' && payload.expectedUserId &&
          GAME_KEYS.includes(payload.gameKey) && Number.isSafeInteger(payload.score) && payload.score >= 0 &&
          typeof payload.countGame === 'boolean' && typeof payload.storyCompleted === 'boolean' &&
          (!payload.storyCompleted || CAMPAIGN_KEYS.includes(payload.gameKey))) return payload;
    } catch { /* Leave the original value available for diagnostics. */ }
    if (!damagedEntries.has(key)) {
      damagedEntries.add(key);
      console.warn('Voce non valida nella coda dei punteggi:', key);
    }
    return null;
  }

  function pendingFor(userId) {
    const scores = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(pendingPrefix)) continue;
        const stored = localStorage.getItem(key);
        if (stored === null) continue;
        const payload = readPendingScore(key, stored);
        if (payload && ownerOf(payload.expectedUserId) === userId) scores.push(payload);
      }
    } catch { /* Saving directly still works without browser storage. */ }
    return scores;
  }

  function hasPendingStoryCompletion(userId = ArcadeApi.getUser()?.id || ArcadeApi.getLastKnownUserId()) {
    return !!userId && pendingFor(userId).some(payload => payload.gameKey === 'feedbackInvaders' && payload.storyCompleted === true);
  }

  function completedCampaigns(user = ArcadeApi.getUser()) {
    if (!user?.id) return [];
    const wins = new Set(normalizeStats(user.stats).completedCampaigns);
    for (const payload of pendingFor(user.id)) {
      if (payload.storyCompleted === true) wins.add(payload.gameKey);
    }
    return CAMPAIGN_KEYS.filter(key => wins.has(key));
  }

  function announcePending(ownerId) {
    if (announcedPendingOwner && ownerOf(announcedPendingOwner) === ownerOf(ownerId)) return;
    announcedPendingOwner = ownerId;
    const activeId = ArcadeApi.getUser()?.id;
    notify(activeId && activeId !== ownerOf(ownerId)
      ? 'Punteggio in attesa. Accedi con il profilo usato per giocare.'
      : 'Punteggio in attesa. Verrà inviato al ritorno della connessione.');
  }

  function scheduleRetry(error) {
    if (retryTimer || navigator.onLine === false) return;
    const exponentialDelay = Math.min(120000, 5000 * (2 ** Math.min(retryAttempt, 5)));
    const serverDelay = Number.isFinite(error?.retryAfterMs) ? Math.min(error.retryAfterMs, 600000) : 0;
    const baseDelay = Math.max(exponentialDelay, serverDelay);
    const jitter = Math.floor(Math.random() * Math.min(5000, Math.max(1000, baseDelay)));
    retryAttempt++;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void flushPendingScores();
    }, baseDelay + jitter);
  }

  function updateStats(update) {
    const latest = ArcadeApi.getUser();
    if (update.user.id !== latest?.id) return latest;
    const stats = normalizeStats(update.user.stats);
    const previous = normalizeStats(latest.stats);
    for (const key of [...GAME_KEYS, 'gamesPlayed']) stats[key] = Math.max(stats[key], previous[key]);
    stats.feedbackInvadersStoryCompleted ||= previous.feedbackInvadersStoryCompleted;
    stats.completedCampaigns = CAMPAIGN_KEYS.filter(key => stats.completedCampaigns.includes(key) || previous.completedCampaigns.includes(key));
    return ArcadeApi.setUser({ ...latest, stats });
  }

  function submit(payload) {
    if (submissions.has(payload.eventId)) return submissions.get(payload.eventId);
    const request = { ...payload, expectedUserId: ownerOf(payload.expectedUserId) };
    const task = ArcadeApi.request('score', request, { timeoutMs: 8000 })
      .then(update => {
        const stats = update?.user?.stats;
        if (update?.acceptedEventId !== request.eventId || update?.user?.id !== request.expectedUserId ||
            ![...GAME_KEYS, 'gamesPlayed'].every(key => Number.isSafeInteger(stats?.[key]) && stats[key] >= 0) ||
            typeof stats.feedbackInvadersStoryCompleted !== 'boolean' || !Array.isArray(stats.completedCampaigns)) {
          throw new Error('Conferma del punteggio non valida.');
        }
        const user = updateStats(update);
        forgetScore(payload.eventId);
        return user;
      })
      .finally(() => submissions.delete(payload.eventId));
    submissions.set(payload.eventId, task);
    return task;
  }

  function retryable(error) {
    return !error.status || error.status >= 500 || [401, 409, 429].includes(error.status);
  }

  async function flushActiveScores() {
    const activeId = ArcadeApi.getUser()?.id;
    const scores = activeId ? pendingFor(activeId) : [];
    if (!scores.length) {
      retryAttempt = 0;
      return;
    }
    if (navigator.onLine === false) {
      announcePending(activeId);
      return;
    }
    for (const payload of scores) {
      if (ArcadeApi.getUser()?.id !== activeId) break;
      try {
        await submit(payload);
      } catch (error) {
        if (retryable(error)) {
          announcePending(activeId);
          scheduleRetry(error);
          return;
        }
        notify('Punteggio rifiutato dal server.');
      }
    }
    if (announcedPendingOwner && ownerOf(announcedPendingOwner) === activeId &&
        ArcadeApi.getUser()?.id === activeId && pendingFor(activeId).length === 0) {
      announcedPendingOwner = null;
      notify('Punteggio sincronizzato.');
    }
    if (ArcadeApi.getUser()?.id === activeId && pendingFor(activeId).length === 0) retryAttempt = 0;
  }

  function flushPendingScores() {
    flushRequested = true;
    if (flushTask) return flushTask;
    flushTask = Promise.resolve().then(async () => {
      do {
        flushRequested = false;
        await flushActiveScores();
      } while (flushRequested);
    }).finally(() => {
      flushTask = null;
      if (flushRequested) return flushPendingScores();
    });
    return flushTask;
  }

  function createScoreRun(ownerId = ArcadeApi.getUser()?.id || ArcadeApi.getLastKnownUserId()) {
    const owner = ownerId || ArcadeApi.getSession().then(user => user?.id, () => null);
    return { owner, eventId: ArcadeApi.createEventId() };
  }

  async function saveGameScore({ gameKey, score, countGame = true, storyCompleted = false, run = createScoreRun(), eventId = run.eventId }) {
    if (!GAME_KEYS.includes(gameKey)) throw new Error('Chiave gioco non valida');
    if (typeof eventId !== 'string' || !eventIdPattern.test(eventId)) throw new Error('Identificatore del punteggio non valido.');
    try {
      let retryError;
      const ownerId = await run.owner;
      if (!ownerId) throw new Error('Sessione non disponibile.');
      const payload = {
        gameKey,
        score: toSafeInteger(score),
        countGame,
        storyCompleted: CAMPAIGN_KEYS.includes(gameKey) && storyCompleted === true,
        eventId,
        expectedUserId: ownerId
      };
      const stored = rememberScore(payload);
      if (navigator.onLine !== false && ArcadeApi.getUser()?.id === ownerOf(ownerId)) {
        try {
          return await submit(payload);
        } catch (error) {
          if (!stored || !retryable(error)) throw error;
          retryError = error;
        }
      } else if (!stored) {
        throw new Error('Salvataggio in attesa non disponibile.');
      }
      announcePending(ownerId);
      scheduleRetry(retryError);
      return { pending: true };
    } catch (error) {
      notify('Impossibile salvare il punteggio. Riprova.');
      throw error;
    }
  }

  window.addEventListener('arcade:sessionchange', () => {
    void flushPendingScores();
  });
  window.addEventListener('arcade:guestmerged', ({ detail: { guestId, userId } }) => {
    mergedGuests.set(guestId, userId);
    try { localStorage.setItem(mergedPrefix + guestId, userId); }
    catch { /* An active page can still remember the merge in memory. */ }
    void flushPendingScores();
  });
  window.addEventListener('online', () => {
    void ArcadeApi.getSession({ refresh: true }).then(flushPendingScores).catch(() => {});
  });

  return { normalizeStats, createScoreRun, saveGameScore, flushPendingScores, hasPendingStoryCompletion, completedCampaigns };
})();

window.ArcadeScoreManager = ArcadeScoreManager;
