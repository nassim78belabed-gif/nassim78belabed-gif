/* Monde 2 : atelier 3D (bureau de GEII). Three.js en local, scène faite de formes simples.
   Les objets cliquables ouvrent une page du portfolio. Rendu à la demande (pas de boucle continue). */
(function () {
  'use strict';
  var root = document.documentElement;
  var host = document.getElementById('stage');
  var tip = document.getElementById('stage-tip');
  if (!host) return;

  var T = 0.76;                 // hauteur du dessus de table, en mètres
  var inited = false, failed = false;
  var renderer, scene, camera, raf = 0;
  var hemi, sun, lampLight, bulbLight, glowL, glowR, bulbMat;
  var clickables = [], hovered = null;
  var yaw = 0, pitch = 0;       // décalages de la caméra (glisser pour tourner)
  var ray, mouse;
  var osc, screens = [], ledMesh, grenade;                 // éléments animés
  var pop, spinStart = null;                                // tour du Pop au clic
  var live = false, last = 0, tNow = 0;                   // rendu continu (30 images/s)
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function isDark() {
    var t = root.getAttribute('data-theme');
    return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /* ---------- petits outils ---------- */
  function mat(color, rough, metal, extra) {
    var o = { color: color, roughness: rough == null ? 0.7 : rough, metalness: metal || 0 };
    if (extra) for (var k in extra) o[k] = extra[k];
    return new THREE.MeshStandardMaterial(o);
  }
  function put(mesh, x, y, z, parent) {
    mesh.position.set(x || 0, y || 0, z || 0);
    if (parent) parent.add(mesh);
    return mesh;
  }
  function box(w, h, d, m, x, y, z, parent) { return put(new THREE.Mesh(boiteDouce(w, h, d), m), x, y, z, parent); }
  function cyl(rt, rb, h, m, x, y, z, parent, seg) { return put(new THREE.Mesh(cylindreDoux(rt, rb, h, seg || 28), m), x, y, z, parent); }
  // boîte aux arêtes arrondies : l'arrondi accroche un petit reflet, comme sur un vrai objet
  function boiteDouce(w, h, d) {
    var min = Math.min(w, h, d); if (min < 0.0018) return new THREE.BoxGeometry(w, h, d);
    var ray = Math.min(0.0025, min * 0.22), n = min < 0.012 ? 3 : 5, geo = new THREE.BoxGeometry(1, 1, 1, n, n, n), p = geo.attributes.position, no = geo.attributes.normal, uv = geo.attributes.uv;
    var dim = [w, h, d], e = 0.5 / n, v = [0, 0, 0], c = [0, 0, 0], par = p.count / 6, i, k;
    var axes = [[2, -1, 1, 1], [2, 1, 1, 1], [0, 1, 2, -1], [0, 1, 2, 1], [0, 1, 1, 1], [0, -1, 1, 1]];     // sens de l'image sur chaque face
    for (i = 0; i < p.count; i++) {
      v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
      for (k = 0; k < 3; k++) c[k] = Math.sign(v[k]) * Math.max(0, Math.abs(v[k]) - e) / (0.5 - e);
      var l = Math.sqrt(c[0] * c[0] + c[1] * c[1] + c[2] * c[2]) || 1;
      for (k = 0; k < 3; k++) { c[k] /= l; v[k] = Math.sign(v[k]) * (dim[k] / 2 - ray) + c[k] * ray; }
      p.setXYZ(i, v[0], v[1], v[2]); no.setXYZ(i, c[0], c[1], c[2]);
      var a = axes[Math.floor(i / par)]; uv.setXY(i, 0.5 + a[1] * v[a[0]] / dim[a[0]], 0.5 + a[3] * v[a[2]] / dim[a[2]]);
    }
    return geo;
  }
  // cylindre au bord chanfreiné
  function cylindreDoux(rt, rb, h, seg) {
    var b = Math.min(0.0015, h * 0.2, rt * 0.25, rb * 0.25), e = b * 0.05, y = h / 2;
    if (b < 0.0003) return new THREE.CylinderGeometry(rt, rb, h, seg);
    return new THREE.LatheGeometry([[0, -y], [rb - b - e, -y], [rb - b, -y], [rb - b * 0.3, -y + b * 0.3], [rb, -y + b], [rb, -y + b + e], [rt, y - b - e], [rt, y - b], [rt - b * 0.3, y - b * 0.3], [rt - b, y], [rt - b - e, y], [0, y]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), seg);
  }
  function ball(r, m, x, y, z, parent) { return put(new THREE.Mesh(new THREE.SphereGeometry(r, r > 0.006 ? 40 : 20, r > 0.006 ? 28 : 14), m), x, y, z, parent); }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }
  function screenMat(tex) { return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); }
  function tag(group, label, href) {
    group.userData.label = label; group.userData.href = href;
    group.userData.by = group.position.y; group.userData.bs = group.scale.x; group.userData.h = 0;
    group.traverse(function (o) {
      if (o.isMesh && o.material && o.material.emissive) { o.material = o.material.clone(); }
    });
    clickables.push(group);
  }

  /* ---------- animations ----------
     anim(objet, repos, fn) : fn(a, s, t) est appelée à chaque image.
     a = activité (repos quand on est loin, 0,8 au survol, 1 quand on zoome) · s = secondes · t = secondes depuis le début du survol ou du zoom */
  var anims = [], focusBox = null;
  function anim(group, rest, fn) { anims.push({ g: group, rest: rest, fn: fn, a: rest, t0: null }); }
  // décor léger (ondes, fumée, flèches) : pas d'ombre, et ne gêne pas les clics
  function ghost(mesh, parent) { mesh.userData.ghost = true; mesh.raycast = function () {}; (parent || scene).add(mesh); return mesh; }
  // anneaux qui partent d'un point et grandissent (ultrasons, Wi-Fi)
  function waves(x, y, z, dir, r0, r1, len, color) {
    var h = new THREE.Group(), list = []; h.position.set(x, y, z);
    if (dir === 'y') h.rotation.x = -Math.PI / 2;
    for (var i = 0; i < 4; i++) list.push(ghost(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 40), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })), h));
    scene.add(h);
    return function (a, s) {
      h.visible = a > 0.05;
      list.forEach(function (m, i) { var k = (s * 0.5 + i / 4) % 1; m.scale.setScalar(r0 + k * r1); m.position.z = k * len; m.material.opacity = (1 - k) * 0.75 * a; });
    };
  }

  /* objets de déco qui réagissent au clic.
     toy(objet, étiquette, durée en ms, fn) : fn(k) est appelée de 0 à 1 après un clic. now() (facultatif) part tout de suite, même sans animation. */
  var toys = [];
  function toy(group, label, dur, fn, now) {
    var u = group.userData; u.label = label; u.toy = { dur: dur, fn: fn, now: now, t0: null }; toys.push(u.toy); return u.toy;
  }
  function playToy(o) { if (o.now) o.now(); if (o.tap) o.tap(); if (!reduced) o.t0 = performance.now(); render(); }
  function shake(k, n) { return Math.sin(k * n) * (1 - k); }                    // secousse qui s'amortit

  /* ---------- code secret : haut haut bas bas gauche droite gauche droite B A ----------
     Toute la chambre s'anime pendant 12 secondes. Sur téléphone : 5 appuis rapides sur la manette. */
  var fete = 0, prochain = 0, taps = [];
  function lancerFete() {
    if (!inited || failed) return;
    closeFocus();
    if (reduced) { screens.forEach(function (o, i) { o.fete(1, i); o.tex.needsUpdate = true; }); render(); return; }   // animations réduites : juste le message
    fete = performance.now() + 12000; prochain = 0; render();
  }
  function ambiance(now) {
    if (now > prochain) { prochain = now + 2300; toys.forEach(function (o) { if (!o.now) o.t0 = now; }); spinStart = now; }
    [bulbLight, lampLight, glowL, glowR].forEach(function (l, i) { l.color.setHSL((now / 6000 + i * 0.25) % 1, 0.75, 0.65); });   // couleurs qui glissent, sans clignoter
  }
  function finFete() {
    fete = 0; bulbLight.color.setHex(0xff9a66); lampLight.color.setHex(0xffd9b8); glowL.color.setHex(0x5f8dff); glowR.color.setHex(0x5f8dff);
  }
  var touches = [];
  document.addEventListener('keydown', function (e) {
    if (!e.key || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    touches.push(e.key.toLowerCase().replace('arrow', '')); touches = touches.slice(-10);
    var s = touches.join(' ');
    if (s !== 'up up down down left right left right b a' && s !== 'up up down down left right left right a b') return;
    touches = [];
    if (root.getAttribute('data-world') !== '2') { document.getElementById('world').click(); setTimeout(lancerFete, 900); } else lancerFete();
  });
  function tapManette() {
    var n = performance.now(); taps = taps.filter(function (x) { return n - x < 2500; }); taps.push(n);
    if (taps.length >= 5) { taps = []; lancerFete(); }
  }

  // zone de clic invisible, pour les objets trop fins à viser
  function hitZone(group, w, h, d, y, z) {
    box(w, h, d, new THREE.MeshBasicMaterial({ visible: false }), 0, y, z, group);
  }

  /* ---------- textures dessinées ---------- */
  // un écran animé : draw(g, w, h, s) redessine l'image à la seconde s
  function liveScreen(draw, net) {                                             // net : 1.5 = image plus fine
    var o = { wait: 0 }; net = net || 1;
    o.tex = canvasTex(512 * net, 290 * net, function (g, w, h) {
      g.scale(net, net); w = 512; h = 290;
      o.draw = function (s) { draw(g, w, h, s); };
      o.fete = function (s, i) {                                               // écran du code secret
        g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
        for (var k = 0; k < 40; k++) { g.fillStyle = 'hsl(' + ((k * 37 + s * 60) % 360) + ',80%,60%)'; g.fillRect((k * 97) % w, (k * 53 + s * (30 + k * 2)) % h, 6, 6); }
        g.fillStyle = '#f2c230'; g.font = 'bold 84px monospace'; g.fillText(i ? 'VIES' : '+30', w / 2, h / 2 - 14);
        g.fillStyle = '#e9edf3'; g.font = 'bold 24px monospace'; g.fillText(i ? 'code secret trouvé' : '↑ ↑ ↓ ↓ ← → ← → B A', w / 2, h / 2 + 60);
      };
      o.draw(6);
    });
    screens.push(o);
    return o.tex;
  }
  // écran de gauche : mon bureau d'ordinateur (dessiné dans assets/bureau3d.js)
  function bureauScreen() { return liveScreen(window.BUREAU3D || function (g, w, h) { g.fillStyle = '#17243f'; g.fillRect(0, 0, w, h); }, 1.5); }
  // écran de droite : l'oscillo bot vu de dessus, il suit sa ligne
  function robotScreen() {
    var pts = [[70, 210], [60, 110], [120, 50], [210, 70], [240, 150], [310, 180], [350, 110], [420, 60], [460, 130], [440, 220], [350, 245], [220, 235], [140, 250]];
    var c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], 0); }), true), line = c.getSpacedPoints(160);
    return liveScreen(function (g, w, h, s) {
      g.fillStyle = '#e4e7ec'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d3d7de'; g.lineWidth = 1;
      for (var x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (var y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.strokeStyle = '#15181d'; g.lineWidth = 9; g.lineJoin = 'round'; g.beginPath(); line.forEach(function (p, i) { if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.closePath(); g.stroke();
      var u = (s / 11) % 1, p = c.getPointAt(u), d = c.getTangentAt(u), a = Math.atan2(d.y, d.x) + 0.12 * Math.sin(s * 7), cap = Math.floor(2.5 + 2.4 * Math.sin(s * 7));
      g.save(); g.translate(p.x, p.y); g.rotate(a);
      g.fillStyle = '#23262e'; g.fillRect(-14, -24, 16, 6); g.fillRect(-14, 18, 16, 6);
      g.fillStyle = '#ffffff'; g.strokeStyle = '#8c9199'; g.lineWidth = 2; g.beginPath(); g.moveTo(-26, -18); g.lineTo(14, -18); g.quadraticCurveTo(30, 0, 14, 18); g.lineTo(-26, 18); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#0b7d8a'; g.fillRect(-18, -9, 22, 18);
      for (var i = 0; i < 6; i++) { g.fillStyle = i === cap ? '#ff2a1a' : '#5a2520'; g.beginPath(); g.arc(14, -12.5 + i * 5, 2.4, 0, 7); g.fill(); }
      g.restore();
      g.fillStyle = '#16202e'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText("L'oscillo bot", 14, 10);
    });
  }
  function oscTex() {
    osc = {};
    osc.tex = canvasTex(256, 192, function (g, w, h) {
      osc.draw = function (t) {
        g.fillStyle = '#06130c'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(80,220,140,.25)'; g.lineWidth = 1;
        for (var i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.stroke(); }
        for (var k = 1; k < 6; k++) { g.beginPath(); g.moveTo(0, k * h / 6); g.lineTo(w, k * h / 6); g.stroke(); }
        g.strokeStyle = '#5dff9a'; g.lineWidth = 3; g.beginPath();
        for (var x = 0; x <= w; x += 2) { var y = h / 2 + Math.sin(x / 18 - t * 3) * 46; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke();
      };
      osc.draw(0);
    });
    return osc.tex;
  }
  var psu;
  function psuTex() {
    psu = { txt: '0.35' };
    psu.tex = canvasTex(256, 96, function (g, w, h) { psu.draw = function (amp) {
      g.fillStyle = '#120808'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff4a3d'; g.font = 'bold 64px monospace'; g.textBaseline = 'middle'; g.fillText('12.00', 24, 36);
      g.fillStyle = '#5dff9a'; g.font = 'bold 22px monospace'; g.fillText(amp + ' A', 150, 78);
    }; psu.draw(psu.txt); });
    return psu.tex;
  }
  function boardTex() {
    return canvasTex(512, 208, function (g, w, h) {
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d33'; g.fillRect(0, 14, w, 3); g.fillStyle = '#26c'; g.fillRect(0, 24, w, 3);
      g.fillRect(0, h - 27, w, 3); g.fillStyle = '#d33'; g.fillRect(0, h - 17, w, 3);
      g.fillStyle = '#9a9a94';
      for (var x = 12; x < w - 8; x += 12) {
        for (var y = 40; y < 90; y += 12) g.fillRect(x, y, 5, 5);
        for (var y2 = h - 90; y2 < h - 40; y2 += 12) g.fillRect(x, y2, 5, 5);
      }
      g.fillStyle = '#cfcfc8'; g.fillRect(0, h / 2 - 3, w, 6);
    });
  }
  function targetTex() {
    return canvasTex(512, 512, function (g, w, h) {
      var cols = ['#f4f4f0', '#1a1a1a', '#2a6fd0', '#d63a2f', '#f2c230'];
      for (var i = 0; i < 5; i++) {
        var r = 256 - i * 51;
        g.fillStyle = cols[i]; g.beginPath(); g.arc(256, 256, r, 0, 7); g.fill();
        g.strokeStyle = i === 1 ? '#888' : '#222'; g.lineWidth = 2; g.beginPath(); g.arc(256, 256, r, 0, 7); g.stroke();
        g.beginPath(); g.arc(256, 256, r - 25, 0, 7); g.stroke();
      }
    });
  }
  // bruit doux (hasard lissé) : la base des matières naturelles
  var alea = (function () { var r = rng(11), t = new Float32Array(65536); for (var i = 0; i < 65536; i++) t[i] = r(); return t; })();
  function bruit(x, y) {
    var i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    function p(m, n) { return alea[((n & 255) << 8) | (m & 255)]; }
    var h = p(i, j), k = p(i, j + 1); h += (p(i + 1, j) - h) * u; k += (p(i + 1, j + 1) - k) * u; return h + (k - h) * v;
  }
  var petit = Math.min(window.innerWidth, window.innerHeight) < 600;              // téléphone : textures et ombres plus légères
  // image calculée point par point : fn(u, v) donne la couleur et le relief (0 à 1).
  // Le calcul se fait par petits morceaux, entre deux images : la page ne se fige pas. En attendant, on voit la teinte moyenne.
  var file = [], enCours = false;
  function matiere(w, h, teinte, fn) {
    var gc, gr, im, re, y = 0, o = [0, 0, 0, 0], out = { suite: [] };
    out.map = canvasTex(w, h, function (g) { gc = g; g.fillStyle = teinte; g.fillRect(0, 0, w, h); im = g.createImageData(w, h); });
    out.relief = canvasTex(w, h, function (g) { gr = g; g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); re = g.createImageData(w, h); });
    out.relief.encoding = THREE.LinearEncoding; out.map.anisotropy = out.relief.anisotropy = 8;
    file.push(function (fin) {
      for (; y < h; y++) {
        if (performance.now() > fin) return false;
        for (var x = 0, n = y * w * 4; x < w; x++, n += 4) { fn(x / w, y / h, o); im.data[n] = o[0]; im.data[n + 1] = o[1]; im.data[n + 2] = o[2]; re.data[n] = re.data[n + 1] = re.data[n + 2] = o[3] * 255; im.data[n + 3] = re.data[n + 3] = 255; }
      }
      gc.putImageData(im, 0, 0); gr.putImageData(re, 0, 0); im = re = null;
      [out.map, out.relief].concat(out.suite).forEach(function (t) { t.needsUpdate = true; });
      render(); return true;
    });
    if (!enCours) { enCours = true; setTimeout(avance, 60); }
    return out;
  }
  function avance() {
    if (file.length && file[0](performance.now() + 8)) file.shift();
    if (file.length) setTimeout(avance, 4); else enCours = false;
  }
  // bois : veines larges qui ondulent, fibres fines dans la longueur, quelques pores sombres
  function bois() {
    return matiere(petit ? 768 : 1536, petit ? 280 : 560, '#9c6d42', function (u, v, o) {
      var onde = bruit(u * 2.2 + 3, v * 3) * 1.5 + bruit(u * 6, v * 8 + 9) * 0.35, a = v * 7 + onde * 1.6, veine = Math.abs((a - Math.floor(a)) * 2 - 1);
      veine = veine * veine * veine; var fibre = bruit(u * 26, v * 300), fin = bruit(u * 90 + 5, v * 520 + 7), ton = bruit(u * 1.3 + 40, v * 2 + 20);
      var pore = bruit(u * 40 + 70, v * 420 + 30) > 0.86 ? 1 : 0, k = 1.02 - veine * 0.2 - fibre * 0.13 - fin * 0.07 - pore * 0.15 + (ton - 0.5) * 0.2;
      o[0] = 186 * k; o[1] = 132 * k * (1 - veine * 0.05); o[2] = 82 * k * (1 - veine * 0.12); o[3] = 0.75 - veine * 0.15 - fibre * 0.25 - pore * 0.3;
    });
  }
  // peinture au rouleau : légères bosses, teinte presque unie
  function peinture(R, G, B, motif) {
    var m = matiere(petit ? 384 : 512, petit ? 384 : 512, 'rgb(' + [R, G, B].map(function (c) { return Math.round(c * 0.97); }) + ')', function (u, v, o) {
      function b2(f, d) { var x = u * f, y = v * f, a = bruit(x + d, y), c = bruit(x + d - f, y), e = bruit(x + d, y - f), i = bruit(x + d - f, y - f); return (a * (1 - u) + c * u) * (1 - v) + (e * (1 - u) + i * u) * v; }   // se répète sans couture
      var gros = b2(5, 300), grain = b2(64, 520) * 0.6 + b2(150, 800) * 0.4, k = 0.97 + (gros - 0.5) * 0.06 + (grain - 0.5) * 0.035; o[0] = R * k; o[1] = G * k; o[2] = B * k; o[3] = grain;
      if (motif) { var x = Math.abs((u * 4) % 1 - 0.5), y = Math.abs((v * 4) % 1 - 0.5); if ((x < 0.125 && y < 0.017) || (y < 0.125 && x < 0.017)) { o[0] += 38; o[1] += 45; o[2] += 50; } }
    });
    [m.map, m.relief].forEach(function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, motif ? 4 : 2.4); });
    return m;
  }

  /* ---------- formes arrondies, câbles ---------- */
  function rrShape(w, h, r, P) {
    var s = new (P || THREE.Shape)(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  // boîte aux arêtes arrondies (rayon r), épaisseur d selon z
  function rbox(w, h, d, r, m, x, y, z, parent) {
    r = Math.min(r, w / 2 - 0.0002, h / 2 - 0.0002);
    var b = Math.min(r * 0.5, d * 0.3);
    var geo = new THREE.ExtrudeGeometry(rrShape(w - 2 * b, h - 2 * b, Math.max(r - b, 0.0004)), { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
    geo.translate(0, 0, -(d - 2 * b) / 2);
    return put(new THREE.Mesh(geo, m), x, y, z, parent);
  }
  // plaque posée à plat : largeur w (x), profondeur dp (z), hauteur h (y)
  function slab(w, dp, h, r, m, x, y, z, parent) {
    var me = rbox(w, dp, h, r, m); me.rotation.x = -Math.PI / 2;
    return put(me, x, y, z, parent);
  }
  // cylindre entre deux points
  function limb(a, b, r, m, parent) {
    var p0 = new THREE.Vector3(a[0], a[1], a[2]), p1 = new THREE.Vector3(b[0], b[1], b[2]), dir = p1.clone().sub(p0), len = dir.length();
    var me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, r > 0.006 ? 28 : 12), m);
    me.position.copy(p0).add(p1).multiplyScalar(0.5);
    me.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    if (parent) parent.add(me);
    return me;
  }
  function cable(pts, r, m, parent) {
    var c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    var me = new THREE.Mesh(new THREE.TubeGeometry(c, 40, r, 6, false), m);
    (parent || scene).add(me);
    return me;
  }
  var podLive, seg, phone;
  function podTex() {
    podLive = {};
    podLive.tex = canvasTex(256, 192, function (g, w, h) {
      podLive.draw = function (s) {
        g.fillStyle = '#0d1522'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1d2c47'; g.fillRect(0, 0, w, 28);
        g.fillStyle = '#e9edf3'; g.font = 'bold 16px sans-serif'; g.textBaseline = 'middle'; g.fillText('Lecture en cours', 20, 17);
        g.fillStyle = '#34415c'; g.fillRect(16, 44, 76, 76);
        g.strokeStyle = '#7aa2ff'; g.lineWidth = 5; g.beginPath(); g.arc(54, 82, 20, s * 2, s * 2 + 4.6); g.stroke();
        g.fillStyle = '#7aa2ff';
        for (var i = 0; i < 9; i++) { var b = 10 + 58 * Math.abs(Math.sin(s * (2.1 + i * 0.37) + i * 1.7)); g.fillRect(110 + i * 15, 120 - b, 10, b); }
        g.fillStyle = '#34415c'; g.fillRect(16, 146, w - 32, 8);
        g.fillStyle = '#7aa2ff'; g.fillRect(16, 146, (w - 32) * ((s / 40) % 1), 8);
      };
      podLive.draw(12);
    });
    return podLive.tex;
  }
  // afficheur du thermomètre : la température bouge doucement
  function segTex() {
    seg = {};
    seg.tex = canvasTex(64, 64, function (g, w, h) {
      seg.draw = function (v) {
        g.fillStyle = '#1a1012'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ff4a3d'; g.font = 'bold 54px monospace'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(v, w / 2, h / 2 + 2);
      };
      seg.draw(21);
    });
    return seg.tex;
  }
  // écran du téléphone : l'heure, puis une notification qui glisse
  function phoneTex() {
    phone = {};
    phone.tex = canvasTex(256, 520, function (g, w, h) {
      phone.draw = function (heure, p) {
        var bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#16264a'); bg.addColorStop(1, '#0d1424');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#e9edf3'; g.font = '600 66px sans-serif'; g.fillText(heure, w / 2, 100);
        if (p > 0) {
          g.globalAlpha = p; var y = 190 - (1 - p) * 40;
          g.fillStyle = '#f5f6f8'; g.fillRect(14, y, w - 28, 104);
          g.fillStyle = '#1d4ed8'; g.fillRect(28, y + 18, 30, 22);
          g.strokeStyle = '#f5f6f8'; g.lineWidth = 3; g.beginPath(); g.moveTo(28, y + 19); g.lineTo(43, y + 32); g.lineTo(58, y + 19); g.stroke();
          g.textAlign = 'left'; g.fillStyle = '#16202e'; g.font = 'bold 20px sans-serif'; g.fillText('Nouveau mail', 70, y + 30);
          g.font = '20px sans-serif'; g.fillText('Stage, alternance ?', 28, y + 72);
          g.globalAlpha = 1;
        }
        g.fillStyle = '#e9edf3'; g.fillRect(w / 2 - 40, h - 18, 80, 5);
      };
      phone.draw('12:00', 0);
    });
    return phone.tex;
  }

  /* ---------- objets du bureau ---------- */
  var MAT_Z = -0.345;
  function monitor(x, h, ry, tex) {
    var g = new THREE.Group(), body = mat(0x0a0b0e, 0.5), stand = mat(0x20242b, 0.45, 0.4);
    rbox(0.537, 0.317, 0.02, 0.005, body, 0, 0, 0, g);                         // bords fins, un peu plus larges en bas
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.53, 0.3), screenMat(tex)), 0, 0.005, 0.0105, g);
    box(0.005, 0.0025, 0.002, mat(0x2fd06a, 0.4, 0, { emissive: 0x2fd06a, emissiveIntensity: 0.8 }), 0.25, -0.1515, 0.0105, g);
    rbox(0.1, 0.1, 0.01, 0.006, stand, 0, 0, -0.016, g);                        // fixation VESA
    g.position.set(x, T + h, -0.22); g.rotation.y = ry;
    scene.add(g); tag(g, 'CV', '#cv'); monitorArm(x, T + h);
    anim(g, 0, function (a, s) { g.rotation.y = ry + a * 0.03 * Math.sin(s * 1.1); });   // il pivote un peu sur son bras
    return g;
  }
  // support double, comme sur mon vrai bureau : un seul mât au milieu, un bras de chaque côté
  function monitorPole() {
    var black = mat(0x15181d, 0.4, 0.4);
    cyl(0.05, 0.054, 0.012, black, 0, T + 0.006, MAT_Z, scene, 40);
    cyl(0.0165, 0.0165, 0.45, black, 0, T + 0.225, MAT_Z, scene);
    cyl(0.018, 0.018, 0.006, mat(0x3a4048, 0.5, 0.4), 0, T + 0.452, MAT_Z, scene);
  }
  function monitorArm(x, y) {
    var c = x < 0 ? -1 : 1, black = mat(0x15181d, 0.4, 0.4), joint = mat(0x4a515b, 0.35, 0.5), e = [c * 0.17, y, MAT_Z - 0.015];
    cyl(0.026, 0.026, 0.045, joint, 0, y, MAT_Z, scene);                       // collier serré sur le mât
    box(0.012, 0.03, 0.03, black, 0, y, MAT_Z + 0.03, scene);                  // sa vis de serrage
    limb([0, y, MAT_Z], e, 0.013, black, scene);
    cyl(0.02, 0.02, 0.05, joint, e[0], y, e[2], scene);                        // coude
    limb(e, [x, y, -0.268], 0.013, black, scene);
    ball(0.02, joint, x, y, -0.262, scene); limb([x, y, -0.262], [x, y, -0.236], 0.012, joint, scene);
  }
  // clavier 60 % (disposition du Ducky One 2 Mini) : 5 rangées, 15 unités de large
  function keyboard() {
    var g = new THREE.Group(), P = 0.01905;
    var rows = [
      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
      [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
      [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
      [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75],
      [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25]
    ];
    var count = 0; rows.forEach(function (r) { count += r.length; });
    slab(15 * P + 0.012, 5 * P + 0.012, 0.016, 0.006, mat(0xe6e8ec, 0.5), 0, 0.008, 0, g);
    var keys = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x16204a, 0.5, 0, { emissive: 0x1a3cff, emissiveIntensity: 0.45 }), count), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), n = 0, caps = [];
    rows.forEach(function (row, ri) {
      var x = -7.5 * P;
      row.forEach(function (w) {
        m4.compose(new THREE.Vector3(x + w * P / 2, 0.0205, (ri - 2) * P), q, new THREE.Vector3(w * P - 0.0016, 0.009, P - 0.0016));
        keys.setMatrixAt(n++, m4); caps.push([x + w * P / 2, (ri - 2) * P, w * P - 0.0016]); x += w * P;
      });
    });
    g.add(keys); keys.userData.keep = true;
    // les touches s'enfoncent toutes seules ; au clic, une vague traverse le clavier
    var down = caps.map(function () { return 0; }), next = 0, wave = -1, d = rng(5);
    anim(g, 0, function (a, s) {
      if (s > next) { down[Math.floor(d() * caps.length)] = 1; next = s + (d() > 0.88 ? 0.9 : 0.09 + d() * 0.14); }
      caps.forEach(function (c, i) {
        down[i] *= 0.8; var up = 0;
        if (wave >= 0) { var x = (c[0] + 0.16) / 0.32 - (wave * 1.5 - 0.25); up = 0.012 * Math.exp(-x * x * 90); }
        m4.compose(new THREE.Vector3(c[0], 0.0205 - 0.004 * down[i] + up, c[1]), q, new THREE.Vector3(c[2], 0.009, 0.01745)); keys.setMatrixAt(i, m4);
      });
      keys.instanceMatrix.needsUpdate = true;
      keys.material.emissiveIntensity = 0.45 + (wave >= 0 ? 0.9 * Math.sin(wave * Math.PI) : 0.08 * Math.sin(s * 2));
    });
    toy(g, 'Clavier', 1100, function (k) { wave = k < 1 ? k : -1; });
    g.position.set(-0.05, T, 0.13); scene.add(g);
    var cab = mat(0x0c0c0e, 0.7);
    cable([[-0.05, T + 0.012, 0.075], [-0.05, T + 0.003, -0.02], [0.0, T + 0.003, -0.12], [0.0, T + 0.003, -0.3], [0.0, T - 0.2, -0.42]], 0.0025, cab);
  }
  function mouseAndPad() {
    slab(0.34, 0.24, 0.003, 0.012, mat(0x20232b, 0.95), 0.27, T + 0.0015, 0.13, scene).userData.matiere = 'tissu';
    var g = new THREE.Group(), black = mat(0x0e0e10, 0.35);
    var body = ball(0.03, black, 0, 0.015, 0, g); body.scale.set(0.95, 0.5, 1.55);
    box(0.0012, 0.002, 0.03, mat(0x2a2a2e, 0.5), 0, 0.0285, -0.022, g);             // séparation des boutons
    var wheel = cyl(0.0045, 0.0045, 0.006, mat(0x2fd06a, 0.4, 0, { emissive: 0x2fd06a, emissiveIntensity: 0.4 }), 0, 0.0285, -0.02, g); wheel.rotation.z = Math.PI / 2;
    box(0.006, 0.0015, 0.014, mat(0x2fd06a, 0.4, 0, { emissive: 0x2fd06a, emissiveIntensity: 0.7 }), 0, 0.0275, 0.018, g);
    g.position.set(0.27, T + 0.003, 0.13); scene.add(g);
    g.traverse(function (o) { o.userData.keep = true; });
    var hop = 0;
    anim(g, 0, function (a, s) {                                               // petits gestes, puis pause
      var m = Math.max(0, Math.sin(s * 0.7)); g.position.x = 0.27 + 0.008 * m * Math.sin(s * 2.3); g.position.z = 0.13 + 0.006 * m * Math.sin(s * 3.1); g.position.y = T + 0.003 + hop; wheel.rotation.x = s * 4 * m;
    });
    toy(g, 'Souris', 700, function (k) { hop = 0.03 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k); });
    cable([[0.27, T + 0.008, 0.085], [0.42, T + 0.003, -0.05], [0.52, T + 0.003, -0.3], [0.55, T - 0.2, -0.42]], 0.0025, mat(0x0c0c0e, 0.7));
  }
  function oscilloscope() {
    var g = new THREE.Group(), grey = mat(0xd9d0b0, 0.6), dk = mat(0xc4bb9c, 0.6), met = mat(0x9aa0a8, 0.35, 0.6);
    rbox(0.32, 0.16, 0.37, 0.01, grey, 0, 0.08, 0, g);
    rbox(0.3, 0.14, 0.012, 0.006, dk, 0, 0.08, 0.186, g);
    box(0.132, 0.102, 0.002, mat(0x050505, 0.4), -0.07, 0.095, 0.1922, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.09), screenMat(oscTex())), -0.07, 0.095, 0.1935, g);
    [[0.05, 0.115], [0.1, 0.115], [0.05, 0.075], [0.1, 0.075]].forEach(function (k) {
      var c = cyl(0.012, 0.012, 0.014, met, k[0], k[1], 0.199, g); c.rotation.x = Math.PI / 2;
      var cap = cyl(0.008, 0.008, 0.004, dk, k[0], k[1], 0.2085, g); cap.rotation.x = Math.PI / 2;
    });
    for (var i = 0; i < 5; i++) box(0.012, 0.006, 0.004, mat(0x59606a, 0.5), -0.115 + i * 0.02, 0.035, 0.194, g);
    for (var j = 0; j < 2; j++) { var b = cyl(0.008, 0.008, 0.012, met, 0.07 + j * 0.04, 0.03, 0.196, g); b.rotation.x = Math.PI / 2; }
    [[-0.13, -0.15], [0.13, -0.15], [-0.13, 0.15], [0.13, 0.15]].forEach(function (p) { cyl(0.012, 0.012, 0.008, mat(0x111114, 0.8), p[0], -0.004 + 0.004, p[1], g); });
    g.position.set(0.8, T, -0.17); scene.add(g); tag(g, 'Projets académiques', '#academiques');
    // alimentation de labo posée dessus
    var p = new THREE.Group();
    rbox(0.22, 0.09, 0.3, 0.008, mat(0xf0a81c, 0.5), 0, 0.045, 0, p);
    box(0.2, 0.074, 0.003, mat(0x1b1d22, 0.5), 0, 0.045, 0.1495, p);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.0375), screenMat(psuTex())), -0.04, 0.056, 0.1515, p);
    for (var k = 0; k < 2; k++) { var kn = cyl(0.011, 0.011, 0.012, met, -0.06 + k * 0.05, 0.022, 0.155, p); kn.rotation.x = Math.PI / 2; }
    var a = cyl(0.007, 0.007, 0.012, mat(0xd33a30, 0.4, 0.4), 0.05, 0.03, 0.156, p); a.rotation.x = Math.PI / 2;
    var c = cyl(0.007, 0.007, 0.012, mat(0x111111, 0.4, 0.4), 0.075, 0.03, 0.156, p); c.rotation.x = Math.PI / 2;
    p.position.set(0.8, T + 0.16, -0.17); scene.add(p);
    cable([[0.9, T + 0.2, -0.32], [0.95, T + 0.1, -0.4], [0.95, T - 0.2, -0.42]], 0.003, mat(0x0c0c0e, 0.7));
  }
  function breadboardAndEsp() {
    var g = new THREE.Group();
    rbox(0.17, 0.07, 0.01, 0.003, mat(0xe9e9e4, 0.7), 0, 0.005, 0, g).rotation.x = -Math.PI / 2;
    var top = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07), new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 0.7 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.0102; g.add(top);
    box(0.045, 0.003, 0.003, mat(0xd33a30), -0.02, 0.0125, 0.008, g);
    box(0.003, 0.003, 0.03, mat(0x2a6fd0), 0.02, 0.0125, -0.005, g);
    box(0.05, 0.003, 0.003, mat(0xf2c230), 0.03, 0.0125, -0.018, g);
    box(0.024, 0.004, 0.009, mat(0x111114, 0.5), 0.004, 0.0125, 0, g);
    ledMesh = cyl(0.004, 0.004, 0.008, mat(0xd33a30, 0.3, 0, { emissive: 0x551010, emissiveIntensity: 0.6 }), -0.05, 0.014, -0.01, g);
    ledMesh.userData.keep = true;
    g.children.forEach(function (o) { o.position.y += 0.012; });
    slab(0.225, 0.095, 0.012, 0.006, mat(0x25348f, 0.5), -0.02, 0.006, 0, g);
    [[-0.025, 0x111114], [0, 0xc4283a], [0.025, 0x1f9d6b]].forEach(function (b) { cyl(0.006, 0.006, 0.018, mat(b[1], 0.4, 0.2), -0.115, 0.02, b[0], g); });
    esp32();
    g.position.set(0.71, T, 0.28); g.rotation.y = -0.1; scene.add(g); tag(g, 'Projets personnels', '#perso');
  }
  // carte ESP32-S3, agrandie pour être lisible, posée sur un petit pupitre
  function esp32() {
    var g = new THREE.Group(), e = new THREE.Group(), black = mat(0x15171c, 0.5), gold = mat(0xd9a93a, 0.35, 0.7), metal = mat(0xc4c9d0, 0.3, 0.75);
    slab(0.19, 0.095, 0.006, 0.006, black, 0, 0, 0, e);
    box(0.066, 0.008, 0.06, metal, -0.036, 0.007, 0, e);
    var lab = new THREE.Mesh(new THREE.PlaneGeometry(0.062, 0.056), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.3, map: canvasTex(248, 224, function (c, w, h) {
      c.fillStyle = '#c9ced5'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8c9199'; c.lineWidth = 3; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#2b2f36'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 42px sans-serif'; c.fillText('ESP32-S3', w / 2, 88); c.font = '26px sans-serif'; c.fillText('Wi-Fi + Bluetooth', w / 2, 142);
    }) }));
    lab.rotation.x = -Math.PI / 2; lab.position.set(-0.036, 0.0115, 0); e.add(lab);
    for (var i = 0; i < 5; i++) { box(0.0022, 0.001, 0.05, gold, -0.09 + i * 0.0045, 0.0035, 0, e); if (i < 4) box(0.0045, 0.001, 0.0022, gold, -0.0877 + i * 0.0045, 0.0035, i % 2 ? 0.024 : -0.024, e); }
    [-0.041, 0.041].forEach(function (z) {
      box(0.15, 0.009, 0.007, mat(0x0a0a0a, 0.6), 0.014, 0.0075, z, e);
      for (var p = 0; p < 15; p++) box(0.0032, 0.0012, 0.0032, gold, -0.056 + p * 0.01, 0.0125, z, e);
    });
    [-0.018, 0.018].forEach(function (z) { box(0.02, 0.01, 0.024, metal, 0.088, 0.008, z, e); box(0.001, 0.005, 0.016, black, 0.0985, 0.008, z, e); });
    box(0.018, 0.004, 0.018, mat(0x0a0a0a, 0.4), 0.03, 0.005, -0.012, e);
    [-0.012, 0.012].forEach(function (z) { box(0.009, 0.004, 0.009, metal, 0.06, 0.005, z, e); cyl(0.0028, 0.0028, 0.003, black, 0.06, 0.0085, z, e); });
    var led = box(0.01, 0.005, 0.01, mat(0xffffff, 0.3, 0, { emissive: 0x3aa0ff, emissiveIntensity: 1.2 }), 0.03, 0.0055, 0.018, e); led.userData.keep = true;
    e.rotation.x = 0.5; e.position.set(0, 0.036, 0); g.add(e);
    [-0.06, 0.06].forEach(function (x) { limb([x, 0.002, -0.036], [x, 0.054, -0.038], 0.004, black, g); limb([x, 0.004, 0.045], [x, 0.004, -0.038], 0.004, black, g); });
    g.position.set(0.945, T, 0.2); g.rotation.y = -0.12; scene.add(g); tag(g, 'Projets personnels', '#perso');
    var wifi = waves(0.87, T + 0.06, 0.2, 'y', 0.015, 0.09, 0.12, 0x7aa2ff);
    anim(g, 0.35, function (a, s) { led.material.emissive.setHSL((s * 0.12) % 1, 0.9, 0.5); led.material.emissiveIntensity = 0.7 + 0.6 * Math.sin(s * 3); wifi((a - 0.3) * 1.4, s); });
  }
  function solderingIron() {
    var g = new THREE.Group();
    slab(0.05, 0.05, 0.016, 0.006, mat(0x30343b, 0.5, 0.3), 0, 0.008, 0, g);
    var h = cyl(0.011, 0.011, 0.12, mat(0x1c1c1f, 0.6), -0.03, 0.03, 0, g); h.rotation.z = Math.PI / 2;
    var s = cyl(0.004, 0.004, 0.07, mat(0xb9bec6, 0.3, 0.8), 0.06, 0.03, 0, g); s.rotation.z = Math.PI / 2;
    var t = cyl(0.0006, 0.003, 0.02, mat(0xd9dde3, 0.2, 0.9, { emissive: 0xff5a1f, emissiveIntensity: 0.6 }), 0.105, 0.03, 0, g); t.rotation.z = -Math.PI / 2; t.userData.keep = true;
    cable([[-0.09, 0.03, 0], [-0.12, 0.014, 0], [-0.15, 0.005, -0.04], [-0.15, 0.005, -0.1]], 0.003, mat(0x1c1c1f, 0.7), g);
    // PCB en cours de soudure, sous la panne
    var pcb = new THREE.Group(), tin = mat(0xd5d9df, 0.25, 0.8), cu = mat(0xc98a4a, 0.4, 0.6);
    slab(0.085, 0.07, 0.003, 0.003, mat(0x1f7a45, 0.5), 0, 0.0195, 0, pcb);
    [[-0.036, -0.028], [0.036, -0.028], [-0.036, 0.028], [0.036, 0.028]].forEach(function (p) { cyl(0.003, 0.003, 0.018, tin, p[0], 0.009, p[1], pcb); });
    for (var i = 0; i < 4; i++) { ball(0.0024, tin, -0.012 + i * 0.008, 0.0215, -0.012, pcb); ball(0.0024, tin, -0.012 + i * 0.008, 0.0215, 0.012, pcb); box(0.0014, 0.0006, 0.014, cu, -0.012 + i * 0.008, 0.0213, 0.02, pcb); }
    box(0.032, 0.006, 0.014, mat(0x111114, 0.5), 0, 0.024, 0, pcb);
    box(0.012, 0.008, 0.008, mat(0x2a6fd0, 0.5), 0.028, 0.025, 0.012, pcb);
    pcb.position.set(0.128, 0, 0.012); g.add(pcb);
    g.position.set(0.4, T, 0.32); g.rotation.y = 0.5; scene.add(g); tag(g, "FabLab de l'IUT", '#p-fablab'); hitZone(g, 0.32, 0.06, 0.08, 0.03, 0);
    // fumée qui monte de la panne
    var tipPos = g.localToWorld(new THREE.Vector3(0.115, 0.03, 0)), puffs = [];
    for (var n = 0; n < 8; n++) puffs.push(ghost(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xdfe4ea, transparent: true, opacity: 0, depthWrite: false }))));
    anim(g, 0.35, function (a, s) {
      t.material.emissiveIntensity = 0.5 + a * (0.9 + 0.3 * Math.sin(s * 5));
      puffs.forEach(function (p, i) {
        var k = (s * 0.32 + i / 8) % 1;
        p.position.set(tipPos.x + Math.sin(s * 1.3 + k * 6) * 0.012 * k, tipPos.y + k * 0.13, tipPos.z); p.scale.setScalar(0.002 + k * 0.011); p.material.opacity = (1 - k) * 0.28 * a;
      });
    });
  }
  function lamp() {
    var g = new THREE.Group(), black = mat(0x141416, 0.5, 0.3);
    slab(0.13, 0.1, 0.016, 0.01, mat(0xc99a63, 0.7), 0, 0.008, 0, g);
    cable([[-0.035, 0.016, 0], [-0.035, 0.25, 0], [-0.035, 0.4, 0], [-0.02, 0.43, 0], [0.01, 0.43, 0], [0.025, 0.4, 0], [0.025, 0.375, 0]], 0.005, black, g);
    cyl(0.016, 0.016, 0.05, black, 0.025, 0.352, 0, g);
    var glass = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve([[0.014, 0.0], [0.018, -0.012], [0.042, -0.03], [0.05, -0.055], [0.049, -0.08], [0.036, -0.1], [0, -0.106]].map(function (p) { return new THREE.Vector2(p[0], p[1]); })).getPoints(36).map(function (p) { p.x = Math.max(0, p.x); return p; }), 48),
      mat(0xf0a8a8, 0.15, 0, { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(0.025, 0.33, 0); g.add(glass);
    bulbMat = mat(0xffd9a0, 0.4, 0, { emissive: 0xff9a4a, emissiveIntensity: 0 });
    limb([0.017, 0.315, 0], [0.025, 0.265, 0], 0.0018, bulbMat, g); limb([0.033, 0.315, 0], [0.025, 0.265, 0], 0.0018, bulbMat, g);
    g.position.set(0.595, T, -0.36); scene.add(g);
    g.traverse(function (o) { o.userData.keep = true; });
    toy(g, 'Lampe : allumer ou éteindre', 450, function (k) { glass.rotation.z = shake(k, 18) * 0.08; }, function () { lampOn = lampOn ? 0 : 1; if (!live) lampSet(lampOn, 0); });
    bulbHalo = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, map: canvasTex(128, 128, function (c) {
      var d = c.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,190,130,1)'); d.addColorStop(0.25, 'rgba(255,150,95,.35)'); d.addColorStop(1, 'rgba(255,130,80,0)'); c.fillStyle = d; c.fillRect(0, 0, 128, 128); }) }));
    bulbHalo.scale.setScalar(0.42); bulbHalo.position.set(0.62, T + 0.28, -0.35); bulbHalo.raycast = function () {}; scene.add(bulbHalo);
    bulbLight = new THREE.PointLight(0xff9a66, 0, 2.8); bulbLight.position.set(0.62, T + 0.28, -0.3); scene.add(bulbLight);
    lampLight = new THREE.SpotLight(0xffd9b8, 0, 4, 0.8, 0.8, 1);          // plafonnier doux
    lampLight.position.set(-0.3, 2.3, 0.9); lampLight.target.position.set(0, T, 0);
    lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0005; lampLight.shadow.radius = petit ? 2 : 4;
    scene.add(lampLight); scene.add(lampLight.target);
  }
  var lampOn = 1, lampK = 1, bulbHalo;
  function lampSet(k, s) {
    lampK = k; var f = 1 + 0.03 * Math.sin(s * 11) * Math.sin(s * 2.7);          // léger scintillement du filament
    bulbLight.intensity = (isDark() ? 1.7 : 0.7) * k * f; bulbMat.emissiveIntensity = 3 * k * f; bulbHalo.material.opacity = (isDark() ? 0.55 : 0.2) * k * f;
  }
  // micro sur son bras court
  function micro() {
    var g = new THREE.Group(), black = mat(0x121214, 0.75), met = mat(0x2a2c31, 0.4, 0.4);
    cyl(0.045, 0.048, 0.012, met, 0, 0.006, 0, g); limb([0, 0.01, 0], [0, 0.09, 0], 0.006, met, g);
    var b = cyl(0.03, 0.03, 0.13, black, 0.01, 0.115, 0.01, g); b.rotation.set(Math.PI / 2 - 0.35, 0, -0.5);
    // voyant de niveau : il suit une voix imaginaire ; au clic, le micro envoie des ondes
    var bars = [], son = 0;
    for (var i = 0; i < 4; i++) { var l = box(0.006, 0.0015, 0.004, mat(0x103018, 0.4, 0, { emissive: i === 3 ? 0xff4a3d : 0x2fd06a, emissiveIntensity: 0 }), -0.012 + i * 0.008, 0.0128, 0.034, g); l.userData.keep = true; bars.push(l); }
    g.position.set(-0.97, T, -0.2); scene.add(g);
    var voix = waves(-0.93, T + 0.14, -0.13, 'z', 0.02, 0.09, 0.14, 0x9ad1a0);
    anim(g, 0.6, function (a, s) {
      var v = Math.max(son, 0.5 + 0.5 * Math.sin(s * 5) * Math.sin(s * 1.9)) * 4;
      bars.forEach(function (o, i) { o.material.emissiveIntensity = v > i + 0.4 ? 1.3 : 0.05; }); voix(son, s);
    });
    toy(g, 'Micro', 2200, function (k) { son = Math.sin(k * Math.PI); if (k >= 1) son = 0; });
  }
  // manette bleue
  function gamepad() {
    var g = new THREE.Group(), blue = mat(0x1c4fc4, 0.45), dark = mat(0x15171c, 0.5), sticks = [], jeu = 0;
    var body = ball(0.05, blue, 0, 0.022, 0, g); body.scale.set(1.25, 0.4, 0.75);
    [-1, 1].forEach(function (s) { var h = ball(0.026, blue, s * 0.052, 0.019, 0.032, g); h.scale.set(0.85, 0.7, 1.5); h.rotation.y = s * 0.35; });
    [[-0.036, -0.01], [0.018, 0.012]].forEach(function (p) {
      var st = new THREE.Group(); cyl(0.007, 0.005, 0.01, dark, 0, 0.005, 0, st); cyl(0.009, 0.009, 0.003, dark, 0, 0.011, 0, st);
      st.position.set(p[0], 0.038, p[1]); g.add(st); sticks.push(st);
    });
    box(0.018, 0.003, 0.006, dark, -0.018, 0.042, 0.012, g); box(0.006, 0.003, 0.018, dark, -0.018, 0.042, 0.012, g);
    [[0.036, -0.018], [0.036, -0.002], [0.028, -0.01], [0.044, -0.01]].forEach(function (p) { cyl(0.0035, 0.0035, 0.004, dark, p[0], 0.041, p[1], g); });
    var home = box(0.007, 0.002, 0.007, mat(0xffffff, 0.3, 0, { emissive: 0x7aa2ff, emissiveIntensity: 0.6 }), 0, 0.0425, -0.014, g); home.userData.keep = true;
    g.position.set(-0.36, T, 0.24); g.rotation.y = 0.3; scene.add(g);
    // les sticks bougent comme en pleine partie ; au clic, elle vibre
    anim(g, 0.35, function (a, s) {
      var f = Math.max(a, jeu);
      sticks.forEach(function (o, i) { o.rotation.x = f * 0.4 * Math.sin(s * (2.1 + i) + i); o.rotation.z = f * 0.4 * Math.sin(s * (1.7 + i * 0.8)); });
      home.material.emissiveIntensity = 0.5 + 0.4 * Math.sin(s * 2) + jeu;
    });
    toy(g, 'Manette', 900, function (k) { jeu = 1 - k; g.rotation.y = 0.3 + shake(k, 70) * 0.06; g.position.x = -0.36 + shake(k, 95) * 0.004; }).tap = tapManette;
  }
  // mur bleu : mes deux vrais badges Claude Academy (assets/certificats.js) et mon prix (dessin original)
  function posters() {
    var F = '"Barlow Semi Condensed", Arial, sans-serif', g = new THREE.Group(), list = [];
    function txt(c, s, x, y, px, w) { c.font = (w || 600) + ' ' + px + 'px ' + F; c.fillText(s, x, y); }
    function add(w, h, y, r, color) {
      var geo = new THREE.ShapeGeometry(rrShape(w, h, r), 8), q = geo.attributes.position, uv = geo.attributes.uv;
      for (var i = 0; i < q.count; i++) uv.setXY(i, 0.5 + q.getX(i) / w * 0.995, 0.5 + q.getY(i) / h * 0.995);
      geo.translate(0, -h / 2 + 0.014, 0);                                     // il pend à sa punaise
      var p = new THREE.Group(), m = put(new THREE.Mesh(geo, mat(color, 0.9)), 0, 0, 0, p);
      m.userData.keep = true;
      ball(0.006, mat(0xf4f1e8, 0.4), 0, 0, 0.004, p);
      p.position.set(0, y, 0.004 + list.length * 0.001); g.add(p); list.push(p);
      return m;
    }
    function image(m, tex) { m.material.dispose(); m.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 }); }
    var badges = [add(0.42, 0.286, 0.4, 0.011, 0xd97757), add(0.42, 0.286, 0.094, 0.011, 0xd97757)];
    image(add(0.42, 0.18, -0.212, 0.002, 0xa61b12), canvasTex(1102, 472, function (c, w, h) {
      c.fillStyle = '#a61b12'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffffff';
      txt(c, '3', 50, 372, 430); txt(c, 'e', 250, 170, 130); txt(c, 'prix', 245, 372, 130);
      c.fillRect(505, 70, 4, h - 140);
      txt(c, 'Olympiades des', 550, 135, 82); txt(c, "Sciences de l'Ingénieur", 550, 215, 53);
      txt(c, 'Académie de Versailles', 550, 310, 50, 400); txt(c, 'Domostore · mai 2025', 550, 375, 50, 400);
    }));
    g.position.set(-1.295, 1.34, 0.1); g.rotation.y = Math.PI / 2; scene.add(g);
    g.userData.mur = true; tag(g, 'Formations et prix', '#certifs');
    loadModel('CERTIFICATS', 'certificats.js?v=1', function () {
      window.CERTIFICATS.forEach(function (src, i) {
        var img = new Image();
        img.onload = function () {
          var tex = new THREE.Texture(img); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8; tex.needsUpdate = true;
          image(badges[i], tex); render();
        };
        img.src = src;
      });
    });
    anim(g, 0, function (a, s) { list.forEach(function (p, i) { p.rotation.z = a * 0.02 * Math.sin(s * 2 + i * 1.7); }); });
  }
  function metaGlasses() {
    var g = new THREE.Group(), black = mat(0x0c0c0e, 0.3), acrylic = mat(0xd8dbe0, 0.25, 0.1, { transparent: true, opacity: 0.6 });
    cyl(0.035, 0.038, 0.008, acrylic, 0, 0.004, 0, g);
    cyl(0.005, 0.005, 0.075, acrylic, 0, 0.045, 0, g);
    var f = new THREE.Group();
    [-0.03, 0.03].forEach(function (sx) {
      var shape = rrShape(0.052, 0.038, 0.012); shape.holes.push(rrShape(0.043, 0.029, 0.008, THREE.Path));
      var ring = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false, curveSegments: 6 }), black);
      ring.position.set(sx, 0, -0.003); f.add(ring);
      var lens = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(0.043, 0.029, 0.008)), mat(0x2b3040, 0.2, 0.2, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      lens.position.set(sx, 0, 0); f.add(lens);
      limb([sx * 1.85, 0.01, 0], [sx * 1.85, 0.008, -0.1], 0.0025, black, f);
    });
    box(0.012, 0.005, 0.005, black, 0, 0.008, 0, f);
    f.position.set(0, 0.115, 0.0); g.add(f);
    var led = ball(0.0022, mat(0xffffff, 0.3, 0, { emissive: 0xffffff, emissiveIntensity: 0 }), 0.054, 0.012, 0.0045, f); led.userData.keep = true;
    g.position.set(-0.6, T, 0.05); g.rotation.y = 0.2; scene.add(g);
    anim(g, 0.5, function (a, s) { led.material.emissiveIntensity = s % 3 < 0.25 ? 1.5 : 0; f.position.y = 0.115 + a * 0.002 * Math.sin(s * 1.5); });
    hitZone(g, 0.13, 0.05, 0.03, 0.115, 0);
    toy(g, 'Lunettes connectées', 1000, function (k) { f.rotation.y = (1 - Math.pow(1 - k, 3)) * Math.PI * 2; if (k >= 1) f.rotation.y = 0; });
  }
  // téléphone sur son socle : contact
  function smartphone() {
    var g = new THREE.Group(), p = new THREE.Group(), black = mat(0x101216, 0.35, 0.3);
    slab(0.085, 0.075, 0.012, 0.012, mat(0xc99a63, 0.7), 0, 0.006, 0.004, g);
    rbox(0.098, 0.2, 0.011, 0.014, black, 0, 0.1, 0, p);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.188), screenMat(phoneTex())), 0, 0.1, 0.0062, p);
    p.position.set(0, 0.01, 0.012); p.rotation.x = -0.2; g.add(p);
    g.position.set(-0.88, T, 0.22); g.rotation.y = 0.22; scene.add(g); tag(g, 'Contact et réseaux', '#contact');
    var old = '';
    anim(g, 0.5, function (a, s) {
      var c = s % 7, on = c < 5 ? Math.min(1, c / 0.35) : Math.max(0, 1 - (c - 5) / 0.35), d = new Date();
      var h = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), key = h + on.toFixed(2);
      if (key !== old) { old = key; phone.draw(h, on); phone.tex.needsUpdate = true; }
      p.rotation.z = c < 0.5 ? Math.sin(s * 70) * 0.018 * a : 0;                 // vibration
    });
  }
  function jinxGrenade() {
    var g = new THREE.Group(), teal = mat(0x38b6e0, 0.35, 0.25), pink = mat(0xf050a0, 0.4), white = mat(0xffffff, 0.5);
    ball(0.035, teal, 0, 0.037, 0, g);
    cyl(0.0372, 0.0372, 0.005, pink, 0, 0.058, 0, g);
    box(0.044, 0.009, 0.004, mat(0x142030, 0.5), 0, 0.03, 0.033, g);
    for (var i = 0; i < 6; i++) {
      var up = new THREE.Mesh(new THREE.ConeGeometry(0.0033, 0.008, 6), white); up.position.set(-0.018 + i * 0.0072, 0.0335, 0.0345); up.rotation.x = Math.PI; g.add(up);
      var dn = new THREE.Mesh(new THREE.ConeGeometry(0.0033, 0.008, 6), white); dn.position.set(-0.018 + i * 0.0072, 0.0265, 0.0345); g.add(dn);
    }
    [-0.014, 0.014].forEach(function (x) {
      ball(0.007, white, x, 0.05, 0.03, g);
      ball(0.0035, mat(0xff4fa8, 0.3), x, 0.05, 0.036, g);
    });
    var fin = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.02, 4), pink); fin.position.set(0, 0.08, -0.006); g.add(fin);
    cyl(0.005, 0.005, 0.01, mat(0x4a4f58, 0.4, 0.6), 0, 0.077, 0.01, g);
    g.position.set(0.8, T + 0.25, -0.15); g.scale.setScalar(1.2); scene.add(g); grenade = g;   // sur l'alimentation de labo
    // au clic : elle tremble, saute, et lâche un nuage de peinture rose et bleue
    var paint = [], rd = rng(17), y0 = T + 0.25;
    for (var n = 0; n < 26; n++) {
      var an = rd() * 6.283, sp = 0.08 + rd() * 0.16;
      var b = ghost(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: n % 2 ? 0xf54fb8 : 0x35dfe8, transparent: true, opacity: 0, depthWrite: false })));
      b.visible = false; paint.push([b, Math.cos(an) * sp, 0.05 + rd() * 0.16, Math.abs(Math.sin(an)) * sp, 0.012 + rd() * 0.018]);
    }
    toy(g, 'Grenade de Jinx, modèle de jacques_3D', 1900, function (k) {
      var a = Math.min(1, k / 0.35), c = Math.max(0, (k - 0.35) / 0.65), saut = Math.min(1, c * 2.4);
      g.position.x = 0.8 + (k < 0.35 ? Math.sin(k * 260) * 0.004 * a : 0); g.position.y = y0 + 0.07 * Math.sin(saut * Math.PI);
      paint.forEach(function (p) {
        var e = 1 - Math.pow(1 - c, 3), m = p[0]; m.visible = c > 0 && c < 1;
        m.position.set(0.8 + p[1] * e, y0 + 0.1 + p[2] * e - 0.05 * c * c, -0.12 + p[3] * e); m.scale.setScalar(p[4] * (0.3 + e)); m.material.opacity = 0.85 * (1 - c);
      });
    });
    // vrai modèle, avec sa texture (graffitis)
    loadModel('JINX_GRENADE', 'jinx-grenade.js?v=2', function () {
      if (!window.JINX_GRENADE || !scene) return;
      var d = window.JINX_GRENADE, q = decode(d.p, Int16Array), v = new Float32Array(q.length), geo = new THREE.BufferGeometry(), img = new Image();
      for (var i = 0; i < q.length; i++) v[i] = q[i] * 1e-5;
      geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(decode(d.n, Int8Array), 3, true));
      geo.setAttribute('uv', new THREE.BufferAttribute(decode(d.u, Uint16Array), 2, true));
      var idx = decode(d.i, Uint16Array), cut = idx.length - d.e * 3;
      geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.addGroup(0, cut, 0); geo.addGroup(cut, d.e * 3, 1);
      img.onload = function () {
        if (!scene) return;
        var tex = new THREE.Texture(img); tex.flipY = false; tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4; tex.needsUpdate = true;
        var m = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2 }), mat(0x1c7f92, 0.3, 0, { emissive: 0x2fe0f5, emissiveIntensity: 0.8 })]);
        m.castShadow = m.receiveShadow = true;
        while (g.children.length) g.remove(g.children[0]);
        g.add(m); render();
      };
      img.src = d.t;
    });
  }
  function jinxPopSimple(g0) {
    var g = g0, blue = mat(0x59c8f0, 0.45), black = mat(0x16161c, 0.5), skin = mat(0xf1d9cc, 0.55), pink = mat(0xe84a9c, 0.4);
    slab(0.05, 0.05, 0.006, 0.006, black, 0, 0.003, 0, g);
    rbox(0.009, 0.03, 0.009, 0.003, black, -0.009, 0.021, 0, g); rbox(0.009, 0.03, 0.009, 0.003, black, 0.009, 0.021, 0, g);
    rbox(0.03, 0.026, 0.018, 0.006, black, 0, 0.049, 0, g);
    box(0.031, 0.005, 0.019, pink, 0, 0.049, 0, g);
    var head = ball(0.029, skin, 0, 0.092, 0, g); head.scale.set(1, 0.92, 0.88);
    [-0.0115, 0.0115].forEach(function (x) {
      var e = ball(0.0075, mat(0x111114, 0.3), x, 0.092, 0.023, g); e.scale.set(1, 1.2, 0.4);
      ball(0.0035, mat(0xff4fa8, 0.3, 0, { emissive: 0xff4fa8, emissiveIntensity: 0.4 }), x, 0.092, 0.0265, g);
    });
    var cap = new THREE.Mesh(new THREE.SphereGeometry(0.0305, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), blue); cap.position.set(0, 0.1, -0.001); g.add(cap);
    [-1, 1].forEach(function (s) {
      var c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.027 * s, 0.098, 0), new THREE.Vector3(0.036 * s, 0.07, 0.004), new THREE.Vector3(0.034 * s, 0.04, 0.012), new THREE.Vector3(0.04 * s, 0.015, 0.008), new THREE.Vector3(0.036 * s, 0.006, 0.016)]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.0052, 8, false), blue));
    });
  }
  function decode(s, T) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); }
  // modèles lourds : un fichier chacun, chargé à la demande
  function loadModel(name, file, cb) {
    if (window[name]) { cb(); return; }
    var sc = document.createElement('script'); sc.src = 'assets/' + file; sc.onload = cb; sc.onerror = function () {}; document.head.appendChild(sc);
  }
  // vraies pièces 3D (STL convertis, taille réelle) : assets/maquettes.js, chargé à la demande
  function loadParts(cb) {
    if (window.MAQUETTES) { cb(); return; }
    var sc = document.createElement('script'); sc.src = 'assets/maquettes.js'; sc.onload = cb; sc.onerror = function () {}; document.head.appendChild(sc);
  }
  function part(name, color) {
    var d = window.MAQUETTES[name], q = decode(d.p, Int16Array), v = new Float32Array(q.length), geo = new THREE.BufferGeometry();
    for (var i = 0; i < q.length; i++) v[i] = q[i] * 1e-5;                      // 1/100 mm vers mètres
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3)); geo.setIndex(new THREE.BufferAttribute(decode(d.i, Uint16Array), 1));
    geo.translate(-d.d[0] / 2000, -d.d[1] / 2000, 0);
    geo = geo.toNonIndexed(); geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat(color, 0.6, 0.1));
  }
  function swapParts(group, build) {
    loadParts(function () {
      if (!window.MAQUETTES || !scene) return;
      while (group.children.length) group.remove(group.children[0]);
      group.scale.setScalar(1); group.userData.bs = 1;
      build(group);
      group.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      matieres(group); render();
    });
  }
  function ipodReal(g) {
    var f = part('ipodAvant', 0xd3d8de), b = part('ipodArriere', 0xb9bfc8);
    f.rotation.y = Math.PI; f.position.set(0, 0.0656, 0.0135); g.add(f);
    b.position.set(0, 0.0656, -0.0135); g.add(b);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.039), screenMat(podTex())), 0, 0.1, 0.0125, g);
    hitZone(g, 0.083, 0.131, 0.027, 0.0656, 0);
  }
  function sensorBoxReal(g) {
    // repère du fichier boite.py : millimètres depuis le coin intérieur avant gauche
    function at(w, d, h, x, y, z, m) { return box(w / 1000, h / 1000, d / 1000, m, (x + w / 2 - 71) / 1000, (z + h / 2 + 2.5) / 1000, (76 - y - d / 2) / 1000, g); }
    var shell = part('boite', 0x9298a1); shell.rotation.x = -Math.PI / 2; g.add(shell);
    var metal = mat(0xb9bec6, 0.3, 0.8), black = mat(0x16181d, 0.5);
    at(115, 60, 1.6, 2, 27, 6, black); at(28, 30, 2, 33.5, 48, 7.6, mat(0xaeb4bb, 0.3, 0.2));
    at(85, 56, 1.4, 3, 95, 5, mat(0x1d7a3f, 0.5)); at(21, 53, 16, 1, 97, 6.4, metal); at(15, 15, 2, 50, 115, 6.4, metal);
    at(45.5, 1.6, 20, 48.25, 9.5, 21, mat(0x2050a0, 0.5));
    [-13.12, 13.12].forEach(function (s) {
      var t = cyl(0.008, 0.008, 0.012, metal, s / 1000, 0.0335, 0.0785, g); t.rotation.x = Math.PI / 2;
      var n = cyl(0.0064, 0.0064, 0.001, black, s / 1000, 0.0335, 0.0847, g); n.rotation.x = Math.PI / 2;
    });
    [[0x1f9d8b, 0], [0x2a55c0, 0.003], [0x5a3fa0, 0.006], [0x9aa0a8, 0.009]].forEach(function (w) {
      cable([[-0.05 + w[1], 0.012, 0.03], [-0.055 + w[1], 0.055, 0.04], [-0.02 + w[1], 0.075, 0.05], [-0.005 + w[1], 0.036, 0.062]], 0.0011, mat(w[0], 0.6), g);
    });
    hitZone(g, 0.147, 0.06, 0.165, 0.03, 0);
  }
  // Pop Jinx : vrai modèle 3D (réduit), avec la version simple en attendant son chargement
  function jinxPop() {
    var holder = new THREE.Group();
    holder.position.set(-0.78, T, -0.02); scene.add(holder);
    holder.userData.label = 'Pop Jinx'; holder.userData.spin = true; pop = holder;
    holder.position.y = T;
    jinxPopSimple(holder);
    loadModel('POP_JINX', 'pop-jinx.js?v=2', function () {
      if (!window.POP_JINX || !scene) return;
      var d = window.POP_JINX, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(decode(d.p, Float32Array), 3));
      geo.setIndex(new THREE.BufferAttribute(decode(d.i, Uint16Array), 1));
      geo.computeVertexNormals(); geo = geo.toNonIndexed();                    // reflets lisses, mais couleurs nettes
      var f = decode(d.f, Uint8Array), pal = d.c.map(function (h) { return new THREE.Color(h).convertSRGBToLinear(); }), col = new Float32Array(f.length * 9);
      for (var i = 0; i < f.length; i++) for (var j = 0; j < 3; j++) pal[f[i]].toArray(col, i * 9 + j * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      var k = 0.12 / 1.735, mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
      mesh.scale.setScalar(k); mesh.position.set(0.005 * k, 0.827 * k + 0.004, 0.016 * k);
      mesh.castShadow = true; mesh.receiveShadow = true;
      var base = cyl(0.045, 0.045, 0.004, mat(0x16161c, 0.5), 0, 0.002, 0, null, 32); base.castShadow = base.receiveShadow = true;
      while (holder.children.length) holder.remove(holder.children[0]);
      holder.add(base); holder.add(mesh); holder.rotation.y = 0.45;
      render();
    });
  }

  /* ---------- étagère avec les modèles de projets (d'après les photos du site) ---------- */
  var boisTable;
  function shelf() {
    var wood = boisTable, Y = 1.55, base = Y + 0.0125;
    slab(1.3, 0.2, 0.025, 0.006, wood, -0.25, Y, -0.35, scene);
    box(0.02, 0.07, 0.15, mat(0x2a2d33, 0.5, 0.4), -0.8, Y - 0.045, -0.36, scene);
    box(0.02, 0.07, 0.15, mat(0x2a2d33, 0.5, 0.4), 0.3, Y - 0.045, -0.36, scene);
    var white = mat(0xf2f2f0, 0.5), black = mat(0x16181d, 0.5), metal = mat(0xb9bec6, 0.3, 0.8);

    // oscillo bot : corps blanc arrondi, Arduino Mega, batterie, LED rouges, écran LCD sur support gris
    var bot = new THREE.Group();
    slab(0.11, 0.13, 0.03, 0.03, white, 0, 0.015, 0, bot);
    slab(0.085, 0.09, 0.004, 0.006, black, 0, 0.032, -0.005, bot);
    slab(0.07, 0.034, 0.004, 0.002, mat(0x0b7d8a, 0.5), 0.004, 0.036, -0.012, bot);
    box(0.014, 0.004, 0.006, black, -0.012, 0.0405, -0.012, bot); box(0.02, 0.004, 0.012, mat(0x9aa0a8, 0.4, 0.6), 0.02, 0.0405, -0.012, bot);
    box(0.034, 0.024, 0.026, mat(0x15181c, 0.6), -0.02, 0.046, 0.024, bot);
    var leds = [];
    for (var l = 0; l < 6; l++) leds.push(cyl(0.003, 0.003, 0.008, mat(0xd33a30, 0.3, 0, { emissive: 0xff2a1a, emissiveIntensity: 0.2 }), -0.06, 0.03, -0.045 + l * 0.015, bot));
    leds.forEach(function (o) { o.userData.keep = true; });
    box(0.03, 0.02, 0.016, mat(0x9aa0a8, 0.5), 0.038, 0.04, 0.05, bot);
    slab(0.04, 0.016, 0.004, 0.002, mat(0x2f9a5a, 0.5), 0.045, 0.048, 0.066, bot);
    var wL = cyl(0.014, 0.014, 0.012, white, -0.058, 0.014, -0.02, bot), wR = cyl(0.014, 0.014, 0.012, white, 0.058, 0.014, -0.02, bot);
    wL.rotation.z = wR.rotation.z = Math.PI / 2;
    bot.position.set(-0.72, base, -0.35); bot.scale.setScalar(1.4); scene.add(bot); tag(bot, "L'oscillo bot", '#p-cachan');
    // il cherche sa ligne : chenillard sur les LED et petites corrections
    anim(bot, 0.15, function (a, s) {
      var n = Math.floor(s * 9) % 10; if (n > 5) n = 10 - n;
      leds.forEach(function (o, i) { o.material.emissiveIntensity = i === n ? 1.6 : 0.15; });
      bot.rotation.y = a * 0.3 * Math.sin(s * 1.6);
    });

    // iPod OK Computer Edition : boîtier rectangulaire, écran couleur, 6 boutons
    var ipod = new THREE.Group();
    rbox(0.062, 0.1, 0.012, 0.006, mat(0xdde0e5, 0.35, 0.4), 0, 0.05, 0, ipod);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.036), screenMat(podTex())), 0, 0.072, 0.0062, ipod);
    for (var b = 0; b < 6; b++) { var bt = cyl(0.0058, 0.0058, 0.002, mat(0x2a2d33, 0.5), -0.015 + (b % 3) * 0.015, 0.03 - Math.floor(b / 3) * 0.015, 0.0065, ipod); bt.rotation.x = Math.PI / 2; }
    ipod.position.set(-0.54, base, -0.35); ipod.rotation.y = 0.15; ipod.scale.setScalar(1.4); scene.add(ipod); tag(ipod, 'iPod OK Computer Edition', '#p-ipod'); swapParts(ipod, ipodReal);
    var podLast = 0;
    anim(ipod, 0, function (a, s) { if (s - podLast > 0.09 || s < podLast) { podLast = s; podLive.draw(s); podLive.tex.needsUpdate = true; } ipod.rotation.y = 0.15 + a * 0.25 * Math.sin(s * 0.9); });

    // Domostore : volet roulant qui se ferme selon la luminosité
    var shut = new THREE.Group(), frameM = mat(0x30343b, 0.5), slat = mat(0xcfd3d8, 0.5);
    box(0.11, 0.02, 0.034, frameM, 0, 0.11, 0, shut);
    box(0.008, 0.1, 0.03, frameM, -0.051, 0.055, 0, shut); box(0.008, 0.1, 0.03, frameM, 0.051, 0.055, 0, shut);
    box(0.1, 0.006, 0.03, frameM, 0, 0.003, 0, shut);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.094, 0.09), mat(0xbfe3f5, 0.2, 0, { transparent: true, opacity: 0.45, side: THREE.DoubleSide })), 0, 0.055, -0.004, shut);
    var slats = [];
    for (var s = 0; s < 9; s++) slats.push(box(0.094, 0.009, 0.012, slat, 0, 0.098 - s * 0.0062, 0.002, shut));
    box(0.018, 0.012, 0.006, mat(0x1d6b3a, 0.5), 0.058, 0.02, 0.014, shut);
    shut.position.set(-0.36, base, -0.35); shut.scale.setScalar(1.4); scene.add(shut); tag(shut, 'Domostore', '#p-domostore');
    anim(shut, 0, function (a, s, t) { var c = 0.5 + a * 0.5 * Math.sin(t * 1.1); slats.forEach(function (o, i) { o.position.y = 0.098 - i * (0.002 + 0.0085 * c); }); });

    // thermomètre : plaque d'essai bleue, 3 bornes, afficheur à 2 chiffres
    var thermo = new THREE.Group(), blue = mat(0x2a3a9a, 0.5);
    rbox(0.1, 0.15, 0.008, 0.005, blue, 0, 0.075, 0, thermo);
    box(0.085, 0.1, 0.003, mat(0xf2f2ee, 0.6), 0, 0.07, 0.0055, thermo);
    [[-0.03, 0x111111], [0, 0xd33a30], [0.03, 0x2fb36a]].forEach(function (p) { var po = cyl(0.0055, 0.0055, 0.008, mat(p[1], 0.4, 0.3), p[0], 0.135, 0.008, thermo); po.rotation.x = Math.PI / 2; });
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.032), mat(0xffffff, 0.5, 0, { map: segTex() })), -0.022, 0.035, 0.0075, thermo);
    box(0.012, 0.032, 0.004, black, 0.012, 0.075, 0.0075, thermo); box(0.012, 0.022, 0.004, black, 0.012, 0.045, 0.0075, thermo); box(0.01, 0.04, 0.004, black, 0.03, 0.06, 0.0075, thermo);
    [[0xd33a30, -0.03, 0.06], [0xf2c230, 0.0, 0.052], [0xf08a2a, 0.022, 0.092], [0x2a6fd0, -0.012, 0.085], [0x2fb36a, 0.035, 0.03]].forEach(function (w) { box(0.026, 0.002, 0.002, mat(w[0], 0.6), w[1], w[2], 0.0085, thermo).rotation.z = 0.5; });
    thermo.position.set(-0.17, base, -0.35); thermo.rotation.x = -0.2; thermo.scale.setScalar(1.4); scene.add(thermo); tag(thermo, 'Thermomètre numérique', '#p-thermo');
    var deg = 21;
    anim(thermo, 0, function (a, s) { var v = Math.round(21 + 4 * Math.sin(s * 0.45)); if (v !== deg) { deg = v; seg.draw(v); seg.tex.needsUpdate = true; } });

    // Escape Race : le vrai robot, d'après les photos de la finale. Une bouteille bleue, 2 roues à l'arrière, une roulette à l'avant
    var esc = new THREE.Group(), corps = new THREE.Group(), roues = [], bleu = mat(0x1f5c94, 0.17, 0.1, { side: THREE.DoubleSide });
    esc.add(corps); corps.position.y = 0.031; corps.rotation.x = 0.035;
    // la bouteille, couchée le long de z : rayon selon la position (fond strié, taille, avant froissé, goulot)
    var BL = 0.122, rayonB = function (t) {
      var z = t * BL, r = z < 0.004 ? 0.0135 + 0.0045 * Math.sqrt(z / 0.004) : z < 0.026 ? 0.018 : z < 0.066 ? 0.0168 : z < 0.076 ? 0.0168 + 0.003 * (z - 0.066) / 0.01 : z < 0.094 ? 0.0198 : 0.0198 - 0.0122 * Math.pow((z - 0.094) / 0.028, 1.35);
      return r - (z > 0.004 && z < 0.072 ? 0.0009 * Math.pow(Math.abs(Math.sin(z * Math.PI / 0.0062)), 6) : 0);
    };
    (function () {
      var nz = petit ? 90 : 170, na = petit ? 40 : 72, pos = [], idx = [], i, j;
      for (i = 0; i <= nz; i++) for (j = 0; j <= na; j++) {
        var t = i / nz, an = (j % na) / na * Math.PI * 2, r = rayonB(t), f = Math.max(0, Math.min(1, (t - 0.55) / 0.1)) * Math.min(1, (1 - t) / 0.12);
        r += f * 0.0042 * (bruit(Math.cos(an) * 2.2 + 9 + t * 5, Math.sin(an) * 2.2 + 9 + t * 11) - 0.55) + f * 0.0016 * (bruit(Math.cos(an) * 6 + 30, Math.sin(an) * 6 + 30 + t * 34) - 0.5);
        pos.push(Math.sin(an) * r, Math.cos(an) * r, t * BL - 0.058);
      }
      for (i = 0; i < nz; i++) for (j = 0; j < na; j++) {
        var z = (i + 0.5) / nz * BL, d = Math.min(j + 0.5, na - j - 0.5) / na * 360;
        if (z > 0.03 && z < 0.069 && d < 48) continue;                          // ouverture découpée sur le dessus
        var p = i * (na + 1) + j; idx.push(p, p + na + 1, p + 1, p + 1, p + na + 1, p + na + 2);
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      corps.add(new THREE.Mesh(g, bleu));
    })();
    var fond = cyl(0.0136, 0.0136, 0.001, bleu, 0, 0, -0.0578, corps); fond.rotation.x = Math.PI / 2;
    var ruban = cyl(0.0085, 0.0098, 0.008, mat(0xd8c7a0, 0.85), 0, 0, 0.0635, corps); ruban.rotation.x = Math.PI / 2;
    var bouchon = cyl(0.0074, 0.0078, 0.009, mat(0x1b2f8f, 0.45), 0, 0, 0.0715, corps); bouchon.rotation.x = Math.PI / 2;
    // dans l'ouverture : la carte Arduino, un boîtier et les fils
    box(0.021, 0.0015, 0.036, mat(0x0f6a72, 0.5), 0, 0.006, -0.009, corps); box(0.009, 0.006, 0.011, black, -0.004, 0.0125, 0.0, corps); box(0.008, 0.008, 0.009, white, 0.004, 0.0115, 0.0075, corps); box(0.003, 0.004, 0.022, black, 0.008, 0.0085, -0.01, corps);
    [[0xc8402e, 0.004, 0.026], [0xd97a3a, 0.0, 0.0285], [0xc8402e, -0.005, 0.025], [0xefe9dc, 0.007, 0.0235]].forEach(function (f, i) {
      cable([[f[1], 0.008, -0.022], [f[1] + 0.002, f[2] - 0.004, -0.016], [f[1] - 0.001, f[2], -0.004 + i * 0.002], [f[1] * 0.6, 0.0215, 0.012], [f[1] * 0.4, 0.013, 0.017]], 0.0006, mat(f[0], 0.5), corps);
    });
    // capteur à ultrasons : une petite carte et ses deux « yeux »
    function yeux(parent, r, e) {
      box(e * 2 + r * 2 + 0.002, r * 2 + 0.002, 0.0012, mat(0x20303c, 0.5), 0, 0, 0, parent);
      [-e, e].forEach(function (x) { var o = cyl(r, r, 0.0075, metal, x, 0, 0.0042, parent); o.rotation.x = Math.PI / 2; var n = cyl(r * 0.74, r * 0.74, 0.0006, black, x, 0, 0.0081, parent); n.rotation.x = Math.PI / 2; });
    }
    var avant = new THREE.Group(); avant.position.set(0, 0.0128, 0.0535); avant.rotation.x = -0.12; corps.add(avant); yeux(avant, 0.0043, 0.0062);
    var cote = new THREE.Group(); cote.position.set(0.0128, 0.0055, -0.0065); cote.rotation.y = Math.PI / 2; corps.add(cote); yeux(cote, 0.0043, 0.0062);
    box(0.002, 0.0065, 0.01, black, 0.0172, 0.0055, -0.04, corps);                // interrupteur
    // renforts plats, percés, de chaque côté
    [-1, 1].forEach(function (c) { var m = mat(0xa9c9c6, 0.45); limb([c * 0.0178, -0.004, -0.03], [c * 0.0178, -0.0015, 0.006], 0.0007, m, corps); limb([c * 0.0178, -0.0072, -0.03], [c * 0.0178, -0.0065, 0.006], 0.0007, m, corps); for (var i = 0; i < 5; i++) limb([c * 0.0178, i % 2 ? -0.0068 : -0.0035, -0.03 + i * 0.0072], [c * 0.0178, i % 2 ? -0.0025 : -0.0068, -0.0228 + i * 0.0072], 0.0006, m, corps); });
    // roues percées à l'arrière, servomoteurs, et roulette noire à l'avant
    var jante = canvasTex(256, 256, function (g) {
      g.fillStyle = '#ece4d2'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#2a2622';
      for (var y = -3; y <= 3; y++) for (var x = -3; x <= 3; x++) { if (Math.abs(x) + Math.abs(y) > 4 || (x + y) % 2 && Math.abs(x) + Math.abs(y) > 3) continue; g.beginPath(); g.arc(128 + x * 27, 128 + y * 27, x || y ? 6.5 : 8, 0, 7); g.fill(); }
    });
    [-1, 1].forEach(function (c) {
      var w = new THREE.Group(); w.position.set(c * 0.0215, 0.0135, -0.03); esc.add(w); roues.push(w);
      cyl(0.0135, 0.0135, 0.0055, black, 0, 0, 0, w).rotation.z = Math.PI / 2;
      var d = put(new THREE.Mesh(new THREE.CircleGeometry(0.0116, 40), mat(0xffffff, 0.6, 0, { map: jante })), c * 0.0029, 0, 0, w); d.rotation.y = c * Math.PI / 2;
      box(0.012, 0.011, 0.02, mat(0x23262c, 0.5), c * 0.011, 0.0135, -0.03, esc);
    });
    box(0.009, 0.006, 0.01, black, 0, 0.0085, 0.036, esc); ball(0.004, black, 0, 0.004, 0.037, esc);
    esc.position.set(0.012, base, -0.35); esc.rotation.y = -0.8; esc.scale.setScalar(1.3); scene.add(esc); tag(esc, 'Escape Race', '#p-escape'); hitZone(esc, 0.05, 0.05, 0.13, 0.025, 0.005);
    // il regarde à gauche, à droite, et ses roues tournent
    var roll = 0;
    anim(esc, 0, function (a, s) {
      roll += a * 0.22; roues.forEach(function (o) { o.rotation.x = roll; });
      esc.rotation.y = -0.8 + a * 0.3 * Math.sin(s * 1.4); esc.position.z = -0.35 + a * 0.01 * Math.sin(s * 2.8);
    });

    // mesure de distance par ultrasons : boîtier gris ouvert, Raspberry Pi, SleepyBee, capteur en façade
    var us = new THREE.Group(), pla = mat(0x8d939c, 0.55, 0.2);
    box(0.1, 0.003, 0.1, pla, 0, 0.0015, 0, us);
    box(0.1, 0.034, 0.003, pla, 0, 0.017, 0.0485, us); box(0.1, 0.034, 0.003, pla, 0, 0.017, -0.0485, us);
    box(0.003, 0.034, 0.1, pla, -0.0485, 0.017, 0, us); box(0.003, 0.034, 0.1, pla, 0.0485, 0.017, 0, us);
    box(0.056, 0.003, 0.036, mat(0x1d7a3f, 0.5), -0.014, 0.012, -0.026, us); box(0.014, 0.012, 0.03, metal, -0.036, 0.018, -0.026, us);
    box(0.074, 0.003, 0.036, black, 0, 0.012, 0.014, us); box(0.02, 0.002, 0.02, mat(0xaeb4bb, 0.3, 0.3), -0.008, 0.0145, 0.012, us);
    [-0.012, 0.014].forEach(function (x) { var t = cyl(0.0085, 0.0085, 0.014, metal, x, 0.019, 0.055, us); t.rotation.x = Math.PI / 2; var d = cyl(0.0065, 0.0065, 0.002, black, x, 0.019, 0.0615, us); d.rotation.x = Math.PI / 2; });
    [[0x1f9d8b, 0], [0x5a3fa0, 0.003], [0x9aa0a8, 0.006]].forEach(function (w) { cable([[-0.03 + w[1], 0.014, 0.014], [-0.034 + w[1], 0.05, 0.022], [-0.008 + w[1], 0.062, 0.034], [0.002 + w[1], 0.024, 0.044]], 0.0011, mat(w[0], 0.6), us); });
    us.position.set(0.17, base, -0.35); us.scale.setScalar(1.3); scene.add(us); tag(us, 'Mesure de distance par ultrasons', '#p-ultrason'); hitZone(us, 0.1, 0.045, 0.12, 0.022, 0); swapParts(us, sensorBoxReal);
    var sonar = waves(0.17, base + 0.0335, -0.262, 'z', 0.012, 0.07, 0.24, 0x5aa0ff);
    anim(us, 0, sonar);

    // BIP 2026 : bras orange qui porte un panneau solaire
    var arm = new THREE.Group(), org = mat(0xe8590c, 0.45);
    cyl(0.024, 0.03, 0.026, org, 0, 0.013, 0, arm);
    limb([0, 0.026, 0], [0.006, 0.07, 0], 0.01, org, arm); ball(0.0115, black, 0.006, 0.07, 0, arm);
    limb([0.006, 0.07, 0], [-0.004, 0.112, 0.004], 0.009, org, arm); ball(0.0105, black, -0.004, 0.112, 0.004, arm);
    var head = new THREE.Group();
    box(0.05, 0.005, 0.05, white, 0, 0, 0, head); box(0.042, 0.003, 0.042, mat(0x24348a, 0.25, 0.3), 0, 0.006, 0, head);
    head.position.set(-0.004, 0.128, 0.008); head.rotation.set(0.7, 0, 0.25); arm.add(head);
    arm.position.set(0.335, base, -0.35); arm.scale.setScalar(1.25); scene.add(arm); tag(arm, 'Suiveur solaire et onduleur', '#p-bip'); hitZone(arm, 0.06, 0.15, 0.06, 0.075, 0);
    // le bras suit une lumière imaginaire
    anim(arm, 0.4, function (a, s) { arm.rotation.y = a * 0.75 * Math.sin(s * 0.8); head.rotation.x = 0.7 + a * 0.3 * Math.sin(s * 1.3); head.rotation.z = 0.25 + a * 0.2 * Math.sin(s * 0.8 + 1); });
  }

  function target() {
    var g = new THREE.Group();
    var boss = cyl(0.225, 0.225, 0.03, mat(0xd6b98c, 0.9), 0, 0, 0, g, 72); boss.rotation.x = Math.PI / 2;
    var face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 72), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.9 }));
    face.position.z = 0.0155; g.add(face);
    g.position.set(0.85, 1.55, -0.435); scene.add(g); tag(g, "Tir à l'arc", '#experience');
    // trois flèches se plantent dans le jaune
    var arrows = [[0.012, 0.016, 0xf2c230], [-0.026, -0.008, 0xf2c230], [0.02, -0.03, 0xf2c230]].map(function (p) {
      var f = new THREE.Group(), carbon = mat(0x16181d, 0.4, 0.2), fl = mat(0x2a6fd0, 0.6);
      var parts = [limb([0, 0, 0], [0, 0, 0.3], 0.0026, carbon), limb([0, 0, 0.3], [0, 0, 0.31], 0.0032, mat(p[2], 0.4))];
      for (var i = 0; i < 3; i++) { var v = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.016, 0.045), fl); v.position.set(-Math.sin(i * 2.094) * 0.009, Math.cos(i * 2.094) * 0.009, 0.265); v.rotation.z = i * 2.094; parts.push(v); }
      parts.forEach(function (o) { ghost(o, f); });
      f.position.set(0.85 + p[0], 1.55 + p[1], -0.425); f.visible = false; scene.add(f);
      return f;
    });
    anim(g, 0, function (a, s, t) {
      arrows.forEach(function (f, i) {
        var u = t - 0.9 - i * 0.65; f.visible = a > 0.25 && u > 0; if (!f.visible) return;
        var k = Math.min(1, u / 0.16), v = u - 0.16;
        f.position.z = -0.425 + (1 - k) * 1.1;
        f.rotation.x = v > 0 ? Math.sin(v * 55) * 0.05 * Math.exp(-v * 6) : 0;
      });
    });
  }

  // drapeau du Canada (échange 2027)
  function canadaFlag() {
    var tex = canvasTex(512, 256, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d52b1e'; g.fillRect(0, 0, w / 4, h); g.fillRect(w * 3 / 4, 0, w / 4, h);
      // feuille d'érable : moitié droite, recopiée en miroir
      var half = [[0, -100], [18, -64], [38, -74], [30, -22], [56, -48], [64, -30], [92, -36], [80, 4], [94, 14], [46, 52], [52, 70], [6, 62], [7, 100]];
      g.beginPath(); g.moveTo(256, 128 + half[0][1]);
      half.forEach(function (p) { g.lineTo(256 + p[0], 128 + p[1]); });
      half.slice().reverse().forEach(function (p) { g.lineTo(256 - p[0], 128 + p[1]); });
      g.fill();
    });
    var g = new THREE.Group(), geo = new THREE.PlaneGeometry(0.3, 0.15, 24, 1);
    put(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), 0, 0, 0, g);
    g.position.set(-1.08, 1.32, -0.44); scene.add(g); tag(g, 'Échange au Canada', '#canada');
    // le drapeau ondule, fixé à gauche
    anim(g, 0.45, function (a, s) {
      var p = geo.attributes.position;
      for (var i = 0; i < p.count; i++) { var k = (p.getX(i) + 0.15) / 0.3; p.setZ(i, 0.016 * a * k * (1 + Math.sin(k * 8 - s * 3.2))); }
      p.needsUpdate = true; geo.computeVertexNormals();
    });
  }
  // médaille du tir à l'arc, accrochée à côté de la cible
  function medal() {
    var g = new THREE.Group(), gold = mat(0xe0b33c, 0.35, 0.7);
    var ruban = [limb([-0.004, 0.124, 0.001], [-0.009, 0.018, 0.001], 0.0075, mat(0x1d4ed8, 0.8), g),
    limb([0.004, 0.124, 0.003], [0.009, 0.018, 0.003], 0.0075, mat(0xd52b1e, 0.8), g)];
    ruban.forEach(function (o) { o.scale.z = 0.12; o.userData.matiere = 'tissu'; });                       // ruban plat en tissu
    var d = cyl(0.042, 0.042, 0.008, gold, 0, -0.02, 0, g, 40); d.rotation.x = Math.PI / 2;
    put(new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0025, 8, 40), gold), 0, -0.02, 0.005, g);
    ball(0.005, gold, 0, 0.125, 0, g);
    g.position.set(0.51, 1.55, -0.435); scene.add(g); tag(g, "Champion des Yvelines (tir à l'arc)", '#medaille');
    // elle se balance autour de son clou
    anim(g, 0.25, function (a, s) { var r = a * 0.16 * Math.sin(s * 2.4); g.rotation.z = r; g.position.x = 0.51 + 0.125 * Math.sin(r); });
  }

  /* ---------- matières : un grain très fin, visible quand on s'approche ----------
     plastique (grainé), métal (brossé), tissu (tissé), papier (fibres). Calculé par la carte graphique, sans image à charger. */
  var GRAINS = {
    plastique: ['gBruit(q * 1500.0)', '1500.0', 0.00005, 0.16, 0.05],
    metal: ['gBruit(q * vec3(90.0, 2600.0, 2600.0))', '1500.0', 0.00002, 0.3, 0.06],
    tissu: ['0.5 + 0.5 * sin(q.x * 3600.0) * sin(q.y * 3600.0) * 0.8 + 0.2 * (gBruit(q * 700.0) - 0.5)', '1100.0', 0.00022, 0.1, 0.45],
    papier: ['gBruit(q * 420.0) * 0.6 + gBruit(q * 1300.0) * 0.4', '900.0', 0.00006, 0.12, 0.07]
  };
  function grain(m, nom) {
    if (!m || !m.isMeshStandardMaterial || m.bumpMap || m.transparent || m.userData.grain) return;
    var G = GRAINS[nom] || GRAINS[m.metalness >= 0.4 ? 'metal' : 'plastique']; m.userData.grain = true;
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position * length(modelMatrix[0].xyz);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGrain;\nfloat gHasard(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
        'float gBruit(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(gHasard(i), gHasard(i + vec3(1,0,0)), f.x), mix(gHasard(i + vec3(0,1,0)), gHasard(i + vec3(1,1,0)), f.x), f.y), mix(mix(gHasard(i + vec3(0,0,1)), gHasard(i + vec3(1,0,1)), f.x), mix(gHasard(i + vec3(0,1,1)), gHasard(i + vec3(1,1,1)), f.x), f.y), f.z); }')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 q = vGrain; float gLoin = clamp(1.4 - length(fwidth(q)) * ' + G[1] + ', 0.0, 1.0); float gVal = gLoin > 0.0 ? mix(0.5, ' + G[0] + ', gLoin) : 0.5;\ndiffuseColor.rgb *= 1.0 + (gVal - 0.5) * ' + G[4].toFixed(3) + ';')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (gVal - 0.5) * ' + G[3].toFixed(3) + ', 0.06, 1.0);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (gLoin > 0.0) { vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), r1 = cross(gy, normal), r2 = cross(normal, gx); float gd = dot(gx, r1) * faceDirection; float gh = gVal * ' + G[2].toFixed(6) + '; normal = normalize(abs(gd) * normal - sign(gd) * (dFdx(gh) * r1 + dFdy(gh) * r2)); }');
    };
    m.customProgramCacheKey = function () { return 'grain-' + G[0]; };
    m.needsUpdate = true;
  }
  function matieres(racine) {
    if (petit) return;                                                          // téléphone : grain invisible à cette taille, ouverture plus rapide
    racine.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.userData.ghost) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { grain(m, o.userData.matiere || (m && m.map ? 'papier' : null)); });
    });
  }

  /* ---------- ombres de contact : plus sombre là où un objet touche la table, et dans les coins ---------- */
  function tache() {
    return canvasTex(128, 128, function (g, w) {
      var im = g.createImageData(w, w), n = 0;
      for (var y = 0; y < w; y++) for (var x = 0; x < w; x++, n += 4) {
        var a = Math.max(0, Math.abs(x / 63.5 - 1) - 0.55) / 0.45, b = Math.max(0, Math.abs(y / 63.5 - 1) - 0.55) / 0.45, k = Math.max(0, 1 - Math.sqrt(a * a + b * b));
        im.data[n + 3] = 255 * k * k * (3 - 2 * k);
      }
      g.putImageData(im, 0, 0);
    });
  }
  function contacts() {
    var tex = tache(), v = new THREE.Vector3(), inv = new THREE.Matrix4(), base = new THREE.Object3D(), poses = [];
    scene.updateMatrixWorld(true);
    function pose(x, z, w, d, y, ry, force) {
      var e = 0.014 + 0.1 * Math.min(w, d), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity: force, depthWrite: false, toneMapped: false }));
      m.rotation.set(-Math.PI / 2, 0, ry); m.scale.set((w + 2 * e) * 1.12, (d + 2 * e) * 1.12, 1); m.position.set(x, y + 0.0007, z); m.renderOrder = 1; ghost(m);
    }
    scene.children.forEach(function (g) {
      if (!g.isGroup || g.userData.ghost || g.userData.mur) return;
      var sol = Math.abs(g.position.y - T) < 0.02 ? g.position.y : Math.abs(g.position.y - 1.5625) < 0.01 ? 1.5625 : null; if (sol === null) return;
      base.position.copy(g.position); base.rotation.set(0, g.rotation.y, 0); base.updateMatrixWorld(true); inv.copy(base.matrixWorld).invert();
      var x0 = 9, x1 = -9, z0 = 9, z1 = -9;
      g.traverse(function (o) {
        if (!o.isMesh || o.isInstancedMesh || o.userData.ghost || !o.visible || (o.material && o.material.visible === false)) return;
        var p = o.geometry.attributes.position, pas = Math.max(1, Math.floor(p.count / 400));
        for (var i = 0; i < p.count; i += pas) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y > sol + 0.014) continue; v.applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
      });
      if (x1 <= x0) return;
      v.set((x0 + x1) / 2, 0, (z0 + z1) / 2).applyMatrix4(base.matrixWorld); poses.push([v.x, v.z, x1 - x0, z1 - z0, sol, g.rotation.y, 0.48]);
    });
    poses.push([0.27, 0.13, 0.33, 0.23, T, 0, 0.4], [0, MAT_Z, 0.09, 0.09, T, 0, 0.6]);           // tapis, pied des écrans
    poses.forEach(function (p) { pose.apply(null, p); });
    // coins de la pièce : dégradés doux
    var deg = canvasTex(128, 128, function (g, w, h) { var d = g.createLinearGradient(0, h, 0, 0); for (var i = 0; i <= 8; i++) { var k = 1 - i / 8; d.addColorStop(i / 8, 'rgba(0,0,0,' + (k * k * k).toFixed(3) + ')'); } g.fillStyle = d; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in'; d = g.createLinearGradient(0, 0, w, 0); d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(0.06, 'rgba(0,0,0,1)'); d.addColorStop(0.94, 'rgba(0,0,0,1)'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h); });
    function coin(w, h, force, x, y, z, rx, ry, rz) { var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: deg, color: 0x000000, transparent: true, opacity: force, depthWrite: false, toneMapped: false })); m.rotation.set(rx, ry, rz, 'YXZ'); m.position.set(x, y, z); ghost(m); }
    var B = -0.4488, L = -1.2988;
    coin(2.8, 0.45, 0.4, L + 0.225, 1.4, B, 0, 0, -Math.PI / 2); coin(2.8, 0.45, 0.4, L, 1.4, -0.45 + 0.225, 0, Math.PI / 2, Math.PI / 2);        // angle des deux murs
    coin(6, 0.35, 0.45, 0, 0.175, B, 0, 0, 0); coin(6, 0.35, 0.45, 0, 0.0012, -0.45 + 0.175, -Math.PI / 2, 0, Math.PI);                         // mur et sol
    coin(1.28, 0.14, 0.38, -0.25, 1.5375 - 0.07, B, 0, 0, Math.PI); coin(1.28, 0.05, 0.3, -0.25, 1.5625 + 0.025, B, 0, 0, 0);                     // sous et sur l'étagère
    coin(2.18, 0.16, 0.4, 0, T + 0.02, B, 0, 0, 0); coin(2.18, 0.5, 0.5, 0, T - 0.29, B, 0, 0, Math.PI);                                         // derrière et sous la table
  }

  /* ---------- pièce, lumières ---------- */
  function room() {
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat(0x4a4e55, 0.95));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    var blanc = peinture(236, 231, 222), bleu = peinture(27, 58, 158, true), gris = peinture(112, 108, 104);
    put(new THREE.Mesh(murPerce(), mat(0xffffff, 0.92, 0, { map: blanc.map, bumpMap: blanc.relief, bumpScale: 0.00028 })), 0, 1.4, -0.45, scene);
    floor.material = mat(0xffffff, 0.8, 0, { map: gris.map, bumpMap: gris.relief, bumpScale: 0.0003 });
    var left = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.8), mat(0xffffff, 0.88, 0, { map: bleu.map, bumpMap: bleu.relief, bumpScale: 0.0003 }));
    left.rotation.y = Math.PI / 2; left.position.set(-1.3, 1.4, 1.5); scene.add(left);
    // table en bois
    var b = bois(), wood = mat(0xffffff, 0.62, 0, { map: b.map, bumpMap: b.relief, bumpScale: 0.0012 });
    [b.map, b.relief].forEach(function (t) { t.repeat.set(1 / 2.2, 1 / 0.8); t.offset.set(0.5, 0.5); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; });
    slab(2.2, 0.8, 0.04, 0.02, wood, 0, T - 0.02, 0, scene);                    // arêtes adoucies
    boisTable = wood;
    var fil = b.map.clone(); fil.rotation = Math.PI / 2; fil.repeat.set(0.3, 0.12); fil.offset.set(0.2, 0.3); fil.needsUpdate = true; b.suite.push(fil);
    var legM = mat(0xc9b7a2, 0.7, 0, { map: fil });
    [[-1.05, -0.35], [1.05, -0.35], [-1.05, 0.35], [1.05, 0.35]].forEach(function (p) { box(0.05, T - 0.04, 0.05, legM, p[0], (T - 0.04) / 2, p[1], scene); });
  }
  function lights() {
    hemi = new THREE.HemisphereLight(0xe8f0ff, 0xa08a72, 0.85); scene.add(hemi);
    envJour = reflets(0x59616e, 0xfff0d8, 2.6, 0x4a3d30); envNuit = reflets(0x070a14, 0x5b78c8, 0.7, 0x120c08);
    sun = new THREE.DirectionalLight(0xfff1dd, 1.0);
    sun.position.set(FX + 1.8, FY + 1.9, -0.45 - 1.5); sun.target.position.set(FX - 0.9, FY - 0.95, -0.45 + 0.75); scene.add(sun.target); sun.castShadow = true;
    sun.shadow.mapSize.set(petit ? 1024 : 2048, petit ? 1024 : 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.004; sun.shadow.radius = petit ? 2 : 4;
    var c = sun.shadow.camera; c.left = -2.4; c.right = 2.4; c.top = 2.4; c.bottom = -2.4; c.near = 0.5; c.far = 8;
    ciel = new THREE.SpotLight(0xdfeaff, 0, 6, 1.25, 1, 1); ciel.position.set(FX, FY + 0.1, -0.42); ciel.target.position.set(-0.4, 0.6, 1.2); scene.add(ciel); scene.add(ciel.target);   // clarté du ciel qui entre dans la pièce
    rebond = new THREE.DirectionalLight(0xffe9cc, 0); rebond.position.set(-0.6, 2.2, 3); scene.add(rebond);                 // lumière renvoyée par le reste de la pièce
    scene.add(sun); fenetre();
    focusL = new THREE.SpotLight(0xfff3e0, 0, 4, 0.3, 1, 1); scene.add(focusL); scene.add(focusL.target);
    glowL = new THREE.PointLight(0x5f8dff, 0, 1.3); glowL.position.set(-0.36, T + 0.33, -0.33); scene.add(glowL);   // halo sur le mur, derrière l'écran
    glowR = new THREE.PointLight(0x5f8dff, 0, 1.3); glowR.position.set(0.36, T + 0.36, -0.33); scene.add(glowR);
    glowF = new THREE.PointLight(0x9db8ff, 0, 1.1); glowF.position.set(0, T + 0.24, 0.12); scene.add(glowF);        // lueur des écrans sur la table
  }
  // reflets : une petite pièce très simple, avec une fenêtre claire, que les objets brillants reflètent
  var envJour, envNuit, glowF;
  function reflets(murs, vitre, force, sol) {
    var p = new THREE.PMREMGenerator(renderer), s = new THREE.Scene();
    function pan(c, k, w, h, x, y, z) { var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }
    s.add(new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: murs, side: THREE.BackSide })));
    pan(sol, 1, 10, 10, 0, -2.9, 0); pan(vitre, force, 2.6, 2.4, 4, 1.6, 3.4); pan(vitre, force * 0.35, 5, 0.7, -1, 2.8, 0.6);
    var t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
  }
  /* ---------- fenêtre, à droite de la cible : le soleil entre par là, et le décor suit la saison ----------
     La saison vient de la date du visiteur (pas de météo). Pour essayer : ajouter ?saison=hiver, printemps, ete ou automne à l'adresse. */
  var FX = 1.5, FY = 1.46, FL = 0.62, FH = 0.92, ciel, rebond, dehors, saison = (function () {
    var q = /[?&]saison=(hiver|printemps|ete|automne)/.exec(location.search), m = new Date().getMonth();
    return q ? q[1] : m < 2 || m === 11 ? 'hiver' : m < 5 ? 'printemps' : m < 8 ? 'ete' : 'automne';
  })();
  function murPerce() {
    var f = new THREE.Shape(), t = new THREE.Path(), x = FX - FL / 2, y = FY - 1.4 - FH / 2;
    f.moveTo(-3, -1.4); f.lineTo(3, -1.4); f.lineTo(3, 1.4); f.lineTo(-3, 1.4); f.closePath();
    t.moveTo(x, y); t.lineTo(x, y + FH); t.lineTo(x + FL, y + FH); t.lineTo(x + FL, y); t.closePath(); f.holes.push(t);
    var g = new THREE.ShapeGeometry(f), p = g.attributes.position, uv = g.attributes.uv;
    for (var i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 3) / 6, (p.getY(i) + 1.4) / 2.8);
    return g;
  }
  var battants = [], ouvre = 0, ouvert = 0;
  function tourneBattants() { battants.forEach(function (p, i) { p.rotation.y = (i ? 1 : -1) * 1.75 * ouvert; }); }
  function fenetre() {
    var g = new THREE.Group(), blanc = mat(0xf3f0e8, 0.42), mur = mat(0xe6e1d6, 0.9), z = -0.09, L = FL, H = FH;
    // épaisseur du mur
    box(0.02, H + 0.04, 0.16, mur, -L / 2 - 0.01, 0, -0.082, g); box(0.02, H + 0.04, 0.16, mur, L / 2 + 0.01, 0, -0.082, g);
    box(L + 0.04, 0.02, 0.16, mur, 0, H / 2 + 0.01, -0.082, g); box(L + 0.04, 0.02, 0.16, mur, 0, -H / 2 - 0.01, -0.082, g);
    // cadre fixe et tablette
    [-1, 1].forEach(function (c) { box(0.016, H, 0.05, blanc, c * (L / 2 - 0.008), 0, -0.035, g); });
    box(L, 0.016, 0.05, blanc, 0, H / 2 - 0.008, -0.035, g); box(L, 0.016, 0.05, blanc, 0, -H / 2 + 0.008, -0.035, g);
    slab(L + 0.14, 0.17, 0.028, 0.008, blanc, 0, -H / 2 - 0.012, 0.015, g);
    // deux battants sur charnières : un clic les ouvre vers la pièce, un autre les referme
    var alu = mat(0xb9bec6, 0.3, 0.8), W = L / 2 - 0.018, h = H - 0.036;
    battants = [-1, 1].map(function (c) {
      var p = new THREE.Group(), e = -0.022; p.position.set(c * (L / 2 - 0.017), 0, 0); g.add(p);
      box(0.034, h, 0.04, blanc, -c * 0.017, 0, e, p); box(0.034, h, 0.04, blanc, -c * (W - 0.017), 0, e, p);
      box(W - 0.06, 0.036, 0.04, blanc, -c * W / 2, h / 2 - 0.018, e, p); box(W - 0.06, 0.05, 0.04, blanc, -c * W / 2, -h / 2 + 0.025, e, p);
      box(W - 0.06, 0.016, 0.024, blanc, -c * W / 2, 0.16, e, p); box(W - 0.06, 0.016, 0.024, blanc, -c * W / 2, -0.16, e, p);
      ghost(new THREE.Mesh(new THREE.PlaneGeometry(W - 0.06, h - 0.08), mat(0xdfeaf2, 0.04, 0, { transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide })), p).position.set(-c * W / 2, 0, e);
      if (c > 0) { box(0.018, 0.06, 0.008, alu, -(W - 0.017), -0.02, 0.001, p); limb([-(W - 0.017), -0.02, 0.012], [-(W - 0.017), -0.1, 0.018], 0.006, alu, p); }
      return p;
    });
    var zone = put(new THREE.Mesh(new THREE.PlaneGeometry(L, H), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), 0, 0, -0.07, g); zone.userData.ghost = true;   // surface à cliquer, même fenêtre ouverte
    g.userData.label = 'Ouvrir la fenêtre';
    g.userData.toy = { t0: null, now: function () { ouvre = 1 - ouvre; tip.hidden = true; g.userData.label = ouvre ? 'Fermer la fenêtre' : 'Ouvrir la fenêtre'; if (reduced) { ouvert = ouvre; tourneBattants(); } } };
    if (saison === 'hiver') {                                                   // neige tassée au bas des carreaux
      var neige = mat(0xffffff, 0.9), n = rng(4);
      for (var i = 0; i < 24; i++) { var b = ball(0.05, neige, -L / 2 + 0.03 + i * (L - 0.06) / 23, -H / 2 + 0.03, z - 0.055, g); b.scale.set(1.1, 0.42 + n() * 0.14 + 0.5 * Math.pow(Math.abs(i / 11.5 - 1), 3), 0.7); }
    }
    g.position.set(FX, FY, -0.45); scene.add(g);
    // grands panneaux invisibles autour du trou : le soleil ne passe que par la fenêtre
    var m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    [[-3 - L / 2, 0, 6, 8], [3 + L / 2, 0, 6, 8], [0, 2 + H / 2, L, 4], [0, -2 - H / 2, L, 4]].forEach(function (p) { var c = new THREE.Mesh(new THREE.BoxGeometry(p[2], p[3], 0.01), m); c.position.set(FX + p[0], FY + p[1], -0.47); c.raycast = function () {}; scene.add(c); });
    // le paysage, derrière
    dehors = { w: petit ? 768 : 1536, h: petit ? 420 : 840 };
    dehors.tex = canvasTex(dehors.w, dehors.h, function (c) { dehors.g = c; });
    ghost(put(new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.4), new THREE.MeshBasicMaterial({ map: dehors.tex, toneMapped: false })), 2.3, 1.52, -1.75));
    // ce qui tombe : flocons, pétales ou feuilles (rien en été)
    var T1 = { hiver: [130, 0.026, 0.16, ['#ffffff']], printemps: [16, 0.022, 0.1, ['#ffd3e2', '#ffffff']], automne: [14, 0.034, 0.17, ['#d9772b', '#b8452a', '#e0a83a']] }[saison];
    if (!T1) return;
    var N1 = T1[0], pos = new Float32Array(N1 * 3), col = new Float32Array(N1 * 3), d = rng(21), t0 = [], k, C = new THREE.Color();
    for (k = 0; k < N1; k++) { t0.push([1 + d() * 2.1, d() * 1.7, -0.62 - d() * 0.95, 0.7 + d() * 0.6, d() * 6.3]); C.set(T1[3][k % T1[3].length]).convertSRGBToLinear(); col[k * 3] = C.r; col[k * 3 + 1] = C.g; col[k * 3 + 2] = C.b; }
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var rond = canvasTex(32, 32, function (c) { var q = c.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(0.45, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, 32, 32); });
    var pts = ghost(new THREE.Points(geo, new THREE.PointsMaterial({ size: T1[1], map: rond, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }))); pts.frustumCulled = false;
    dehors.tombe = function (s) {
      for (var i = 0; i < N1; i++) { var o = t0[i]; pos[i * 3] = o[0] + 0.05 * Math.sin(s * 0.8 * o[3] + o[4]) * (saison === 'hiver' ? 1 : 2.4); pos[i * 3 + 1] = 2.4 - (o[1] + s * T1[2] * o[3]) % 1.7; pos[i * 3 + 2] = o[2]; }
      geo.attributes.position.needsUpdate = true;
    };
    dehors.tombe(3);
  }
  // le paysage : ciel, collines, maisons et un arbre, peints selon la saison et l'heure (jour ou nuit)
  function peindreDehors(nuit) {
    var g = dehors.g, w = dehors.w, h = dehors.h, u = w / 1536, d = rng(17), i, x, hiver = saison === 'hiver';
    var P = { hiver: ['#7fa9d8', '#e8eef5', '#dfe7f0', '#f3f7fb', '#b9c6d6'], printemps: ['#5f9fe0', '#dcecf7', '#86b36a', '#79b356', '#8fb0a0'], ete: ['#3f8fe0', '#cfe6f7', '#5f9a48', '#6aa343', '#7ba48f'], automne: ['#7c9cc0', '#f3dfc2', '#b07a3a', '#a8924a', '#a89a86'] }[saison];
    function flou(n) { if ('filter' in g) g.filter = n ? 'blur(' + n * u + 'px)' : 'none'; }
    var c = g.createLinearGradient(0, 0, 0, h * 0.7); flou(0); c.addColorStop(0, P[0]); c.addColorStop(1, P[1]); g.fillStyle = c; g.fillRect(0, 0, w, h);
    flou(16); g.fillStyle = 'rgba(255,255,255,.55)';                                                                     // nuages
    for (i = 0; i < 26; i++) { x = d() * w; g.beginPath(); g.ellipse(x, h * (0.1 + d() * 0.3), (50 + d() * 120) * u, (10 + d() * 20) * u, 0, 0, 7); g.fill(); }
    function colline(y, amp, teinte, fl, dent) { flou(fl); g.fillStyle = teinte; g.beginPath(); g.moveTo(0, h); for (var x = 0; x <= w; x += 4) g.lineTo(x, y * h + amp * h * (bruit(x / w * 5 + y * 90, 3) - 0.5) - (dent ? dent * h * bruit(x / u / 9, y * 50) : 0)); g.lineTo(w, h); g.fill(); }
    colline(0.6, 0.14, P[4], 7, 0.02); colline(0.66, 0.08, hiver ? '#8d9fb0' : saison === 'automne' ? '#a5643a' : '#5c8658', 5, 0.07); colline(0.71, 0.05, P[2], 4);
    // maisons au loin
    [[0.27, 0.7, 118, '#e9dcc6'], [0.53, 0.695, 96, '#d9c9b4'], [0.66, 0.705, 128, '#efe6d6'], [0.86, 0.7, 104, '#e2cfb6']].forEach(function (m) {
      var X = m[0] * w, Y = m[1] * h, L = m[2] * u, H = L * 0.52; flou(2.5);
      g.fillStyle = m[3]; g.fillRect(X, Y - H, L, H + 12 * u); g.fillStyle = 'rgba(40,50,80,.16)'; g.fillRect(X + L * 0.68, Y - H, L * 0.32, H + 12 * u);
      g.fillStyle = hiver ? '#f7fafd' : '#a4563c'; g.beginPath(); g.moveTo(X - 9 * u, Y - H); g.lineTo(X + L * 0.24, Y - H - L * 0.36); g.lineTo(X + L * 0.78, Y - H - L * 0.36); g.lineTo(X + L + 9 * u, Y - H); g.fill();
      m.f = [[0.14, 0.3], [0.42, 0.3], [0.74, 0.3]].map(function (q) { return [X + q[0] * L, Y - H + q[1] * H, L * 0.13, H * 0.34]; });
      g.fillStyle = '#5b6b80'; m.f.forEach(function (q) { g.fillRect(q[0], q[1], q[2], q[3]); });
      if (nuit) (peindreDehors.f = peindreDehors.f || []).push(m.f[0], m.f[1]);
    });
    colline(0.78, 0.04, P[3], 2); g.fillStyle = hiver ? 'rgba(130,160,200,.25)' : 'rgba(30,60,20,.18)'; flou(14); g.fillRect(0, h * 0.86, w, h * 0.2);
    // arbre : branches qui se divisent, puis feuillage de la saison
    var bouts = [], tr = rng(33);
    function branche(x, y, a, l, e, n) {
      var X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.lineWidth = e; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + X) / 2 + (tr() - 0.5) * l * 0.2, (y + Y) / 2, X, Y); g.stroke();
      if (hiver && e > 1.6 * u && Math.abs(Math.cos(a)) > 0.35) { var st = g.strokeStyle; g.strokeStyle = '#ffffff'; g.lineWidth = e * 0.45; g.beginPath(); g.moveTo(x, y - e * 0.4); g.lineTo(X, Y - e * 0.4); g.stroke(); g.strokeStyle = st; }
      if (n < 4) bouts.push([X, Y]); if (!n) return;
      var k = n > 5 ? 2 : 2 + (tr() > 0.6 ? 1 : 0); for (var j = 0; j < k; j++) branche(X, Y, a + (j - (k - 1) / 2) * (0.62 + tr() * 0.3) + (tr() - 0.5) * 0.25, l * (0.7 + tr() * 0.14), e * 0.66, n - 1);
    }
    flou(1); g.lineCap = 'round'; g.strokeStyle = '#4b3a2e'; branche(w * 0.455, h * 0.84, -1.52, 118 * u, 19 * u, 7);
    var F1 = { printemps: ['#f7c6d8', '#fbe3ec', '#e9a3bf', '#9cc46f'], ete: ['#3f7d33', '#5c9a41', '#2f6529', '#79b152'], automne: ['#d9772b', '#b8452a', '#e0a83a', '#8c3b22'] }[saison];
    if (F1) { flou(1.6); bouts.forEach(function (b, i) { for (var k = 0; k < (petit ? 2 : 4); k++) { g.fillStyle = F1[Math.floor(tr() * F1.length)]; g.globalAlpha = 0.75; g.beginPath(); g.ellipse(b[0] + (tr() - 0.5) * 34 * u, b[1] + (tr() - 0.5) * 30 * u, (6 + tr() * 9) * u, (4 + tr() * 7) * u, tr() * 3, 0, 7); g.fill(); } }); g.globalAlpha = 1; }
    if (saison === 'automne') for (i = 0; i < 90; i++) { g.fillStyle = F1[i % 4]; g.beginPath(); g.ellipse(w * (0.32 + tr() * 0.3), h * (0.83 + tr() * 0.08), 5 * u, 2.4 * u, 0, 0, 7); g.fill(); }
    flou(0);
    if (nuit) {                                                                 // la nuit : on assombrit tout, puis lune, étoiles et fenêtres allumées
      g.globalCompositeOperation = 'multiply'; c = g.createLinearGradient(0, 0, 0, h); c.addColorStop(0, '#101c40'); c.addColorStop(0.7, '#2a3a66'); c.addColorStop(1, '#2f3f68'); g.fillStyle = c; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
      for (i = 0; i < 70; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.25 + d() * 0.6) + ')'; g.fillRect(d() * w, d() * h * 0.45, 2 * u, 2 * u); }
      c = g.createRadialGradient(w * 0.40, h * 0.34, 0, w * 0.40, h * 0.34, 130 * u); c.addColorStop(0, 'rgba(200,215,255,.6)'); c.addColorStop(1, 'rgba(200,215,255,0)'); g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4ff'; g.beginPath(); g.arc(w * 0.40, h * 0.34, 21 * u, 0, 7); g.fill();
      flou(2); g.fillStyle = '#ffc873'; peindreDehors.f.forEach(function (q) { g.fillRect(q[0], q[1], q[2], q[3]); }); flou(9); g.globalAlpha = 0.5; peindreDehors.f.forEach(function (q) { g.fillRect(q[0] - 4 * u, q[1] - 4 * u, q[2] + 8 * u, q[3] + 8 * u); }); g.globalAlpha = 1; flou(0); peindreDehors.f = null;
    }
    dehors.tex.needsUpdate = true;
  }
  // projecteur doux sur l'objet choisi
  var focusL, focusGoal = 0;
  function applyTheme() {
    var dark = isDark();
    scene.background = new THREE.Color(dark ? 0x0b1020 : 0xdfe9f5);
    hemi.intensity = dark ? 0.045 : 0.22; scene.environment = dark ? envNuit : envJour; renderer.toneMappingExposure = dark ? 1.0 : 0.82;
    if (dehors.nuit !== dark) { dehors.nuit = dark; peindreDehors(dark); }
    ciel.intensity = dark ? 0.1 : 0.75; ciel.color.setHex(dark ? 0x7f9cf0 : 0xe6efff); rebond.intensity = dark ? 0.03 : 0.32;
    sun.intensity = dark ? 0.45 : 5; sun.color.setHex(dark ? 0x6d8be8 : 0xffe2b8);
    lampLight.intensity = dark ? 0.3 : 0;
    if (applyTheme.dark !== dark) { applyTheme.dark = dark; lampOn = dark ? 1 : 0; lampSet(lampOn, 0); }   // allumée la nuit
    glowL.intensity = glowR.intensity = dark ? 0.6 : 0.08; glowF.intensity = dark ? 0.28 : 0.03;
    render();
  }

  /* ---------- caméra, rendu, interactions ---------- */
  var wrap = document.getElementById('world2'), panel = document.getElementById('stage-panel'), pBody = document.getElementById('sp-body'),
      pBack = document.getElementById('sp-back'), pClose = document.getElementById('sp-close'), fiche = null, spin = { az: 0, el: 0 };
  var focused = null, tween = null, view = null;
  var KEYS = ['az', 'el', 'r', 'tx', 'ty', 'tz', 'ox', 'oy'];

  function size() { return { w: host.clientWidth || 1, h: host.clientHeight || 1 }; }
  function copy(v) { var o = {}; KEYS.forEach(function (k) { o[k] = v[k]; }); return o; }
  function defaultView() {
    var s = size(), aspect = s.w / s.h;
    return { az: 0.35 + yaw * (aspect > 1.3 ? 1 : 0.2) + (live ? Math.sin(tNow / 4000) * 0.01 : 0), el: 0.2 + pitch, r: (aspect > 1.3 ? 2.8 : 2.35) * Math.min(2.1, Math.max(1, 1.3 / aspect)), tx: aspect > 1.3 ? 0.36 : -0.05 + yaw * (yaw > 0 ? 2.4 : 1.1),   /* téléphone : glisser déplace la vue le long du mur, jusqu'à la fenêtre */ ty: 1.0, tz: -0.1, ox: 0, oy: 0 };
  }
  // angle de vue (gauche-droite, haut-bas) et place prise à l'écran, objet par objet
  var VUES = {
    '#academiques': [-0.3, 0.16, 0.62], '#perso': [0.12, 0.5, 0.7], '#p-fablab': [0.15, 0.42, 1.15], '#cv': [0.12, 0.08, 0.72], '#contact': [0.3, 0.08, 0.66],
    '#experience': [-0.22, 0.04, 0.72], '#medaille': [0.2, 0.05, 0.6], '#canada': [0.25, 0.03, 0.72], '#certifs': [1.32, 0.04, 0.8],
    '#p-ultrason': [0.3, 0.3, 0.6], '#p-bip': [-0.3, 0.1, 0.66], '#p-cachan': [0.35, 0.34, 0.6], '#p-escape': [0.3, 0.2, 0.6],
    '#p-thermo': [0.15, 0.06, 0.66], '#p-ipod': [0.25, 0.06, 0.6], '#p-domostore': [-0.2, 0.08, 0.66]
  };
  // vue rapprochée : l'objet est centré dans la place que la fenêtre laisse libre, et remplit cette place
  function focusView(g) {
    var s = size(), box = focusBox || new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3());
    var v = VUES[g.userData.href] || [0.15, 0.12, 0.6], wide = s.w > 760;
    var pw = wide ? panel.offsetWidth + 16 : 0, ph = wide ? 0 : panel.offsetHeight;
    var fw = s.w - pw, fh = s.h - ph, k = s.h / (2 * Math.tan(camera.fov * Math.PI / 360));
    if (g.userData.mur) d.set(d.z, d.y, 0);                                    // accroché au mur de gauche : on le regarde de côté
    var r = k * Math.max(d.x / (fw * v[2]), (d.y + d.z * Math.sin(v[1])) / (fh * v[2])) + d.z / 2;
    focusL.position.set(c.x - 0.35, c.y + 0.55, c.z + 1.3); focusL.target.position.copy(c);
    if (g.userData.mur) focusL.position.set(c.x + 1.3, c.y + 0.4, c.z + 0.4);
    focusL.angle = Math.min(0.6, Math.max(0.16, Math.atan(Math.max(d.x, d.y) * 1.2 / 1.45)));
    return { az: v[0] + spin.az, el: v[1] + spin.el, r: Math.max(0.5, r), tx: c.x, ty: c.y, tz: c.z, ox: pw / 2, oy: ph / 2 };
  }
  function goTo(to) {
    tween = { from: view ? copy(view) : defaultView(), to: to, t0: null, dur: 800 };
    render();
  }
  // arrivée dans la chambre : la caméra part de plus loin et s'approche
  function intro() {
    if (reduced || focused) return;
    var to = defaultView(), from = copy(to); from.az -= 0.55; from.el += 0.22; from.r *= 1.35;
    view = from; tween = { from: from, to: to, t0: null, dur: 1500 };
  }
  function placeCamera() {
    var v = (focused || tween) ? view : (view = defaultView()), s = size();
    camera.position.set(v.tx + v.r * Math.sin(v.az) * Math.cos(v.el), v.ty + v.r * Math.sin(v.el), v.tz + v.r * Math.cos(v.az) * Math.cos(v.el));
    camera.lookAt(v.tx, v.ty, v.tz);
    if (v.ox || v.oy) camera.setViewOffset(s.w, s.h, v.ox, v.oy, s.w, s.h); else camera.clearViewOffset();
  }
  function animate(now) {
    clickables.forEach(function (g) {
      var u = g.userData; u.h += ((g === hovered ? 1 : 0) - u.h) * 0.2;
      g.position.y = u.by + u.h * 0.012; g.scale.setScalar(u.bs * (1 + 0.03 * u.h));
    });
    anims.forEach(function (n) {
      var on = n.g === focused || n.g === hovered || now < fete;
      if (on && n.t0 === null) n.t0 = now; else if (!on && n.a < n.rest + 0.02) n.t0 = null;
      n.a += ((n.g === focused ? 1 : on ? 0.8 : n.rest) - n.a) * 0.08;
      n.fn(n.a, now / 1000, n.t0 === null ? 0 : (now - n.t0) / 1000);
    });
    var amp = (0.35 + 0.04 * Math.sin(now / 1300) + 0.02 * Math.sin(now / 370)).toFixed(2);
    if (psu && Math.floor(now / 400) !== psu.t) { psu.t = Math.floor(now / 400); if (amp !== psu.txt) { psu.txt = amp; psu.draw(amp); psu.tex.needsUpdate = true; } }
    if (osc) { osc.draw(now / 1000); osc.tex.needsUpdate = true; }
    var enFete = now < fete;
    screens.forEach(function (o, i) {                                          // environ 12 images par seconde
      if (now < o.wait) return;
      o.wait = now + 80; if (enFete) o.fete(now / 1000, i); else o.draw(now / 1000); o.tex.needsUpdate = true;
    });
    if (enFete) ambiance(now); else if (fete) finFete();
    toys.forEach(function (o) {
      if (o.t0 === null) return;
      var k = Math.min(1, (now - o.t0) / o.dur); o.fn(Math.max(0, k)); if (k >= 1) o.t0 = null;
    });
    lampSet(lampK + (lampOn - lampK) * 0.25, now / 1000);
    if (ledMesh) ledMesh.material.emissiveIntensity = Math.floor(now / 600) % 2 ? 0.1 : 1.0;
    if (dehors.tombe) dehors.tombe(now / 1000);
    if (Math.abs(ouvre - ouvert) > 0.0005) { ouvert += (ouvre - ouvert) * 0.09; tourneBattants(); }
    if (grenade) grenade.rotation.y = -0.15 + 0.6 * Math.sin(now / 1800);   // de gauche à droite, le visage reste visible
    if (pop && spinStart !== null) {
      var k = Math.min(1, (now - spinStart) / 900);
      pop.rotation.y = 0.45 + (1 - Math.pow(1 - k, 3)) * Math.PI * 2;
      pop.position.y = T + 0.035 * Math.sin(k * Math.PI);                        // petit saut pendant le tour
      if (k >= 1) { spinStart = null; pop.position.y = T; }
    }
  }
  function loop(now) {
    raf = 0;
    if (!tween && live && now - last < 33) { raf = requestAnimationFrame(loop); return; }
    last = now; tNow = now;
    if (tween) {
      if (tween.t0 === null) tween.t0 = now;
      var k = Math.min(1, (now - tween.t0) / tween.dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      view = {}; KEYS.forEach(function (key) { view[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * e; });
      if (k >= 1) tween = null;
    }
    if (live) animate(now);
    focusGoal = focused ? (isDark() ? 0.7 : 0.06) : 0;
    focusL.intensity = live ? focusL.intensity + (focusGoal - focusL.intensity) * 0.12 : focusGoal;
    placeCamera(); renderer.render(scene, camera);
    if (tween || live) raf = requestAnimationFrame(loop);
  }
  function render() { if (!inited || raf) return; raf = requestAnimationFrame(loop); }
  function resize() {
    var w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (focused && !tween) view = focusView(focused);
    render();
  }

  /* ---------- la fenêtre : fiches courtes écrites dans assets/fiches3d.js ---------- */
  function el(name, cls, text, parent) {
    var n = document.createElement(name); if (cls) n.className = cls;
    if (text) n.textContent = text.replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0'); // pas de « : » seul en début de ligne
    if (parent) parent.appendChild(n); return n;
  }
  function lien(href, text, cls, parent) {
    var a = el('a', cls, text, parent); a.href = href;
    if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }
  function photo(src, alt, parent) { var i = el('img', '', '', parent); i.src = 'assets/img/' + src; i.alt = alt; return i; }
  function fillPanel(hash) {
    var f = (window.FICHES3D || {})[hash.slice(1)];
    if (!f) return false;
    fiche = f; pBody.innerHTML = '';
    var b = el('div', 'f3', '', pBody), n;
    el('h2', 'title', f.titre, b);
    el('p', 'f3-texte', f.texte, b);
    if (f.chiffres) {
      n = el('dl', 'f3-chiffres', '', b);
      f.chiffres.forEach(function (c) { var d = el('div', c[2] ? 'win' : '', '', n); el('dt', '', c[1], d); el('dd', '', c[0], d); });
    }
    if (f.etapes) {
      n = el('ol', 'f3-etapes', '', b);
      f.etapes.forEach(function (e) { var li = el('li', e[2] ? 'win' : '', '', n); el('span', '', e[0], li); el('b', '', e[1], li); });
    }
    if (f.photo) {
      n = el('figure', '', '', el('div', 'gallery f3-photo', '', b));
      photo(f.photo[0], f.photo[1], n).className = f.photo[2] || ''; el('figcaption', '', f.photo[1], n);
    }
    if (f.liste) {
      n = el('div', 'f3-liste', '', b);
      f.liste.forEach(function (l) {
        var a = lien('#' + l[0], '', '', n), t;
        if (l[1]) photo(l[1], '', a); else el('i', '', '', a).innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';
        t = el('span', '', '', a); el('b', '', l[2], t); el('small', '', l[3], t);
      });
    }
    if (f.points) { n = el('ul', 'f3-points', '', b); f.points.forEach(function (p) { el('li', '', p, n); }); }
    if (f.fiches) {
      n = el('div', 'f3-lignes', '', b);
      f.fiches.forEach(function (l) { var d = l[2] ? lien(l[2], '', '', n) : el('div', '', '', n); el('small', '', l[0], d); el('b', '', l[1], d); });
    }
    if (f.note) el('p', 'f3-note', f.note, b);
    n = el('div', 'f3-actions', '', b);
    if (f.action) { var a = lien(f.action[0], f.action[1], 'btn primary', n); if (f.action[2]) a.setAttribute('download', ''); }
    if (f.page && !f.liste) lien('#' + f.page, f.page.indexOf('p-') === 0 ? 'Fiche complète' : 'Voir dans le portfolio', f.action ? 'btn' : 'btn primary', n).setAttribute('data-2d', '');
    (f.liens || []).forEach(function (l) { lien(l[0], l[1], 'f3-lien', n); });
    if (!n.children.length) b.removeChild(n);
    pBack.querySelector('span').textContent = f.parent ? window.FICHES3D[f.parent].titre : 'La chambre';
    panel.setAttribute('aria-label', f.titre); panel.scrollTop = 0;
    if (window.markTab) window.markTab(f.tab);
    return true;
  }
  function openFocus(g) {
    panel.hidden = false;
    if (!fillPanel(g.userData.href)) { panel.hidden = true; if (window.goPortfolio) window.goPortfolio(g.userData.href); return; }
    if (hovered) { glow(hovered, false); hovered = null; }
    focusBox = new THREE.Box3().setFromObject(g);   // mesuré une fois : l'animation ne fait pas trembler la caméra
    tip.hidden = true; focused = g; spin.az = spin.el = 0; wrap.classList.add('has-panel');
    goTo(focusView(g));
    pBack.focus({ preventScroll: true });
  }
  function closeFocus(instant) {
    if (!focused) return;
    focused = null; panel.hidden = true; wrap.classList.remove('has-panel');
    if (instant) { tween = null; view = defaultView(); }
    else { goTo(defaultView()); if (window.markTab) window.markTab('accueil'); }
    render();
  }
  // appelé par la barre du haut et par les liens du panneau : va sur l'objet lié à la page. Renvoie false s'il n'y en a pas.
  window.monde2Go = function (hash) {
    if (!inited || failed) return false;
    if (hash === '#accueil') { closeFocus(); return true; }
    var g = clickables.filter(function (o) { return o.userData.href === hash; })[0];
    if (!g) return false;
    openFocus(g);
    return true;
  };
  panel.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    var href = a.getAttribute('href');
    if (a.hasAttribute('data-2d')) { e.preventDefault(); closeFocus(true); if (window.goPortfolio) window.goPortfolio(href); return; }
    if (href && href.charAt(0) === '#') {
      e.preventDefault();
      // si une fiche n'a pas d'objet, on garde l'objet en cours
      if (!window.monde2Go(href) && fillPanel(href) && focused) goTo(focusView(focused));
    }
  });
  pBack.addEventListener('click', function () { if (fiche && fiche.parent) window.monde2Go('#' + fiche.parent); else closeFocus(); });
  pClose.addEventListener('click', function () { closeFocus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && focused && document.getElementById('lb').hidden) closeFocus(); });

  function pick(ev) {
    var r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    var hit = ray.intersectObjects(scene.children, true)[0];
    if (!hit) return null;
    for (var o = hit.object; o; o = o.parent) if (o.userData && (o.userData.href || o.userData.spin || o.userData.toy)) return o;
    return null;
  }
  function glow(group, on) {
    group.traverse(function (o) { if (o.isMesh && o.material && o.material.emissive && !o.userData.keep) { o.material.emissive.setHex(on ? 0x152448 : 0x000000); } });
  }
  function bind() {
    var el = renderer.domElement, down = null;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', function (e) {
      if (down) {
        var dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true;
        if (down.moved && !focused && !tween) {
          yaw = Math.max(-0.55, Math.min(0.55, yaw - dx * 0.005)); pitch = Math.max(-0.1, Math.min(0.3, pitch + dy * 0.003));
          down.x = e.clientX; down.y = e.clientY; render();
        } else if (down.moved && focused && !tween) { // on tourne un peu autour de l'objet
          spin.az = Math.max(-0.5, Math.min(0.5, spin.az - dx * 0.006)); spin.el = Math.max(-0.05, Math.min(0.4, spin.el + dy * 0.004));
          down.x = e.clientX; down.y = e.clientY; view = focusView(focused); render();
        }
        return;
      }
      var g = pick(e);
      if (g !== hovered) {
        if (hovered) glow(hovered, false);
        hovered = g; if (g) glow(g, true);
        el.style.cursor = g ? 'pointer' : 'grab'; render();
      }
      if (g) { tip.textContent = g.userData.label; tip.hidden = false; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 14 + 'px'; }
      else tip.hidden = true;
    });
    el.addEventListener('pointerup', function (e) {
      var wasClick = down && !down.moved; down = null;
      if (wasClick) {
        var g = pick(e);
        if (g && g.userData.spin) { if (!reduced) { spinStart = performance.now(); render(); } }
        else if (g && g.userData.toy) playToy(g.userData.toy);
        else if (g && g !== focused) openFocus(g);
      }
    });
    el.addEventListener('pointerleave', function () { tip.hidden = true; if (hovered) { glow(hovered, false); hovered = null; render(); } });
  }

  function fallback(msg) {
    failed = true;
    host.innerHTML = '<p class="stage-msg">' + msg + '</p>';
  }
  function init() {
    if (!window.THREE) { fallback('La 3D n\'a pas pu se charger. Remets l\'interrupteur sur 1 pour revenir au portfolio.'); return; }
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch (e) { fallback('La 3D n\'est pas disponible sur cet appareil. Remets l\'interrupteur sur 1 pour revenir au portfolio.'); return; }
    inited = true;
    renderer.debug.checkShaderErrors = false;                                  // évite d'attendre la carte graphique au démarrage
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (!petit) {                                                              // ordinateur : bord des ombres lissé, sans stries
      var ck = THREE.ShaderChunk, i0 = ck.shadowmap_pars_fragment.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), i1 = ck.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), sh = ck.shadowmap_pars_fragment;
      if (i0 > 0 && i1 > i0 && sh.indexOf('compareLisse') < 0) ck.shadowmap_pars_fragment = (sh.slice(0, i0) + sh.slice(i0, i1).replace(/texture2DCompare\( shadowMap,/g, 'compareLisse( shadowMap, shadowMapSize,') + sh.slice(i1)).replace('float getShadow(',
        'float compareLisse( sampler2D s, vec2 t, vec2 uv, float z ) { vec2 p = uv * t - 0.5, f = fract( p ), o = 1.0 / t; vec2 b = ( floor( p ) + 0.5 ) * o; return mix( mix( texture2DCompare( s, b, z ), texture2DCompare( s, b + vec2( o.x, 0.0 ), z ), f.x ), mix( texture2DCompare( s, b + vec2( 0.0, o.y ), z ), texture2DCompare( s, b + o, z ), f.x ), f.y ); }\nfloat getShadow(');
    }
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;   // ombres floues (voir shadow.radius)
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.cursor = 'grab';
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 30);
    ray = new THREE.Raycaster(); mouse = new THREE.Vector2();
    room(); lights();
    monitorPole(); monitor(-0.325, 0.3, 0.2, bureauScreen()); monitor(0.325, 0.35, -0.2, robotScreen());
    keyboard(); mouseAndPad(); oscilloscope(); breadboardAndEsp(); solderingIron();
    lamp(); micro(); gamepad(); posters(); metaGlasses(); smartphone(); jinxGrenade(); jinxPop(); shelf(); target(); canadaFlag(); medal();
    scene.traverse(function (o) { if (o.isMesh && !o.userData.ghost) { o.castShadow = true; o.receiveShadow = true; } });
    matieres(scene); contacts();
    live = !reduced;
    intro(); bind(); resize(); applyTheme();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(host); else window.addEventListener('resize', resize);
  }

  function check() {
    if (root.getAttribute('data-world') !== '2') { live = false; if (focused) closeFocus(true); return; }
    if (failed) return;
    if (!inited) init();
    else if (!live) { live = !reduced; intro(); resize(); applyTheme(); }
  }
  new MutationObserver(function () { check(); if (inited) applyTheme(); }).observe(root, { attributes: true, attributeFilter: ['data-world', 'data-theme'] });
  check();
})();
