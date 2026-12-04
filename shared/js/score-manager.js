const ArcadeScoreManager = (() => {
  const GAME_KEYS = [
    'feedbackInvaders', 'feedbackInvadersEndless', 'cyberRun', 'pixelPunch', 'deadlineDrive'
  ];

  function toSafeInteger(value) {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  }

  function normalizeStats(value) {
    const stats = value && typeof value === 'object' ? value : {};
    const result = { gamesPlayed: toSafeInteger(stats.gamesPlayed) };
    for (const key of GAME_KEYS) result[key] = toSafeInteger(stats[key]);
    result.feedbackInvadersStoryCompleted = stats.feedbackInvadersStoryCompleted === true || result.feedbackInvadersEndless > 0;
    return result;
  }

  async function saveGameScore({ gameKey, score, countGame = true, storyCompleted = false }) {
    if (!GAME_KEYS.includes(gameKey)) throw new Error('Chiave gioco non valida');
    const user = await ArcadeApi.getSession();
    const payload = {
      gameKey,
      score: toSafeInteger(score),
      countGame,
      storyCompleted: gameKey === 'feedbackInvaders' && storyCompleted === true,
      eventId: crypto.randomUUID(),
      expectedUserId: user.id
    };

    let update;
    try {
      update = await ArcadeApi.request('score', payload);
    } catch (error) {
      if (error.status && error.status < 500) throw error;
      update = await ArcadeApi.request('score', payload);
    }
    const latest = ArcadeApi.getUser();
    if (update.user.id === latest?.id) {
      const stats = normalizeStats(update.user.stats);
      const previous = normalizeStats(latest.stats);
      for (const key of [...GAME_KEYS, 'gamesPlayed']) stats[key] = Math.max(stats[key], previous[key]);
      stats.feedbackInvadersStoryCompleted ||= previous.feedbackInvadersStoryCompleted;
      return ArcadeApi.setUser({ ...latest, stats });
    }
    return latest;
  }

  return { normalizeStats, saveGameScore };
})();

window.ArcadeScoreManager = ArcadeScoreManager;
