const ArcadeScoreManager = (() => {
  const GAME_KEYS = [
    'feedbackInvaders', 'feedbackInvadersEndless', 'cyberRun', 'pixelPunch', 'deadlineDrive'
  ];
  const CAMPAIGN_KEYS = GAME_KEYS.filter(key => key !== 'feedbackInvadersEndless');
  const pendingPrefix = 'arcade-pending-score:';
  const mergedPrefix = 'arcade-merged-guest:';
  const submissions = new Map();
  const mergedGuests = new Map();
  let playerId = ArcadeApi.getUser()?.id || null;
  let retryTimer;
  let statusTimer;
  let flushTask;
  let announcedPending = false;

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

  function pendingFor(userId) {
    const scores = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(pendingPrefix)) continue;
        const payload = JSON.parse(localStorage.getItem(key));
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

  function announcePending() {
    if (announcedPending) return;
    announcedPending = true;
    notify('Punteggio in attesa. Verrà inviato al ritorno della connessione.');
  }

  function scheduleRetry() {
    if (retryTimer || navigator.onLine === false) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void flushPendingScores();
    }, 15000);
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
    const task = ArcadeApi.request('score', request, { timeoutMs: 3000 })
      .then(update => {
        forgetScore(payload.eventId);
        return updateStats(update);
      })
      .catch(error => {
        if (error.status && error.status < 500 && ![401, 409, 429].includes(error.status)) {
          forgetScore(payload.eventId);
        }
        throw error;
      })
      .finally(() => submissions.delete(payload.eventId));
    submissions.set(payload.eventId, task);
    return task;
  }

  function retryable(error) {
    return !error.status || error.status >= 500 || [401, 409, 429].includes(error.status);
  }

  function flushPendingScores() {
    if (flushTask) return flushTask;
    const activeId = ArcadeApi.getUser()?.id;
    const scores = activeId ? pendingFor(activeId) : [];
    if (!scores.length) return Promise.resolve();
    if (navigator.onLine === false) {
      announcePending();
      return Promise.resolve();
    }
    flushTask = (async () => {
      for (const payload of scores) {
        if (ArcadeApi.getUser()?.id !== activeId) break;
        try {
          await submit(payload);
        } catch (error) {
          if (retryable(error)) {
            announcePending();
            scheduleRetry();
            return;
          }
          notify('Punteggio rifiutato dal server.');
        }
      }
      if (announcedPending && pendingFor(activeId).length === 0) {
        announcedPending = false;
        notify('Punteggio sincronizzato.');
      }
    })().finally(() => { flushTask = null; });
    return flushTask;
  }

  async function saveGameScore({ gameKey, score, countGame = true, storyCompleted = false, eventId = ArcadeApi.createEventId() }) {
    if (!GAME_KEYS.includes(gameKey)) throw new Error('Chiave gioco non valida');
    try {
      playerId ||= ArcadeApi.getUser()?.id || ArcadeApi.getLastKnownUserId();
      if (!playerId) playerId = (await ArcadeApi.getSession())?.id;
      if (!playerId) throw new Error('Sessione non disponibile.');
      const payload = {
        gameKey,
        score: toSafeInteger(score),
        countGame,
        storyCompleted: CAMPAIGN_KEYS.includes(gameKey) && storyCompleted === true,
        eventId,
        expectedUserId: ownerOf(playerId)
      };
      const stored = rememberScore(payload);
      if (navigator.onLine !== false && ArcadeApi.getUser()?.id === payload.expectedUserId) {
        try {
          return await submit(payload);
        } catch (error) {
          if (!stored || !retryable(error)) throw error;
        }
      } else if (!stored) {
        throw new Error('Salvataggio in attesa non disponibile.');
      }
      if (ArcadeApi.getUser() && ArcadeApi.getUser().id !== payload.expectedUserId) {
        notify('Punteggio in attesa. Accedi con il profilo usato per giocare.');
      } else {
        announcePending();
      }
      scheduleRetry();
      return { pending: true };
    } catch (error) {
      notify('Impossibile salvare il punteggio. Riprova.');
      throw error;
    }
  }

  window.addEventListener('arcade:sessionchange', ({ detail: { user } }) => {
    playerId ||= user?.id;
    void flushPendingScores();
  });
  window.addEventListener('arcade:guestmerged', ({ detail: { guestId, userId } }) => {
    mergedGuests.set(guestId, userId);
    try { localStorage.setItem(mergedPrefix + guestId, userId); }
    catch { /* An active page can still remember the merge in memory. */ }
  });
  window.addEventListener('online', () => {
    void ArcadeApi.getSession({ refresh: true }).then(flushPendingScores).catch(() => {});
  });

  return { normalizeStats, saveGameScore, flushPendingScores, hasPendingStoryCompletion, completedCampaigns };
})();

window.ArcadeScoreManager = ArcadeScoreManager;
