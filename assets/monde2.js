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
  function box(w, h, d, m, x, y, z, parent) { return put(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z, parent); }
  function cyl(rt, rb, h, m, x, y, z, parent, seg) { return put(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 24), m), x, y, z, parent); }
  function ball(r, m, x, y, z, parent) { return put(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m), x, y, z, parent); }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }
  function screenMat(tex) { return new THREE.MeshBasicMaterial({ map: tex }); }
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
    fete = 0; bulbLight.color.setHex(0xffa98a); lampLight.color.setHex(0xffd9b8); glowL.color.setHex(0x7aa2ff); glowR.color.setHex(0x7aa2ff);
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
  function liveScreen(draw) {
    var o = { wait: 0 };
    o.tex = canvasTex(512, 290, function (g, w, h) {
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
  // écran de gauche : un circuit imprimé qui se route tout seul
  function pcbScreen() {
    var tr = [], tot = 0;
    function piste(c, p) { var L = 0; for (var i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); tr.push([c, p, L, tot]); tot += L + 25; }
    var R = '#e0524a', B = '#5b8def', i;
    for (i = 0; i < 6; i++) piste(R, [[218, 105 + i * 16], [190 - i * 6, 105 + i * 16], [150 - i * 2, 69 + i * 24], [96, 69 + i * 24]]);
    for (i = 0; i < 5; i++) piste(B, [[294, 105 + i * 16], [322 + i * 6, 105 + i * 16], [350 + i * 4, 77 + i * 21], [404, 77 + i * 21]]);
    for (i = 0; i < 4; i++) piste(R, [[230 + i * 17, 200], [230 + i * 17, 222 + i * 5], [200 + i * 34, 252]]);
    for (i = 0; i < 4; i++) piste(B, [[230 + i * 17, 90], [230 + i * 17, 70 - i * 4], [206 + i * 34, 40]]);
    return liveScreen(function (g, w, h, s) {
      g.fillStyle = '#0c1a14'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b3a2b';
      for (var x = 16; x < w; x += 16) for (var y = 16; y < h; y += 16) g.fillRect(x, y, 1.5, 1.5);
      g.strokeStyle = '#d8c14a'; g.lineWidth = 2; g.strokeRect(40, 16, w - 80, h - 32);
      var pos = (s % 26) * 130, fini = pos > tot, tete = null;
      g.lineWidth = 4; g.lineJoin = g.lineCap = 'round';
      tr.forEach(function (q) {
        var a = q[1][0], b = q[1][q[1].length - 1], left = pos - q[3];
        if (left < 0) { g.strokeStyle = 'rgba(200,210,225,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.lineWidth = 4; }
        else {
          g.strokeStyle = q[0]; g.beginPath(); g.moveTo(a[0], a[1]);
          for (var i = 1; i < q[1].length && left > 0; i++) { var c = q[1][i - 1], d = q[1][i], L = Math.hypot(d[0] - c[0], d[1] - c[1]), k = Math.min(1, left / L); tete = [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k]; g.lineTo(tete[0], tete[1]); left -= L; }
          g.stroke();
        }
        g.fillStyle = '#d9a93a'; [a, b].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 5, 0, 7); g.fill(); });
      });
      g.strokeStyle = '#e9edf3'; g.lineWidth = 2; g.strokeRect(226, 98, 60, 94); g.strokeRect(74, 56, 34, 146); g.strokeRect(394, 64, 34, 110); g.strokeRect(186, 242, 132, 20); g.strokeRect(192, 30, 132, 20);
      g.fillStyle = '#e9edf3'; g.font = '14px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('U1', 256, 146);
      if (!fini && tete) { g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(tete[0] - 14, tete[1]); g.lineTo(tete[0] + 14, tete[1]); g.moveTo(tete[0], tete[1] - 14); g.lineTo(tete[0], tete[1] + 14); g.stroke(); }
      if (fini) { g.fillStyle = '#5dff9a'; g.font = 'bold 18px monospace'; g.fillText('Routage terminé', 256, 220); }
    });
  }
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
  function woodTex() {
    return canvasTex(512, 256, function (g, w, h) {
      g.fillStyle = '#c08f58'; g.fillRect(0, 0, w, h);
      var r = rng(7);
      for (var i = 0; i < 70; i++) {
        g.strokeStyle = 'rgba(' + (60 + r() * 30) + ',35,10,' + (0.1 + r() * 0.18) + ')'; g.lineWidth = 1 + r() * 2;
        var y = r() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w / 3, y + r() * 10 - 5, w * 2 / 3, y + r() * 10 - 5, w, y + r() * 8 - 4); g.stroke();
      }
    });
  }
  function bluewallTex() {
    var t = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#1b3fbf'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(160,185,255,.35)'; g.lineWidth = 3;
      for (var x = 32; x < w; x += 64) for (var y = 32; y < h; y += 64) {
        g.beginPath(); g.moveTo(x - 8, y); g.lineTo(x + 8, y); g.moveTo(x, y - 8); g.lineTo(x, y + 8); g.stroke();
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 4);
    return t;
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
    var me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), m);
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
    slab(0.34, 0.24, 0.003, 0.012, mat(0x1c1f26, 0.9), 0.27, T + 0.0015, 0.13, scene);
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
    var glass = new THREE.Mesh(new THREE.LatheGeometry([[0.014, 0.0], [0.018, -0.012], [0.042, -0.03], [0.05, -0.055], [0.049, -0.08], [0.036, -0.1], [0, -0.106]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 32),
      mat(0xf0a8a8, 0.15, 0, { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(0.025, 0.33, 0); g.add(glass);
    bulbMat = mat(0xffd9a0, 0.4, 0, { emissive: 0xff9a4a, emissiveIntensity: 0 });
    limb([0.017, 0.315, 0], [0.025, 0.265, 0], 0.0018, bulbMat, g); limb([0.033, 0.315, 0], [0.025, 0.265, 0], 0.0018, bulbMat, g);
    g.position.set(0.595, T, -0.36); scene.add(g);
    g.traverse(function (o) { o.userData.keep = true; });
    toy(g, 'Lampe : allumer ou éteindre', 450, function (k) { glass.rotation.z = shake(k, 18) * 0.08; }, function () { lampOn = lampOn ? 0 : 1; if (!live) lampSet(lampOn, 0); });
    bulbLight = new THREE.PointLight(0xffa98a, 0, 2.6); bulbLight.position.set(0.62, T + 0.28, -0.3); scene.add(bulbLight);
    lampLight = new THREE.SpotLight(0xffd9b8, 0, 4, 0.8, 0.8, 1);          // plafonnier doux
    lampLight.position.set(-0.3, 2.3, 0.9); lampLight.target.position.set(0, T, 0);
    lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0005;
    scene.add(lampLight); scene.add(lampLight.target);
  }
  var lampOn = 1, lampK = 1;
  function lampSet(k, s) {
    lampK = k; var f = 1 + 0.03 * Math.sin(s * 11) * Math.sin(s * 2.7);          // léger scintillement du filament
    bulbLight.intensity = (isDark() ? 1.1 : 0.7) * k * f; bulbMat.emissiveIntensity = 1.2 * k * f;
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
      render();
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
  function shelf() {
    var wood = mat(0x7a5230, 0.7), Y = 1.55, base = Y + 0.0125;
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

    // Escape Race : petit robot blanc, 4 roues, capteurs à ultrasons à l'avant
    var esc = new THREE.Group(), wheels = [];
    slab(0.07, 0.11, 0.03, 0.01, white, 0, 0.032, 0, esc);
    [[-0.045, -0.035], [0.045, -0.035], [-0.045, 0.035], [0.045, 0.035]].forEach(function (p) {
      var w = cyl(0.02, 0.02, 0.014, black, p[0], 0.02, p[1], esc); w.rotation.z = Math.PI / 2;
      var hub = cyl(0.008, 0.008, 0.0145, mat(0xd33a30, 0.5), p[0], 0.02, p[1], esc); hub.rotation.z = Math.PI / 2;
      box(0.0145, 0.026, 0.004, mat(0xb9bec6, 0.4, 0.5), 0, 0, 0, hub).rotation.z = Math.PI / 2; wheels.push(w, hub);
    });
    box(0.05, 0.02, 0.004, mat(0x1d5fb0, 0.5), 0, 0.048, 0.056, esc);
    [-0.014, 0.014].forEach(function (x) { var e = cyl(0.0085, 0.0085, 0.012, metal, x, 0.048, 0.062, esc); e.rotation.x = Math.PI / 2; var d = cyl(0.005, 0.005, 0.002, black, x, 0.048, 0.0685, esc); d.rotation.x = Math.PI / 2; });
    esc.position.set(0.02, base, -0.35); esc.scale.setScalar(1.4); scene.add(esc); tag(esc, 'Escape Race', '#p-escape');
    // il regarde à gauche, à droite, et ses roues tournent
    var roll = 0;
    anim(esc, 0, function (a, s) {
      roll += a * 0.22; wheels.forEach(function (o) { o.rotation.x = roll; });
      esc.rotation.y = a * 0.38 * Math.sin(s * 1.4); esc.position.z = -0.35 + a * 0.012 * Math.sin(s * 2.8);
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
    var boss = cyl(0.225, 0.225, 0.03, mat(0xd6b98c, 0.9), 0, 0, 0, g); boss.rotation.x = Math.PI / 2;
    var face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.9 }));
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
    limb([-0.035, 0.12, 0], [0, 0.02, 0], 0.006, mat(0x1d4ed8, 0.7), g);
    limb([0.035, 0.12, 0], [0, 0.02, 0], 0.006, mat(0xd52b1e, 0.7), g);
    var d = cyl(0.042, 0.042, 0.008, gold, 0, -0.02, 0, g, 40); d.rotation.x = Math.PI / 2;
    put(new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0025, 8, 40), gold), 0, -0.02, 0.005, g);
    ball(0.005, gold, 0, 0.125, 0, g);
    g.position.set(0.51, 1.55, -0.435); scene.add(g); tag(g, "Champion des Yvelines (tir à l'arc)", '#medaille');
    // elle se balance autour de son clou
    anim(g, 0.25, function (a, s) { var r = a * 0.16 * Math.sin(s * 2.4); g.rotation.z = r; g.position.x = 0.51 + 0.125 * Math.sin(r); });
  }

  /* ---------- pièce, lumières ---------- */
  function room() {
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat(0x4a4e55, 0.95));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    put(new THREE.Mesh(new THREE.PlaneGeometry(6, 2.8), mat(0xe9e6df, 0.95)), 0, 1.4, -0.45, scene);
    var left = new THREE.Mesh(new THREE.PlaneGeometry(6, 2.8), new THREE.MeshStandardMaterial({ map: bluewallTex(), roughness: 0.9 }));
    left.rotation.y = Math.PI / 2; left.position.set(-1.3, 1.4, 1.5); scene.add(left);
    // table en bois
    var wood = new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.65 });
    box(2.2, 0.04, 0.8, wood, 0, T - 0.02, 0, scene);
    var legM = mat(0x7a5230, 0.7);
    [[-1.05, -0.35], [1.05, -0.35], [-1.05, 0.35], [1.05, 0.35]].forEach(function (p) { box(0.05, T - 0.04, 0.05, legM, p[0], (T - 0.04) / 2, p[1], scene); });
  }
  function lights() {
    hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.85); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xfff1dd, 1.0);
    sun.position.set(1.6, 2.6, 1.4); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.003;
    var c = sun.shadow.camera; c.left = -1.8; c.right = 1.8; c.top = 1.8; c.bottom = -1.8; c.near = 0.5; c.far = 7;
    scene.add(sun);
    focusL = new THREE.SpotLight(0xfff3e0, 0, 4, 0.3, 1, 1); scene.add(focusL); scene.add(focusL.target);
    glowL = new THREE.PointLight(0x7aa2ff, 0, 1.2); glowL.position.set(-0.28, T + 0.25, -0.05); scene.add(glowL);
    glowR = new THREE.PointLight(0x7aa2ff, 0, 1.2); glowR.position.set(0.28, T + 0.25, -0.05); scene.add(glowR);
  }
  // projecteur doux sur l'objet choisi
  var focusL, focusGoal = 0;
  function applyTheme() {
    var dark = isDark();
    scene.background = new THREE.Color(dark ? 0x0b1020 : 0xdfe9f5);
    hemi.intensity = dark ? 0.1 : 0.55;
    sun.intensity = dark ? 0.08 : 0.72; sun.color.setHex(dark ? 0x6a7cc0 : 0xfff1dd);
    lampLight.intensity = dark ? 0.9 : 0;
    if (applyTheme.dark !== dark) { applyTheme.dark = dark; lampOn = dark ? 1 : 0; lampSet(lampOn, 0); }   // allumée la nuit
    glowL.intensity = glowR.intensity = dark ? 0.5 : 0.12;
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
    return { az: 0.35 + yaw + (live ? Math.sin(tNow / 4000) * 0.01 : 0), el: 0.2 + pitch, r: 2.35 * Math.min(2.6, Math.max(1, 1.3 / aspect)), tx: -0.05, ty: 1.0, tz: -0.1, ox: 0, oy: 0 };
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
    focusGoal = focused ? (isDark() ? 0.75 : 0.25) : 0;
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
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.cursor = 'grab';
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 30);
    ray = new THREE.Raycaster(); mouse = new THREE.Vector2();
    room(); lights();
    monitorPole(); monitor(-0.325, 0.3, 0.2, pcbScreen()); monitor(0.325, 0.35, -0.2, robotScreen());
    keyboard(); mouseAndPad(); oscilloscope(); breadboardAndEsp(); solderingIron();
    lamp(); micro(); gamepad(); posters(); metaGlasses(); smartphone(); jinxGrenade(); jinxPop(); shelf(); target(); canadaFlag(); medal();
    scene.traverse(function (o) { if (o.isMesh && !o.userData.ghost) { o.castShadow = true; o.receiveShadow = true; } });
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
