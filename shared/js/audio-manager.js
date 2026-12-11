const AudioManager = (function () {
  const appRoot = new URL('../../', document.currentScript.src);
  const bootCover = document.getElementById('arcade-boot-cover');
  // Durate campionate dagli MP3 originali, prima del padding AAC.
  const audioMap = {
    hub: { file: 'music_hub', duration: 173.962676 },
    'deadline-drive': { file: 'music_deadline_drive', duration: 118.944 },
    'file-bomber': { file: 'music_file_bomber', duration: 126.864 },
    'feedback-invaders': { file: 'music_invaders', duration: 115.416 },
    'pixel-punch': { file: 'music_punch', duration: 157.68 }
  };

  const VOLUMES = { bgm: 0.35, sfx: 0.85 };

  let audioCtx = null;
  let bgmGainNode = null;
  let sfxGainNode = null;
  let bgmSourceNode = null;
  let bgmBuffer = null;
  let bgmLoopEnd = 0;
  let bgmLoading = null;
  let isUnlocked = false;
  const sfxBuffers = {};

  function readMute(key) {
    try { return localStorage.getItem(key) === 'true'; }
    catch { return false; }
  }

  function saveMute(key, muted) {
    try { localStorage.setItem(key, muted); }
    catch { /* The preference still applies for the current page. */ }
  }

  let musicMuted = readMute('audio_music_muted');
  let sfxMuted = readMute('audio_sfx_muted');

  // Crea l'UNICO motore audio per tutto
  function getContext() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && !bgmGainNode) {
      bgmGainNode = audioCtx.createGain();
      bgmGainNode.gain.value = musicMuted ? 0 : VOLUMES.bgm;
      bgmGainNode.connect(audioCtx.destination);
    }
    if (audioCtx && !sfxGainNode) {
      sfxGainNode = audioCtx.createGain();
      sfxGainNode.gain.value = sfxMuted ? 0 : VOLUMES.sfx;
      sfxGainNode.connect(audioCtx.destination);
    }
    return audioCtx;
  }

  // SBLOCCO AGGRESSIVO (Forzatura Motore Audio iOS)
  async function forceUnlock() {
    const ctx = getContext();
    if (!ctx || ctx.state === 'closed') return;

    if (ctx.state !== 'running') {
      try { await ctx.resume(); } catch (e) {}
    }

    if (ctx.state === 'running') {
      if (!isUnlocked) {
        try {
          const buffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          source.start(0);
          isUnlocked = true;
        } catch (e) {}
      }

      // Se il file audio è già scaricato, fallo partire ORA
      if (bgmBuffer && !bgmSourceNode && !musicMuted) {
        playBGM();
      }
    }
  }

  const unlockEvents = ['touchend', 'pointerup', 'click', 'keydown'];
  unlockEvents.forEach(evt => {
    window.addEventListener(evt, () => {
      if (!isUnlocked || audioCtx?.state !== 'running') forceUnlock();
    }, { capture: true, passive: true });
  });

  async function decodeMusic(file) {
    const response = await fetch(new URL(`assets/audio/${file}`, appRoot));
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${file}`);
    const data = await response.arrayBuffer();
    return getContext()?.decodeAudioData(data);
  }

  async function loadBGM() {
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    const section = Object.keys(audioMap).find(key => pathParts.includes(key)) || 'hub';
    const { file, duration } = audioMap[section];

    try {
      const supportsAac = document.createElement('audio').canPlayType('audio/mp4; codecs="mp4a.40.2"');
      if (supportsAac) {
        bgmBuffer = await decodeMusic(`${file}.m4a`).catch(() => null);
        if (bgmBuffer) bgmLoopEnd = Math.min(duration, bgmBuffer.duration);
      }
      if (!bgmBuffer) bgmBuffer = await decodeMusic(`${file}.mp3`);

      // Tenta di avviare immediatamente non appena finisce il download
      if (bgmBuffer && (isUnlocked || audioCtx.state === 'running') && !musicMuted) {
        playBGM();
      }
    } catch (e) {
      console.warn("Errore caricamento BGM:", e);
    }
  }

  function prepareMusic() {
    if (musicMuted || bgmBuffer || bgmLoading) return;
    bgmLoading = loadBGM().finally(() => { bgmLoading = null; });
  }

  function playBGM() {
    const ctx = getContext();
    if (!ctx || !bgmBuffer || musicMuted) return;
    
    // Evita sovrapposizioni
    if (bgmSourceNode) return; 

    try {
      bgmSourceNode = ctx.createBufferSource();
      bgmSourceNode.buffer = bgmBuffer;
      bgmSourceNode.loop = true;
      bgmSourceNode.loopEnd = bgmLoopEnd;
      bgmSourceNode.connect(bgmGainNode);

      // FORZA il resume prima di fare start
      if (ctx.state === 'suspended') ctx.resume();
      bgmSourceNode.start(0);
    } catch (e) {
      bgmSourceNode = null;
    }
  }

  function stopBGM() {
    if (bgmSourceNode) {
      try {
        bgmSourceNode.stop();
        bgmSourceNode.disconnect();
      } catch (e) {}
      bgmSourceNode = null;
    }
  }

  async function playSFX(sfxFilePath) {
    if (sfxMuted) return;
    const ctx = getContext();
    if (!ctx) return;

    try {
      if (!sfxBuffers[sfxFilePath]) {
        const res = await fetch(sfxFilePath);
        const data = await res.arrayBuffer();
        sfxBuffers[sfxFilePath] = await ctx.decodeAudioData(data);
      }

      const sfxSource = ctx.createBufferSource();
      sfxSource.buffer = sfxBuffers[sfxFilePath];
      sfxSource.connect(sfxGainNode);

      if (ctx.state === 'suspended') ctx.resume();
      sfxSource.start(0);
    } catch (e) {}
  }

  window.addEventListener('DOMContentLoaded', () => {
    if (bootCover && !bootCover.complete) {
      // Give the game's first image the network connection before loading the soundtrack.
      bootCover.addEventListener('load', prepareMusic, { once: true });
      bootCover.addEventListener('error', prepareMusic, { once: true });
    } else prepareMusic();
  });

  const stopAll = () => {
    stopBGM();
    if (audioCtx && audioCtx.state !== 'closed') audioCtx.suspend().catch(() => {});
  };

  window.addEventListener('pagehide', stopAll);
  window.addEventListener('beforeunload', stopAll);
  
  // Riavvia automaticamente la musica se l'app viene messa in background e poi riaperta
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAll();
    } else if (audioCtx && isUnlocked) {
      void forceUnlock();
    }
  });

  return {
    getContext,
    forceUnlock,
    playSFX,
    getSfxDestination: () => { getContext(); return sfxGainNode; },
    toggleMusic: (force) => {
      musicMuted = force !== undefined ? force : !musicMuted;
      saveMute('audio_music_muted', musicMuted);
      if (bgmGainNode && audioCtx) {
        bgmGainNode.gain.setValueAtTime(musicMuted ? 0 : VOLUMES.bgm, audioCtx.currentTime);
      }
      if (!musicMuted && !bgmSourceNode) {
        if (bgmBuffer) playBGM();
        else prepareMusic();
      }
      if (musicMuted && bgmSourceNode) stopBGM();
      return musicMuted;
    },
    toggleSFX: (force) => {
      sfxMuted = force !== undefined ? force : !sfxMuted;
      saveMute('audio_sfx_muted', sfxMuted);
      if (sfxGainNode && audioCtx) {
        sfxGainNode.gain.setValueAtTime(sfxMuted ? 0 : VOLUMES.sfx, audioCtx.currentTime);
      }
      return sfxMuted;
    },
    isMusicMuted: () => musicMuted,
    isSFXMuted: () => sfxMuted
  };
})();

window.AudioManager = AudioManager;
