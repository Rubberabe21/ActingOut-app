(() => {
  'use strict';

  const categories = [
    { key: 'head', label: 'Viso', palette: 'skin', colorLabel: 'Carnagione' },
    { key: 'hair', label: 'Capelli', palette: 'hairColor', colorLabel: 'Colore capelli' },
    { key: 'build', label: 'Corpo' },
    { key: 'body', label: 'Abito', palette: 'cloth', colorLabel: 'Colore abito' }
  ];
  let activeEditor;

  function open({ appearance, onSave }) {
    if (activeEditor) return activeEditor;
    const art = window.StudioAvatarArt;
    const draft = art.normalize(appearance);
    const opener = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'flow-overlay avatar-workshop-dialog';
    dialog.setAttribute('aria-labelledby', 'aw-title');
    dialog.innerHTML = `
      <section class="aw-card">
        <header class="aw-header">
          <h2 id="aw-title">Il tuo personaggio</h2>
          <button type="button" class="aw-close" aria-label="Annulla e chiudi">×</button>
        </header>
        <div class="aw-stage">
          <canvas role="img"></canvas>
          <button type="button" class="aw-motion" aria-pressed="false">Prova il passo</button>
        </div>
        <div class="aw-controls">
          <div class="aw-tabs" role="tablist" aria-label="Parte del personaggio"></div>
          <div role="tabpanel" class="aw-panel" id="aw-panel">
            <div class="aw-stepper">
              <button type="button" class="aw-prev"><span aria-hidden="true">‹</span></button>
              <div class="aw-choice">
                <select class="aw-part-name"></select>
                <span class="aw-count" aria-live="polite" aria-atomic="true"><span class="aw-sr-name"></span><span class="aw-index"></span></span>
              </div>
              <button type="button" class="aw-next"><span aria-hidden="true">›</span></button>
            </div>
            <fieldset class="aw-palette"><legend></legend><div class="aw-swatches"></div></fieldset>
          </div>
        </div>
        <div class="aw-footer">
          <p class="aw-error" role="status"></p>
          <button type="button" class="aw-save">Usa nello Studio</button>
        </div>
      </section>`;
    const get = selector => dialog.querySelector(selector);
    const canvas = get('canvas');
    const preview = canvas.getContext('2d');
    const motion = get('.aw-motion');
    const save = get('.aw-save');
    const error = get('.aw-error');
    let category = categories[0];
    let walkTimer = null;
    let walkSheet = null;
    let renderedAppearance;
    let frame = 0;
    let saving = false;
    let resolveEditor;
    const result = new Promise(resolve => { resolveEditor = resolve; });
    activeEditor = result;

    function showFrame() {
      if (!walkSheet) walkSheet = art.createSheet(draft);
      const { width, height } = art;
      preview.clearRect(0, 0, width, height);
      preview.drawImage(walkSheet, frame * width, 0, width, height, 0, 0, width, height);
    }

    function draw() {
      const appearanceKey = art.encode(draft);
      if (appearanceKey === renderedAppearance) return;
      renderedAppearance = appearanceKey;
      walkSheet = null;
      if (walkTimer === null) art.drawFrame(canvas, draft, 0);
      else showFrame();
      const description = categories.map(({ key, label, palette }) => {
        const color = palette ? ', ' + art.palettes[palette][draft[palette]].name : '';
        return label + ', ' + art.parts[key][draft[key]] + color;
      });
      canvas.setAttribute('aria-label', 'Anteprima. ' + description.join('. '));
    }

    function stopWalking() {
      clearInterval(walkTimer);
      walkTimer = null;
      frame = 0;
      motion.setAttribute('aria-pressed', 'false');
    }

    motion.onclick = () => {
      if (walkTimer !== null) {
        stopWalking();
        showFrame();
        return;
      }
      motion.setAttribute('aria-pressed', 'true');
      frame = 1;
      showFrame();
      walkTimer = setInterval(() => {
        frame = frame % 4 + 1;
        showFrame();
      }, 155);
    };

    function updateChoice() {
      const { key, palette, colorLabel } = category;
      const choices = art.parts[key];
      get('.aw-part-name').selectedIndex = draft[key];
      get('.aw-sr-name').textContent = choices[draft[key]] + ', ';
      get('.aw-index').textContent = (draft[key] + 1) + ' / ' + choices.length;
      if (palette) get('legend').textContent = colorLabel + ' · ' + art.palettes[palette][draft[palette]].name;
      draw();
    }

    function showCategory(next) {
      category = next;
      const { key, label, palette, colorLabel } = category;
      for (const button of get('.aw-tabs').children) {
        const selected = button.id === 'aw-tab-' + key;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      get('.aw-panel').setAttribute('aria-labelledby', 'aw-tab-' + key);
      get('.aw-prev').setAttribute('aria-label', label + ', variante precedente');
      get('.aw-next').setAttribute('aria-label', label + ', variante successiva');
      const select = get('.aw-part-name');
      select.setAttribute('aria-label', 'Scegli una variante. ' + label);
      select.replaceChildren(...art.parts[key].map((name, index) => new Option(name, String(index))));
      get('.aw-palette').hidden = !palette;
      const swatches = (art.palettes[palette] || []).map(({ name, color }, index) => {
        const swatch = document.createElement('label');
        swatch.className = 'aw-swatch';
        swatch.style.setProperty('--swatch', color);
        swatch.title = name;
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'aw-' + palette;
        input.setAttribute('aria-label', colorLabel + ', ' + name);
        input.checked = draft[palette] === index;
        input.onchange = () => {
          draft[palette] = index;
          updateChoice();
        };
        swatch.append(input, document.createElement('span'));
        return swatch;
      });
      get('.aw-swatches').replaceChildren(...swatches);
      updateChoice();
    }

    categories.forEach((item, index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.id = 'aw-tab-' + item.key;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'aw-panel');
      tab.textContent = item.label;
      tab.onclick = () => showCategory(item);
      tab.onkeydown = event => {
        const positions = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: categories.length - 1 };
        if (!Object.hasOwn(positions, event.key)) return;
        event.preventDefault();
        const next = categories[(positions[event.key] + categories.length) % categories.length];
        showCategory(next);
        get('#aw-tab-' + next.key).focus();
      };
      get('.aw-tabs').append(tab);
    });

    function step(direction) {
      const key = category.key;
      const count = art.parts[key].length;
      draft[key] = (draft[key] + count + direction) % count;
      updateChoice();
    }
    get('.aw-prev').onclick = () => step(-1);
    get('.aw-next').onclick = () => step(1);
    get('.aw-part-name').onchange = event => {
      draft[category.key] = event.currentTarget.selectedIndex;
      updateChoice();
    };

    function finish(saved) {
      stopWalking();
      if (dialog.open) dialog.close();
      dialog.remove();
      activeEditor = null;
      if (opener?.isConnected && !opener.closest('[hidden], [inert]')) opener.focus({ preventScroll: true });
      resolveEditor(saved);
    }
    get('.aw-close').onclick = () => finish(false);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!saving) finish(false);
    });
    for (const type of ['keydown', 'keyup']) {
      dialog.addEventListener(type, event => event.stopPropagation());
    }

    save.onclick = async () => {
      if (saving) return;
      saving = true;
      error.textContent = '';
      save.textContent = 'Salvataggio…';
      const controls = dialog.querySelectorAll('button, input, select');
      controls.forEach(control => { control.disabled = true; });
      try {
        await onSave({ ...draft });
        finish(true);
      } catch (reason) {
        const connectionFailed = reason instanceof TypeError || reason?.name === 'AbortError' || reason?.name === 'TimeoutError';
        error.textContent = connectionFailed
          ? 'Connessione assente o instabile. Riprova per salvare il personaggio.'
          : reason?.message || 'Salvataggio non riuscito. Riprova.';
        controls.forEach(control => { control.disabled = false; });
        save.textContent = 'Usa nello Studio';
        save.focus();
      } finally {
        saving = false;
      }
    };
    showCategory(category);
    document.body.append(dialog);
    dialog.showModal();
    get('[aria-selected="true"]').focus({ preventScroll: true });
    return result;
  }

  window.StudioAvatarEditor = Object.freeze({ open });
})();
