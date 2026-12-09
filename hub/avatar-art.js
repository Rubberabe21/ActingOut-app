/* Pixel artwork on a shared grid. Each outfit, face and haircut fits the same five poses. */
(() => {
  'use strict';

  const width = 64;
  const height = 104;
  const ink = '#29242a';
  const parts = {
    hair: ['Ciuffo', 'Caschetto', 'Sfumatura', 'Ricci tondi', 'Onde lunghe', 'Coda alta', 'Rasati', 'Pixie', 'Chignon', 'Treccia', 'Riga di lato', 'Due codini', 'Cresta', 'Locs', 'Shag', 'Calvo'],
    head: ['Ovale', 'Tondo', 'Squadrato', 'A cuore', 'Allungato', 'Lentiggini', 'Zigomi alti', 'Mascella forte', 'Mento corto', 'Viso a diamante', 'Naso aquilino', 'Guance piene', 'Viso maturo', 'Sopracciglia folte', 'Fossetta', 'Labbra piene'],
    body: ['T-shirt', 'Felpa con cappuccio', 'Giubbotto college', 'Salopette', 'Camicia aperta', 'Dolcevita', 'Giacca di jeans', 'Vestito a pieghe', 'Polo', 'Chiodo', 'Maglia a righe', 'Bomber', 'Blazer', 'Crop top', 'Gilet utility', 'Cardigan'],
    build: ['Media', 'Minuta', 'Slanciata', 'Compatta', 'Spalle ampie', 'Fianchi ampi', 'Esile', 'Robusta', 'Atletica', 'Longilinea', 'Gambe lunghe', 'Busto lungo', 'Morbida', 'Bassa e atletica', 'Spalle strette', 'Massiccia']
  };
  function colors(entries) {
    return entries.map(([name, color]) => ({ name, color }));
  }
  const palettes = {
    skin: colors([['Porcellana', '#f4cbb2'], ['Pesca', '#eab592'], ['Miele', '#d99c70'], ['Oliva', '#c39871'], ['Caramello', '#b57a53'], ['Rame', '#a06549'], ['Mogano', '#80523e'], ['Ebano', '#65443a']]),
    hairColor: colors([['Castano', '#704431'], ['Espresso', '#372a2d'], ['Nocciola', '#996544'], ['Rame', '#b75e39'], ['Biondo', '#dba752'], ['Platino', '#e0cfac'], ['Argento', '#92959a'], ['Petrolio', '#366d6c'], ['Prugna', '#825273'], ['Corallo', '#d87770']]),
    cloth: colors([['Petrolio', '#357b78'], ['Corallo', '#ce6463'], ['Senape', '#ce984b'], ['Denim', '#527b9e'], ['Indaco', '#5a5894'], ['Panna', '#d7c9ad'], ['Mattone', '#a95144'], ['Salvia', '#82a789'], ['Lampone', '#af547a'], ['Grafite', '#525663']])
  };
  const fields = ['hair', 'head', 'body', 'skin', 'hairColor', 'cloth', 'build'];
  const defaults = [0, 0, 0, 2, 0, 0, 0];
  function normalize(value) {
    return Object.fromEntries(fields.map((key, index) => {
      const n = value?.[key];
      const options = parts[key] || palettes[key];
      return [key, Number.isInteger(n) && n >= 0 && n < options.length ? n : defaults[index]];
    }));
  }
  function encode(value) {
    const config = normalize(value);
    return 'v1-' + fields.map(key => config[key].toString(16)).join('');
  }
  function decode(token) {
    if (typeof token !== 'string' || token.length !== 10 || !/^v1-[0-9a-f]{3}[0-7][0-9]{2}[0-9a-f]$/.test(token)) return null;
    return Object.fromEntries(fields.map((key, index) => [key, parseInt(token[index + 3], 16)]));
  }

  function mix(a, b, weight) {
    const channels = [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - weight) + parseInt(b.slice(i, i + 2), 16) * weight));
    return `rgb(${channels.join(',')})`;
  }
  function ramp(base, dark = '#30252c', light = '#ffdfb6') {
    return { deep: mix(base, dark, .68), shade: mix(base, dark, .40), base, mid: mix(base, light, .18), light: mix(base, light, .40) };
  }
  const denims = ['#53677a', '#536d82', '#414856', '#4b596a', '#665653', '#504a52', '#67564c', '#68596e', '#997f68', '#424457', '#4c596b', '#4b5862', '#56505c', '#527897', '#675e4e', '#526075'];
  const shoes = ['#6c554d', '#93765d', '#c4b8aa', '#88634d', '#4a4347', '#55434a', '#835e4a', '#6b4c52', '#b9aa94', '#4e4143', '#a89c95', '#bbb0a5', '#624d48', '#baa794', '#80654f', '#7a6457'];
  const denimLights = '#d1d6d3';

  // Integer scanlines keep a crisp one-pixel outline even on browsers that antialias canvas paths.
  const paths = new Map();
  function points(path) {
    if (typeof path !== 'string') return path;
    if (!paths.has(path)) paths.set(path, path.split(' ').map(pair => pair.split(',').map(Number)));
    return paths.get(path);
  }
  function brush(ctx) {
    function pixel(color, x, y, w = 1, h = 1) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    function line(color, input) {
      const p = points(input);
      ctx.fillStyle = color;
      for (let i = 1; i < p.length; i++) {
        let [x, y] = p[i - 1];
        const [endX, endY] = p[i];
        const dx = Math.abs(endX - x), sx = x < endX ? 1 : -1;
        const dy = -Math.abs(endY - y), sy = y < endY ? 1 : -1;
        let error = dx + dy;
        for (;;) {
          ctx.fillRect(x, y, 1, 1);
          if (x === endX && y === endY) break;
          const e = error * 2;
          if (e >= dy) { error += dy; x += sx; }
          if (e <= dx) { error += dx; y += sy; }
        }
      }
    }
    function fill(color, input) {
      const p = points(input);
      const ys = p.map(([, y]) => y);
      ctx.fillStyle = color;
      for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
        const scan = y + .5;
        const xs = [];
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const [a, b] = p[i], [c, d] = p[j];
          if ((b <= scan && d > scan) || (d <= scan && b > scan)) xs.push(a + (scan - b) * (c - a) / (d - b));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) ctx.fillRect(Math.ceil(xs[i] - .5), y, Math.ceil(xs[i + 1] - .5) - Math.ceil(xs[i] - .5), 1);
      }
    }
    function shape(color, input, edge = ink) {
      const p = points(input);
      fill(color, p);
      line(edge, [...p, p[0]]);
    }
    return { pixel, line, fill, shape };
  }

  // Each pair gives knee and ankle offsets, then foot lift. The planted foot stays on the floor.
  const poses = [
    { far: [0, 2, 0], near: [-1, -2, 0], arms: [0, 0], bob: 0 },
    { far: [3, 9, 0], near: [-4, -9, 1], arms: [-5, 6], bob: 0 },
    { far: [0, 2, 0], near: [2, -4, 5], arms: [-1, 2], bob: -1 },
    { far: [-4, -9, 1], near: [3, 8, 0], arms: [5, -6], bob: 0 },
    { far: [2, -4, 5], near: [0, 2, 0], arms: [1, -2], bob: -1 }
  ];
  function drawLeg(b, cfg, skin, near, stride, bob) {
    const [knee, heel, lift] = stride;
    const skirt = cfg.body === 7;
    const wide = [3, 5, 13].includes(cfg.body) ? 1 : 0;
    const x = near ? 27 : 36;
    const k = x + knee, f = x + heel, y = 93 - lift;
    const leg = skirt ? skin : ramp(denims[cfg.body], '#242536', denimLights);
    b.shape(near ? leg.base : leg.shade, [[x-4,58+bob],[x+5,58+bob],[x+5,66+bob],[k+3,77],[f+3+wide,y],[f-3-wide,y],[k-3-wide,78],[x-4,68+bob]]);
    b.fill(near ? leg.shade : leg.deep, [[x-4,65+bob],[x-1,67],[k-1,78],[f-1,y],[f-3-wide,y],[k-3-wide,78]]);
    if (!skirt) {
      b.line(near ? leg.mid : leg.base, [[x+3,67+bob],[k+2,74],[k+1,77]]);
      b.line(leg.shade, [[k-1,77],[k+2,78]]);
      b.line(leg.light, [[f-2-wide,y-2],[f+2+wide,y-2]]);
    }
    const shoe = ramp(shoes[cfg.body]);
    b.shape(near ? shoe.base : shoe.shade, [[f-3,y],[f+2,y],[f+4,y+2],[f+7,y+3],[f+8,y+5],[f+6,y+6],[f-3,y+6],[f-4,y+4]]);
    b.line(near ? shoe.light : shoe.mid, [[f+1,y+1],[f+4,y+3],[f+6,y+3]]);
    b.line(cfg.body === 9 || skirt ? shoe.deep : '#a9a09a', [[f-3,y+5],[f+6,y+5]]);
  }
  function drawArm(b, cfg, skin, cloth, far, swing) {
    const x = far ? 39 : 22;
    const y = far ? 37 : 37;
    const e = x + Math.round(swing / 3) + (far ? 1 : -2), h = x + swing + (far ? 2 : -1);
    const sleeve = [0,3,7,8,13,14].includes(cfg.body) ? 8 : 19;
    const light = far ? skin.shade : skin.base;
    // Hands overlap the cuff and bend inward by one pixel at the thumb.
    b.shape(light, [[x-2,y+2],[x+2,y+1],[e+2,y+12],[h+2,y+21],[h+3,y+23],[h+3,y+26],[h+2,y+27],[h+1,y+26],[h,y+28],[h-2,y+27],[h-3,y+24],[h-2,y+21],[e-2,y+13]]);
    b.line(far ? skin.deep : skin.shade, [[e-2,y+13],[h-2,y+21],[h-2,y+25]]);
    b.line(skin.light, [[h+1,y+21],[h+2,y+22]]);
    const end = sleeve > 8 ? h : e;
    const cuff = cfg.body === 3 || cfg.body === 14 ? ramp('#c9b8a0') : cloth;
    b.shape(far ? cuff.shade : cuff.base, [[x-2,y-2],[x+2,y-1],[x+3,y+3],[end+2,y+sleeve],[end-2,y+sleeve+1],[end-3,y+sleeve-1],[x-3,y+3]]);
    b.line(cuff.mid, [[x-2,y],[x-2,y+3],[end-2,y+sleeve-3]]);
    b.line(cuff.shade, [[end-2,y+sleeve-1],[end+1,y+sleeve-1]]);
    if (cfg.body === 2 || cfg.body === 10) b.line('#d9cdb7', [[end-2,y+sleeve-3],[end+1,y+sleeve-3]]);
  }

  // Outfit details follow the three-quarter turn. Seams, closures, collars and hems have separate silhouettes.
  function drawTorso(b, cfg, c, skin) {
    const id = cfg.body;
    const widthOffset = [1,2,9,11,14].includes(id) ? 1 : [5,7,13].includes(id) ? -1 : 0;
    const hem = id === 13 ? 55 : id === 12 || id === 15 ? 65 : 62;
    const left = 23 - widthOffset, right = 40 + widthOffset;
    const jacket = [2,4,6,9,12,14,15].includes(id);
    b.shape(c.base, [[29,33],[36,33],[37,35],[right,36],[right+1,40],[right,46],[right-1,52],[right,hem],[left,hem],[left+1,52],[left-1,41],[left,37],[27,35]]);
    b.fill(c.shade, [[left,39],[left+3,38],[left+4,45],[left+3,52],[left+4,hem-1],[left+1,hem-1],[left+2,52]]);
    b.line(c.mid, [[36,36],[right-1,38],[right,41]]);
    b.line(c.shade, [[27,50],[28,52],[30,53]]);
    if (jacket) {
      const shirt = id === 9 ? '#b5ada4' : id === 4 ? '#dfd4b8' : '#e1d8c6';
      b.fill(shirt, '29,35 35,35 37,38 34,47 33,60 29,60 30,47');
      b.line(c.deep, '29,36 31,44 29,60');
      b.line(c.shade, '36,37 34,45 34,59');
    }
    const button = (x,y) => b.pixel('#d0c3a9', x, y);
    switch (id) {
      case 0: // Ribbed T-shirt and small screen-printed chest motif.
        b.line(c.deep,'28,35 30,38 33,39 36,37');
        b.line(c.mid,'27,58 31,59 37,58');
        b.line('#edcaa4','35,44 37,44 36,46 35,46'); break;
      case 1:
        b.shape(c.shade,'24,36 26,33 30,32 36,33 38,36 35,39 31,40 28,37');
        b.line(c.light,'26,35 28,34 30,34'); b.line('#e2d4b6','31,39 31,44'); b.line('#e2d4b6','35,39 35,43');
        b.line(c.deep,'27,55 29,52 35,52 38,55'); b.line(c.shade,'27,57 36,57'); b.line(c.deep,'24,60 39,60'); break;
      case 2:
        b.fill(c.base,'29,39 32,40 34,39 34,60 29,60'); b.line(c.deep,'33,39 33,60');
        b.line('#d8c4a4','28,35 31,38 34,38 36,35'); b.line('#e2d2b5','24,60 39,60');
        b.line('#e8d5a5','36,42 36,46 38,46'); [42,47,52,57].forEach(y=>button(33,y)); break;
      case 3: {
        const bib = c;
        b.fill('#cbbc9e','24,37 29,35 36,35 39,38 39,47 25,47');
        b.fill(bib.base,'26,37 28,36 30,44 35,44 36,36 38,37 37,46 39,54 39,62 24,62 26,52 27,45');
        b.line(bib.light,'27,38 29,45 35,45 37,38'); b.line(bib.shade,'29,48 35,48 35,51 32,53 29,51 29,48'); button(29,45); button(35,45); break;
      }
      case 4:
        b.fill(c.deep,'25,41 28,40 28,58 25,60');
        [42,47,52,57].forEach(y=>{b.line(c.mid,[[24,y],[29,y]]); b.line(c.deep,[[35,y],[39,y]]);});
        b.line(c.light,'36,37 35,40 36,42'); break;
      case 5:
        b.shape(c.shade,'28,33 35,32 36,35 35,37 29,37 28,36');
        [27,30,33,36].forEach(x=>b.line(c.mid,[[x,43],[x,58]])); b.line(c.shade,'25,60 38,60'); break;
      case 6:
        b.line(c.light,'26,37 29,35 31,41 28,40'); b.line(c.light,'36,35 38,37 35,41 34,40');
        b.line(c.light,'25,44 29,44 28,46 26,46'); b.line(c.light,'36,45 39,44'); b.line(c.shade,'26,49 26,58');
        [45,50,55,60].forEach(y=>button(34,y)); break;
      case 7:
        b.line(c.light,'28,35 30,39 32,40 36,36'); b.shape(c.base,'26,53 38,53 42,64 45,76 40,78 36,77 32,79 29,78 24,79 19,77 22,65');
        b.fill(c.shade,'26,56 29,55 27,68 24,77 21,76'); b.line(c.shade,'33,57 32,66 31,76'); b.line(c.mid,'36,59 37,69 39,75'); b.line('#dfc29b','26,54 37,54'); break;
      case 8:
        b.fill('#dac7a6','28,34 31,36 33,36 36,34 37,36 34,40 32,38 30,40'); b.line(c.deep,'33,38 33,43'); button(33,41); b.line(c.light,'35,45 38,45'); break;
      case 9:
        b.shape(c.shade,'26,36 29,34 32,40 31,45 26,40 29,39'); b.shape(c.mid,'37,35 39,38 35,40 37,41 31,48 32,42');
        b.line('#c4bcb0','31,47 28,60'); b.line('#baad9e','35,48 38,46'); b.line(c.deep,'24,60 39,60'); button(35,60); break;
      case 10:
        [40,45,50,55,60].forEach(y=>{b.fill('#e2ceb1',[[25,y],[39,y],[39,y+2],[25,y+2]]);}); b.line(c.deep,'29,35 31,37 34,37 36,35'); break;
      case 11:
        b.line(c.deep,'28,35 30,37 33,38 36,35'); b.line('#c5bda9','33,38 33,59'); b.pixel('#eadbc5',34,42,1,2);
        b.line(c.deep,'25,55 28,51'); b.line(c.deep,'36,52 39,54'); b.fill(c.shade,'23,59 40,59 40,62 23,62'); break;
      case 12:
        b.shape(c.mid,'27,35 29,35 31,39 32,47 27,40 29,39'); b.shape(c.shade,'36,35 38,37 35,41 36,42 31,48 34,40');
        b.line(c.deep,'32,48 31,57 28,64'); b.line(c.light,'35,46 39,45'); b.line(c.deep,'25,56 28,56'); button(32,51); break;
      case 13:
        b.shape(skin.base,'26,54 37,54 39,59 38,61 25,61 25,57',skin.shade); b.line(skin.mid,'27,56 32,56'); b.pixel(skin.shade,34,58);
        b.shape(c.shade,'23,53 38,53 39,55 31,56 24,55',c.deep); b.line('#e7c7a6','29,36 30,38 34,39 36,36');
        b.line('#8da2a8','25,61 38,61'); break;
      case 14:
        b.fill(c.base,'24,38 28,36 30,44 29,61 23,62'); b.shape(c.shade,'24,46 29,46 29,51 27,53 24,51'); b.line(c.light,'24,47 28,47');
        b.shape(c.shade,'35,51 39,50 39,55 36,56 35,55'); b.line(c.light,'36,52 39,51'); break;
      case 15:
        b.line(c.deep,'27,35 32,45 30,63'); b.line(c.light,'36,35 32,45 32,62'); [47,52,57,62].forEach(y=>button(32,y));
        b.line(c.shade,'24,55 28,56 27,59'); b.line(c.shade,'36,56 39,55'); break;
    }
  }

  // Temple, cheek and jaw widths change the outline. The features are drawn on the same anchors as the ears and bangs.
  const faces = [
    { temple: 25, cheek: 41, jaw: 36, chin: 32 }, { temple: 24, cheek: 42, jaw: 37, chin: 31 },
    { temple: 24, cheek: 42, jaw: 39, chin: 32 }, { temple: 24, cheek: 41, jaw: 35, chin: 33 },
    { temple: 26, cheek: 41, jaw: 37, chin: 34 }, { temple: 25, cheek: 42, jaw: 36, chin: 32 },
    { temple: 25, cheek: 43, jaw: 35, chin: 33 }, { temple: 24, cheek: 43, jaw: 40, chin: 33 },
    { temple: 25, cheek: 41, jaw: 37, chin: 30 }, { temple: 26, cheek: 43, jaw: 36, chin: 32 },
    { temple: 25, cheek: 41, jaw: 36, chin: 33 }, { temple: 24, cheek: 43, jaw: 38, chin: 32 },
    { temple: 25, cheek: 42, jaw: 38, chin: 33 }, { temple: 24, cheek: 42, jaw: 37, chin: 32 },
    { temple: 25, cheek: 41, jaw: 38, chin: 32 }, { temple: 25, cheek: 42, jaw: 37, chin: 33 }
  ];
  function drawFace(b, cfg, skin, hair) {
    const id = cfg.head, { temple: t, cheek: c, jaw: j, chin } = faces[id];
    const nose = id === 10 ? 45 : id === 2 || id === 7 ? 44 : 43;
    const lip = mix(palettes.skin[cfg.skin].color, '#993f4b', .42);
    const darkLip = mix(palettes.skin[cfg.skin].color, '#532d37', .6);
    b.shape(skin.base,'28,28 34,28 35,32 36,34 34,36 32,37 28,35 28,32');
    b.fill(skin.shade,'28,29 35,29 34,33 31,34 29,33');
    b.shape(skin.base,[[t,15],[t+2,11],[30,9],[35,9],[39,11],[41,14],[42,18],[41,21],[nose,24],[nose,25],[c-1,26],[c,28],[j+2,chin-2],[j,chin],[j-5,chin],[t+2,chin-4],[t,25],[t-1,21]]);
    b.fill(skin.shade,[[t,15],[t+3,12],[30,13],[29,17],[28,22],[29,26],[31,chin-4],[j-3,chin-2],[j,chin-1],[j-5,chin-1],[t+2,chin-5],[t,24]]);
    b.fill(skin.mid,'31,14 36,13 40,15 40,18 37,18 35,17 31,18');
    b.fill(skin.light,[[36,23],[39,22],[40,24],[38,25],[35,25]]);
    b.line(skin.light,[[40,21],[40,22],[nose-1,24]]); b.pixel(skin.deep,nose-2,25);
    b.shape(skin.base,[[t+1,19],[t-1,18],[t-2,19],[t-2,22],[t,24],[t+2,24],[t+2,21]],skin.deep);
    b.line(skin.shade,[[t-1,20],[t,20],[t+1,21],[t,22]]); b.pixel(skin.light,t-1,19);
    const browY = id === 4 || id === 8 ? 17 : 18;
    b.line(hair.deep,[[30,browY+1],[32,browY],[35,browY]]);
    b.line(hair.deep,[[38,browY],[40,browY]]);
    if (id === 13) { b.line(hair.shade,[[30,browY],[32,browY-1],[35,browY-1]]); b.pixel(hair.shade,38,browY-1,2); }
    b.line(ink,'30,21 31,20 34,20'); b.pixel('#fbf0df',31,21,4,2);
    b.pixel('#644337',33,21,2,2); b.pixel(ink,34,21,1,2); b.pixel('#fbf0df',34,21);
    b.line(ink,'38,20 40,20'); b.pixel('#eee0d2',38,21,3,2); b.pixel(ink,40,21,1,2);
    b.pixel(skin.shade,32,23,2); b.pixel(skin.shade,39,23);
    const mouthY = id === 8 ? 27 : 28;
    b.line(darkLip,[[35,mouthY],[37,mouthY],[39,mouthY-1]]); b.line(lip,[[36,mouthY+1],[38,mouthY+1]]);
    b.pixel(skin.light,j-2,chin-2,2);
    switch (id) {
      case 1: b.line(skin.mid,'30,24 31,25 33,25'); break;
      case 2: b.line(skin.shade,'29,27 31,29 34,30'); break;
      case 3: b.pixel(skin.light,35,31,2); b.pixel(lip,36,28,2); break;
      case 4: b.line(skin.mid,'31,15 35,14 38,15'); break;
      case 5: [[30,24],[32,25],[34,24],[36,25],[39,24],[41,23]].forEach(([x,y])=>b.pixel(skin.deep,x,y)); break;
      case 6: b.line(skin.shade,'30,25 33,25 35,24'); break;
      case 7: b.line(skin.deep,'30,28 32,30 37,31'); b.line(skin.shade,'31,27 34,29 38,30'); break;
      case 8: b.pixel(skin.mid,30,24,3); b.line(lip,'35,27 37,28 39,27'); break;
      case 9: b.line(skin.light,'29,23 31,24 33,24'); b.pixel(skin.shade,34,26); break;
      case 10: b.line(skin.shade,'40,21 42,23 43,23'); break;
      case 11: b.fill(mix(palettes.skin[cfg.skin].color, '#d78075', .28),'30,23 34,23 35,25 33,26 30,25'); break;
      case 12: b.line(skin.shade,'30,15 33,14 35,14'); b.line(skin.shade,'29,22 30,23 32,23'); b.pixel(skin.deep,38,26); b.pixel(skin.shade,39,29); break;
      case 14: b.pixel(skin.deep,33,27); b.line(lip,'35,28 36,29 38,28'); break;
      case 15: b.line(lip,'35,27 37,27 39,26'); b.line(darkLip,'35,28 38,28 39,27'); b.line(lip,'36,29 38,29'); break;
    }
  }

  // Authored silhouettes and locks: back layers pass behind the neck and shoulders; fringe meets the brow.
  const haircuts = [
    { top:'24,22 22,19 22,14 24,10 28,8 29,6 32,7 35,4 36,6 40,5 39,7 43,8 42,11 40,13 35,14 32,13 29,16 27,16 27,21 26,19 25,19', locks:['24,14 26,11 30,10 32,8','30,12 33,10 37,9 39,7','35,12 39,11 41,9'] },
    { back:'23,12 35,10 40,15 41,21 43,28 42,32 40,34 35,32 30,33 24,32 20,30 22,26 21,23', top:'21,25 21,16 22,12 25,9 30,7 36,8 40,10 42,13 42,17 39,16 35,16 35,14 32,17 29,17 28,22 27,28 25,31 22,30', locks:['23,24 23,16 25,12 28,10','27,20 27,16 30,12 33,11','36,11 39,12 40,14'] },
    { top:'23,20 22,15 23,11 26,9 32,7 38,8 41,10 42,13 40,15 35,15 32,14 28,15 27,17 26,19', locks:['24,13 28,11 35,10','31,13 36,12 39,11'], detail:'fade' },
    { back:'22,11 35,9 40,11 42,15 41,22 37,24 32,22 29,26 25,25 23,26 21,24 19,23 20,20 18,18 19,15 18,13', top:'19,17 18,14 20,12 19,10 22,8 24,8 25,5 28,5 30,6 32,4 35,5 36,6 39,6 42,8 42,10 44,12 43,15 40,16 38,14 35,16 32,15 29,18 27,17 26,21 24,19 23,21 21,20', locks:['21,13 21,11 23,10 25,11','25,8 27,7 29,8','30,11 31,9 33,9 34,10','36,8 38,8 39,10','23,17 24,15 26,15','37,13 40,12'] },
    { back:'24,10 36,8 40,13 40,21 42,25 41,29 44,33 44,37 42,40 39,40 40,36 36,32 34,36 30,39 28,37 26,40 22,42 19,42 21,38 19,35 21,30 20,26 22,20', top:'22,17 23,12 25,9 30,7 35,7 39,9 42,13 41,15 38,16 35,13 31,14 29,16 27,18 28,22 26,25 26,28 23,31 22,34 21,30 23,26 22,23', locks:['23,16 25,12 29,10 32,10','34,9 36,11 40,13','25,18 26,15 30,12','25,22 25,25 23,28'], backLocks:['23,28 22,31 22,35 20,39','25,28 26,31 24,36','38,26 38,29 41,33 42,36'] },
    { back:'26,12 23,8 20,8 17,10 16,13 17,18 18,23 17,28 14,31 17,31 20,29 22,25 22,22 22,18 24,17 25,15', top:'24,20 22,17 23,12 26,9 31,8 37,9 40,11 42,14 40,15 36,14 34,13 30,15 27,16 27,20 26,18', locks:['24,14 28,12 32,10','24,16 28,14 32,13','35,11 38,12 40,14'], backLocks:['18,13 19,11 21,11','19,17 20,21 19,26'], tie:[22,11] },
    { top:'24,20 23,16 24,12 27,10 31,9 35,9 38,10 41,13 41,15 38,14 33,14 30,15 27,17 26,19', locks:['25,15 27,12 31,11','30,13 35,12 38,13'], detail:'buzz' },
    { top:'23,24 22,21 22,18 20,19 21,15 22,13 20,14 22,10 27,8 32,7 36,6 35,8 39,8 42,10 39,11 42,12 40,15 36,17 37,14 33,15 29,18 30,15 27,17 27,21 25,20 25,23', locks:['23,14 26,11 30,10','28,14 31,11 35,10','34,14 37,12 39,12'] },
    { back:'23,15 19,14 17,12 17,9 18,7 21,5 24,5 27,7 28,10 27,13', top:'24,20 22,16 23,12 26,10 30,8 35,8 39,10 41,13 41,15 38,15 34,13 29,15 27,17 27,20 25,18', locks:['24,14 27,12 31,10','24,16 28,14 33,11','36,10 39,12'], backLocks:['18,10 21,7 24,7','20,12 23,11 25,8'] },
    { back:'24,13 29,15 28,19 26,23 26,26 25,28 26,30 24,32 25,34 23,37 23,39 21,41 20,45 17,46 18,42 17,40 18,37 19,35 18,32 20,29 19,27 21,24 21,20 22,17', top:'23,20 22,15 23,12 26,9 31,8 36,8 40,11 42,14 39,15 36,14 34,12 31,14 28,15 27,19 26,20 25,18', locks:['24,14 27,11 32,10','28,14 32,12 34,10','36,10 39,13'], backLocks:['22,24 24,26 21,28 23,30 20,33 22,35 19,38','20,39 21,40'], tie:[18,40] },
    { top:'23,21 22,17 23,12 26,9 31,7 37,8 41,10 42,13 41,16 39,15 36,12 33,13 29,16 26,17 26,21 25,19', locks:['24,15 28,13 33,10','27,15 31,13 35,10','36,10 39,12 40,14'] },
    { back:'24,12 29,12 30,17 26,21 25,27 23,31 19,32 17,31 19,28 19,24 20,18 22,15', second:'37,13 41,12 44,15 46,18 45,22 46,25 48,27 44,27 42,25 41,20 38,19', top:'23,20 22,15 24,11 28,8 34,7 39,9 42,12 42,16 39,15 36,15 34,12 33,15 29,16 27,18 26,20 25,18', locks:['24,14 27,11 30,10','31,12 33,10 35,10','36,11 39,13'],backLocks:['21,26 21,21 24,17','42,16 44,19 44,22'], tie:[22,16] },
    { top:'24,19 23,16 25,12 27,11 28,8 26,8 29,5 31,6 31,3 34,6 35,4 36,7 38,5 39,8 40,7 40,10 42,11 42,13 39,14 35,13 32,13 28,15 27,18', locks:['27,13 31,10 31,8','31,12 34,10 35,7','36,12 38,10'], detail:'fade' },
    { back:'23,11 32,9 38,12 39,16 39,22 41,28 41,33 39,34 37,29 37,35 35,36 33,30 29,32 28,36 26,37 25,32 23,36 21,36 20,33 20,28 18,32 17,31 18,24 20,17', top:'20,20 20,14 22,11 24,9 28,8 30,6 35,7 36,8 39,8 42,11 42,16 40,18 38,17 38,13 36,14 36,17 34,18 33,17 33,13 30,15 29,19 27,20 26,18 25,23 23,25 22,22 22,18', locks:['22,17 23,13 27,10','25,17 27,13 31,10','30,13 32,10 35,9','37,10 40,12 40,15'],backLocks:['21,30 22,23 24,19','24,31 25,27 26,25','27,33 28,28 29,26','37,24 38,29 40,32'] },
    { back:'23,12 35,9 39,14 39,22 40,26 43,29 40,29 41,32 38,31 37,29 36,32 32,30 27,32 22,33 23,30 20,32 21,28 19,28 22,23', top:'21,22 22,17 20,18 21,13 23,10 27,9 27,7 31,8 34,6 35,8 39,8 38,9 42,11 40,12 43,14 40,16 37,15 36,17 34,15 30,18 30,15 27,18 26,22 25,20 23,24', locks:['23,15 26,12 30,11','28,14 32,11 35,10','35,13 38,12 40,13'],backLocks:['23,25 24,27 22,29','37,25 38,28 40,29'] },
    {}
  ];
  function drawHair(b, cfg, h, back) {
    const cut = haircuts[cfg.hair];
    if (back) {
      if (cut.second) b.shape(h.shade,cut.second);
      if (cut.back) b.shape(h.shade,cut.back);
      for (const strand of cut.backLocks || []) b.line(h.mid,strand);
      if (cut.tie) b.pixel('#cd8273',...cut.tie,3,2);
      return;
    }
    if (!cut.top) return;
    b.shape(h.base, cut.top);
    const shadeEdge = points(cut.top).filter(([x,y]) => x <= 27 && y >= 16);
    if (shadeEdge.length > 1) b.line(h.shade,shadeEdge);
    for (const [i,strand] of cut.locks.entries()) b.line(i % 2 ? h.mid : h.light,strand);
    if (cut.detail) {
      const side = cut.detail === 'buzz' ? h.mid : h.shade;
      b.fill(side,'24,15 28,14 30,14 28,16 26,17 25,19 24,18');
      [[25,15],[26,16],[28,15]].forEach(([x,y])=>b.pixel(h.deep,x,y));
    }
  }
  function paint(ctx, cfg, frame) {
    const b = brush(ctx);
    const pose = poses[frame] || poses[0];
    const skin = ramp(palettes.skin[cfg.skin].color, '#4a3030', '#ffddba');
    const hair = ramp(palettes.hairColor[cfg.hairColor].color);
    const cloth = ramp(palettes.cloth[cfg.cloth].color, '#272635', '#e9d8b7');
    drawLeg(b, cfg, skin, false, pose.far, pose.bob);
    drawLeg(b, cfg, skin, true, pose.near, pose.bob);
    ctx.save();
    ctx.translate(frame ? 1 : 0, pose.bob);
    drawArm(b, cfg, skin, cloth, true, pose.arms[0]);
    drawHair(b, cfg, hair, true);
    drawTorso(b, cfg, cloth, skin);
    drawArm(b, cfg, skin, cloth, false, pose.arms[1]);
    drawFace(b, cfg, skin, hair);
    drawHair(b, cfg, hair, false);
    ctx.restore();
  }
  // Shoulder, waist, hip and calf widths, then torso and leg lengths. Head size and sole baseline are shared.
  const builds = [
    [1, 1, 1, 1, 0, 0], [.88, .86, .87, .92, -4, -5], [.93, .86, .94, .94, 0, 1],
    [1.12, 1.17, 1.14, 1.09, -3, -4], [1.36, 1.04, 1.03, 1.02, 0, 0],
    [1.01, 1.05, 1.31, 1.10, -1, 0], [.87, .82, .88, .87, -1, -2],
    [1.30, 1.31, 1.28, 1.16, -1, 0], [1.28, .96, 1.05, 1.12, 0, 0],
    [.88, .85, .91, .88, 2, -1], [1.01, .98, 1.02, .99, -3, 4],
    [1.04, 1.04, 1.04, .98, 4, -4], [1.12, 1.28, 1.33, 1.08, 0, -2],
    [1.27, 1.07, 1.10, 1.13, -2, -5], [.84, .93, 1.09, .99, 0, -2],
    [1.44, 1.37, 1.36, 1.22, -1, -1]
  ];
  function makePainter(ctx, cfg) {
    if (cfg.build === 0) return frame => paint(ctx, cfg, frame);
    const [shoulder, waist, hip, calf, torsoDelta, legDelta] = builds[cfg.build];
    const total = torsoDelta + legDelta;
    // Map each target row to a whole source row; fractional scaling would soften the artwork.
    const anchors = [[0,-total,1], [33,33-total,1], [40,40-total,shoulder],
      [52,52-legDelta-Math.round(torsoDelta/2),waist], [63,63-legDelta,hip],
      [80,80-Math.round(legDelta/2),calf], [93,93,calf], [100,100,1], [104,104,1]];
    const rows = [];
    for (let i=1;i<anchors.length;i++) {
      const [from, top, startWidth] = anchors[i-1];
      const [to, bottom, endWidth] = anchors[i];
      for (let y=Math.max(0,top); y<bottom; y++) {
        const t = (y-top+.5)/(bottom-top);
        const source = Math.floor(from+(to-from)*t);
        const w = Math.round(width*(startWidth+(endWidth-startWidth)*t));
        rows.push([source, Math.round((width-w)/2), y, w]);
      }
    }
    const original = document.createElement('canvas');
    original.width = width;
    original.height = height;
    const src = original.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return frame => {
      src.clearRect(0,0,width,height);
      paint(src,cfg,frame);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0,0,width,height);
      ctx.clip();
      for (const [source,x,y,w] of rows) ctx.drawImage(original,0,source,width,1,x,y,w,1);
      ctx.restore();
    };
  }
  function drawFrame(canvas, value, frame = 0) {
    canvas.width = width;
    canvas.height = height;
    makePainter(canvas.getContext('2d'), normalize(value))(frame);
    return canvas;
  }
  function createSheet(value) {
    const canvas = document.createElement('canvas');
    canvas.width = width * poses.length;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const renderFrame = makePainter(ctx, normalize(value));
    for (let frame = 0; frame < poses.length; frame++) {
      ctx.save();
      ctx.translate(width * frame, 0);
      renderFrame(frame);
      ctx.restore();
    }
    return canvas;
  }
  window.StudioAvatarArt = { width, height, parts, palettes, normalize, encode, decode, drawFrame, createSheet };
})();
