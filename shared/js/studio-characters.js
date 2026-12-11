const StudioCharacters = (() => {
  const frameSize = 409;
  const poseCount = 5;
  const feetY = 399;
  const neutralWalkHeight = 381;
  const pixelsPerCm = 160 / 165;
  const artRoot = new URL('../../assets/hub/characters/', document.currentScript.src);

  // Keep similar final poses apart, including the wrap from last to first.
  const roster = [
    ['Tommaso', 'tommi.png', 'Founder', 165, [219, 220.5, 220.5, 221, 221.5]],
    ['Giampaolo', 'giampa.png', 'Founder', 173, [218, 219, 219, 220, 220]],
    ['Paolo', 'bretto.png', 'Founder', 175, [220, 220, 220.5, 221, 221.5]],
    ['Davide', 'dave.png', 'Videomaker Senior', 185, [219.5, 220, 220, 221.5, 221.5]],
    ['Luca', 'rabe.png', 'Videomaker Senior', 185, [219, 220, 220, 221, 221]],
    ['Tobias', 'tobi.png', 'Editor Junior', 178, [219, 220.5, 220.5, 221.5, 221.5]],
    ['Laura', 'laura.png', 'Grafica Senior', 162, [218.5, 219.5, 219.5, 220.5, 220.5], 381, 1.15],
    ['Giulia', 'giulia.png', 'Editor Senior', 165, [218.5, 219.5, 223, 221.5, 221], 382],
    ['Guido', 'guido.png', 'Grafico Junior', 180, [219, 220, 220, 221, 221]],
    ['Cristina', 'tosatto.png', 'Producer Senior', 170, [219.5, 220.5, 221.5, 221.5, 221], 382],
    ['Iris', 'iris.png', 'Producer Junior', 158, [219.5, 220.5, 220.5, 221.5, 221.5]],
    ['Rachele', 'rache.png', 'Producer Senior', 164, [219, 220.5, 221, 221, 219.5]]
  ].map(([name, file, role, heightCm, poseCenters, neutralFrontHeight = 381, previewScale = 1]) =>
    ({ name, file, role, heightCm, poseCenters, neutralFrontHeight, previewScale }));

  const byFile = new Map(roster.map(character => [character.file, character]));
  const tallestCm = Math.max(...roster.map(character => character.heightCm));
  const pendingPreviews = new WeakMap();
  const assetUrl = (character, pose) => new URL(`${pose}/${character.file.replace(/\.png$/, '.webp')}`, artRoot).href;

  function previewStyle(character) {
    // Scale the neutral figure from head to shoes, including the frame's transparent padding.
    const frameHeight = 90 * character.heightCm / tallestCm * frameSize / character.neutralFrontHeight * character.previewScale;
    const frameBottom = 4 - frameHeight * (frameSize - feetY) / frameSize;
    return `--studio-frame-height: ${frameHeight}%; --studio-frame-width: ${frameHeight * 1.17}%; --studio-frame-bottom: ${frameBottom}%;`;
  }

  function renderPreview(image, character) {
    clearTimeout(pendingPreviews.get(image)?.timer);
    const request = { started: false };
    const frameBox = image.parentElement;
    const src = assetUrl(character, 'front');
    const lastPose = poseCount - 1;
    pendingPreviews.set(image, request);
    const isCurrent = () => image.isConnected && pendingPreviews.get(image) === request;

    function showPose(index) {
      if (!isCurrent() || !image.getClientRects().length) return;
      image.style.left = `${-100 * index}%`;
      // Move the entire crop so hands and accessories remain in their own frame.
      frameBox.style.setProperty('--studio-pose-center', `${-100 * character.poseCenters[index] / frameSize}%`);
      request.timer = setTimeout(() => showPose((index + 1) % poseCount), index === lastPose ? 1150 : 240);
    }

    function start() {
      if (!isCurrent() || request.started || image.currentSrc !== src || !image.naturalWidth) return;
      request.started = true;
      requestAnimationFrame(() => {
        if (!isCurrent()) return;
        image.classList.remove('pose-loading');
        showPose(0);
      });
    }

    image.classList.add('pose-loading');
    image.style.left = '';
    frameBox.style.cssText = previewStyle(character);
    image.alt = character.name;
    image.onload = start;
    image.onerror = () => {
      if (isCurrent()) image.classList.remove('pose-loading');
    };
    image.src = src;
    if (image.complete) start();
  }

  return {
    roster,
    frameSize,
    footOrigin: feetY / frameSize,
    get: file => byFile.get(file),
    assetUrl,
    walkScale: character => character.heightCm * pixelsPerCm / neutralWalkHeight,
    previewStyle,
    renderPreview
  };
})();
