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

  // zone de clic invisible, pour les objets trop fins à viser
  function hitZone(group, w, h, d, y, z) {
    box(w, h, d, new THREE.MeshBasicMaterial({ visible: false }), 0, y, z, group);
  }

  /* ---------- textures dessinées ---------- */
  function codeScreen(seed, accent) {
    var s = {};
    s.tex = canvasTex(512, 290, function (g, w, h) {
      s.draw = function (cursorOn) {
        g.fillStyle = '#0f1722'; g.fillRect(0, 0, w, h);
        var r = rng(seed), cols = ['#7aa2ff', '#9ad1a0', '#f2b880', '#c4b5fd', '#9aa7bd'], cx = 0, cy = 0;
        for (var i = 0; i < 22; i++) {
          var x = 24 + Math.floor(r() * 3) * 18, y = 18 + i * 12, n = 1 + Math.floor(r() * 4);
          for (var j = 0; j < n; j++) {
            var len = 20 + r() * 70;
            g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, len, 6); x += len + 8;
          }
          if (i === 13) { cx = x; cy = y; }
        }
        g.fillStyle = accent; g.fillRect(0, 0, w, 6);
        if (cursorOn) { g.fillStyle = '#e9edf3'; g.fillRect(cx + 2, cy - 2, 7, 10); }
      };
      s.draw(true);
    });
    s.on = true; screens.push(s);
    return s.tex;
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
  function psuTex() {
    return canvasTex(256, 96, function (g, w, h) {
      g.fillStyle = '#120808'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff4a3d'; g.font = 'bold 64px monospace'; g.textBaseline = 'middle'; g.fillText('12.00', 24, 36);
      g.fillStyle = '#5dff9a'; g.font = 'bold 22px monospace'; g.fillText('0.35 A', 150, 78);
    });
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
  function podTex() {
    return canvasTex(128, 96, function (g, w, h) {
      g.fillStyle = '#0d1522'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d2c47'; g.fillRect(0, 0, w, 14);
      g.fillStyle = '#7aa2ff'; g.fillRect(6, 5, 40, 4);
      g.fillStyle = '#34415c'; g.fillRect(8, 22, 34, 34);
      g.fillStyle = '#9aa7bd';
      for (var i = 0; i < 3; i++) g.fillRect(52, 24 + i * 12, 60 - i * 10, 5);
      g.fillStyle = '#34415c'; g.fillRect(8, 68, w - 16, 4);
      g.fillStyle = '#7aa2ff'; g.fillRect(8, 68, 56, 4);
    });
  }
  function segTex() {
    return canvasTex(64, 64, function (g, w, h) {
      g.fillStyle = '#bfc3c8'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#8c9199'; g.font = 'bold 56px monospace'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('88', w / 2, h / 2 + 2);
    });
  }

  /* ---------- objets du bureau ---------- */
  function monitor(x, ry, tex) {
    var g = new THREE.Group(), body = mat(0x15181d, 0.45), stand = mat(0x20242b, 0.45, 0.4);
    rbox(0.54, 0.31, 0.022, 0.008, body, 0, 0, 0, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.28), screenMat(tex)), 0, 0.004, 0.0115, g);
    box(0.006, 0.004, 0.002, mat(0x2fd06a, 0.4, 0, { emissive: 0x2fd06a, emissiveIntensity: 0.8 }), 0.24, -0.146, 0.0115, g);
    rbox(0.05, 0.08, 0.012, 0.004, stand, 0, -0.195, -0.016, g);
    slab(0.2, 0.15, 0.008, 0.04, stand, 0, -0.231, 0.03, g);
    g.position.set(x, T + 0.235, -0.22); g.rotation.y = ry;
    scene.add(g); tag(g, 'CV', '#cv');
    return g;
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
    var keys = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x16204a, 0.5, 0, { emissive: 0x1a3cff, emissiveIntensity: 0.45 }), count), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), n = 0;
    rows.forEach(function (row, ri) {
      var x = -7.5 * P;
      row.forEach(function (w) {
        m4.compose(new THREE.Vector3(x + w * P / 2, 0.0205, (ri - 2) * P), q, new THREE.Vector3(w * P - 0.0016, 0.009, P - 0.0016));
        keys.setMatrixAt(n++, m4); x += w * P;
      });
    });
    g.add(keys);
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
    popBox(0.82, T + 0.25, -0.16);
    cable([[0.9, T + 0.2, -0.32], [0.95, T + 0.1, -0.4], [0.95, T - 0.2, -0.42]], 0.003, mat(0x0c0c0e, 0.7));
  }
  // boîte de figurine : carton blanc et fenêtre
  function popBox(x, y, z) {
    var g = new THREE.Group(), face = canvasTex(128, 176, function (c, w, h) {
      c.fillStyle = '#eceef1'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#23262e'; c.fillRect(14, 34, w - 28, 104);
      c.fillStyle = '#38b6e0'; c.fillRect(0, 0, w, 10);
      c.fillStyle = '#16181d'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('JINX', w / 2, 157);
    });
    rbox(0.1, 0.14, 0.08, 0.002, mat(0xeceef1, 0.6), 0, 0.07, 0, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.098, 0.137), new THREE.MeshStandardMaterial({ map: face, roughness: 0.5 })), 0, 0.07, 0.0406, g);
    g.position.set(x, y, z); g.rotation.y = 0.25; scene.add(g);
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
    g.position.set(0.7, T, 0.26); g.rotation.y = -0.1; scene.add(g); tag(g, 'Projets personnels', '#perso');
    var e = new THREE.Group();
    box(0.052, 0.003, 0.028, mat(0x16181d, 0.5), 0, 0.0015, 0, e);
    box(0.018, 0.003, 0.016, mat(0xbfc4cc, 0.3, 0.8), -0.012, 0.0045, 0, e);
    box(0.045, 0.007, 0.002, mat(0x0a0a0a, 0.6), 0.002, 0.0035, 0.012, e);
    box(0.045, 0.007, 0.002, mat(0x0a0a0a, 0.6), 0.002, 0.0035, -0.012, e);
    e.position.set(0.93, T, 0.3); e.rotation.y = 0.7; scene.add(e); tag(e, 'Projets personnels', '#perso');
  }
  function solderingIron() {
    var g = new THREE.Group();
    slab(0.05, 0.05, 0.016, 0.006, mat(0x30343b, 0.5, 0.3), 0, 0.008, 0, g);
    var h = cyl(0.011, 0.011, 0.12, mat(0x1c1c1f, 0.6), -0.03, 0.03, 0, g); h.rotation.z = Math.PI / 2;
    var s = cyl(0.004, 0.004, 0.07, mat(0xb9bec6, 0.3, 0.8), 0.06, 0.03, 0, g); s.rotation.z = Math.PI / 2;
    var t = cyl(0.0006, 0.003, 0.02, mat(0xd9dde3, 0.2, 0.9), 0.105, 0.03, 0, g); t.rotation.z = -Math.PI / 2;
    cable([[-0.09, 0.03, 0], [-0.14, 0.01, 0.03], [-0.2, 0.003, 0.06]], 0.003, mat(0x1c1c1f, 0.7), g);
    g.position.set(0.48, T, 0.3); g.rotation.y = 0.5; scene.add(g);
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
    bulbLight = new THREE.PointLight(0xffa98a, 0, 2.6); bulbLight.position.set(0.62, T + 0.28, -0.3); scene.add(bulbLight);
    lampLight = new THREE.SpotLight(0xffd9b8, 0, 4, 0.8, 0.8, 1);          // plafonnier doux
    lampLight.position.set(-0.3, 2.3, 0.9); lampLight.target.position.set(0, T, 0);
    lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0005;
    scene.add(lampLight); scene.add(lampLight.target);
  }
  // micro sur son bras court
  function micro() {
    var g = new THREE.Group(), black = mat(0x121214, 0.75), met = mat(0x2a2c31, 0.4, 0.4);
    cyl(0.045, 0.048, 0.012, met, 0, 0.006, 0, g); limb([0, 0.01, 0], [0, 0.09, 0], 0.006, met, g);
    var b = cyl(0.03, 0.03, 0.13, black, 0.01, 0.115, 0.01, g); b.rotation.set(Math.PI / 2 - 0.35, 0, -0.5);
    g.position.set(-0.97, T, -0.2); scene.add(g);
  }
  // manette bleue
  function gamepad() {
    var g = new THREE.Group(), blue = mat(0x1c4fc4, 0.45), dark = mat(0x15171c, 0.5);
    var body = ball(0.05, blue, 0, 0.022, 0, g); body.scale.set(1.25, 0.4, 0.75);
    [-1, 1].forEach(function (s) { var h = ball(0.026, blue, s * 0.052, 0.019, 0.032, g); h.scale.set(0.85, 0.7, 1.5); h.rotation.y = s * 0.35; });
    [[-0.036, -0.01], [0.018, 0.012]].forEach(function (p) { cyl(0.007, 0.005, 0.01, dark, p[0], 0.043, p[1], g); cyl(0.009, 0.009, 0.003, dark, p[0], 0.049, p[1], g); });
    box(0.018, 0.003, 0.006, dark, -0.018, 0.042, 0.012, g); box(0.006, 0.003, 0.018, dark, -0.018, 0.042, 0.012, g);
    [[0.036, -0.018], [0.036, -0.002], [0.028, -0.01], [0.044, -0.01]].forEach(function (p) { cyl(0.0035, 0.0035, 0.004, dark, p[0], 0.041, p[1], g); });
    g.position.set(-0.36, T, 0.24); g.rotation.y = 0.3; scene.add(g);
  }
  // affiche en noir et blanc : cases et lignes de vitesse (dessin original)
  function poster() {
    var tex = canvasTex(384, 512, function (g, w, h) {
      var r = rng(31); g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h);
      [[16, 16, 352, 190], [16, 222, 168, 274], [200, 222, 168, 128], [200, 366, 168, 130]].forEach(function (c, i) {
        g.save(); g.beginPath(); g.rect(c[0], c[1], c[2], c[3]); g.clip();
        var cx = c[0] + c[2] * (0.35 + r() * 0.3), cy = c[1] + c[3] * (0.35 + r() * 0.3);
        if (i === 1) { g.fillStyle = '#15161a'; g.fillRect(c[0], c[1], c[2], c[3]); }
        g.strokeStyle = i === 1 ? '#f4f3ee' : '#15161a';
        for (var k = 0; k < 90; k++) { var a = r() * 6.283, d = 40 + r() * 40; g.lineWidth = 0.6 + r() * 3; g.beginPath(); g.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.lineTo(cx + Math.cos(a) * 420, cy + Math.sin(a) * 420); g.stroke(); }
        g.restore(); g.strokeStyle = '#15161a'; g.lineWidth = 5; g.strokeRect(c[0], c[1], c[2], c[3]);
      });
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    m.rotation.y = Math.PI / 2; m.position.set(-1.29, 1.4, 0.1); scene.add(m);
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
    g.position.set(-0.88, T, 0.27); scene.add(g); tag(g, 'Contact et réseaux', '#contact'); hitZone(g, 0.13, 0.15, 0.1, 0.075, -0.04);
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
    g.position.set(-0.5, T, 0.24); scene.add(g); grenade = g;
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
  function loadPop(cb) {
    if (window.POP_JINX) { cb(); return; }
    var sc = document.createElement('script'); sc.src = 'assets/pop-jinx.js'; sc.onload = cb; sc.onerror = function () {}; document.head.appendChild(sc);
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
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.045), screenMat(podTex())), 0, 0.099, 0.0095, g);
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
    jinxPopSimple(holder);
    loadPop(function () {
      if (!window.POP_JINX || !scene) return;
      var d = window.POP_JINX, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(decode(d.p, Float32Array), 3));
      geo.setIndex(new THREE.BufferAttribute(decode(d.i, Uint16Array), 1));
      geo.setAttribute('color', new THREE.BufferAttribute(decode(d.c, Uint8Array), 3, true));
      geo.computeVertexNormals();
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
    for (var l = 0; l < 6; l++) cyl(0.003, 0.003, 0.008, mat(0xd33a30, 0.3, 0, { emissive: 0x551010, emissiveIntensity: 0.5 }), -0.06, 0.03, -0.045 + l * 0.015, bot);
    box(0.03, 0.02, 0.016, mat(0x9aa0a8, 0.5), 0.038, 0.04, 0.05, bot);
    slab(0.04, 0.016, 0.004, 0.002, mat(0x2f9a5a, 0.5), 0.045, 0.048, 0.066, bot);
    var wL = cyl(0.014, 0.014, 0.012, white, -0.058, 0.014, -0.02, bot), wR = cyl(0.014, 0.014, 0.012, white, 0.058, 0.014, -0.02, bot);
    wL.rotation.z = wR.rotation.z = Math.PI / 2;
    bot.position.set(-0.72, base, -0.35); bot.scale.setScalar(1.4); scene.add(bot); tag(bot, "L'oscillo bot", '#p-cachan');

    // iPod OK Computer Edition : boîtier rectangulaire, écran couleur, 6 boutons
    var ipod = new THREE.Group();
    rbox(0.062, 0.1, 0.012, 0.006, mat(0xdde0e5, 0.35, 0.4), 0, 0.05, 0, ipod);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.036), screenMat(podTex())), 0, 0.072, 0.0062, ipod);
    for (var b = 0; b < 6; b++) { var bt = cyl(0.0058, 0.0058, 0.002, mat(0x2a2d33, 0.5), -0.015 + (b % 3) * 0.015, 0.03 - Math.floor(b / 3) * 0.015, 0.0065, ipod); bt.rotation.x = Math.PI / 2; }
    ipod.position.set(-0.54, base, -0.35); ipod.rotation.y = 0.15; ipod.scale.setScalar(1.4); scene.add(ipod); tag(ipod, 'iPod OK Computer Edition', '#p-ipod'); swapParts(ipod, ipodReal);

    // Domostore : volet roulant qui se ferme selon la luminosité
    var shut = new THREE.Group(), frameM = mat(0x30343b, 0.5), slat = mat(0xcfd3d8, 0.5);
    box(0.11, 0.02, 0.034, frameM, 0, 0.11, 0, shut);
    box(0.008, 0.1, 0.03, frameM, -0.051, 0.055, 0, shut); box(0.008, 0.1, 0.03, frameM, 0.051, 0.055, 0, shut);
    box(0.1, 0.006, 0.03, frameM, 0, 0.003, 0, shut);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.094, 0.09), mat(0xbfe3f5, 0.2, 0, { transparent: true, opacity: 0.45, side: THREE.DoubleSide })), 0, 0.055, -0.004, shut);
    for (var s = 0; s < 6; s++) box(0.094, 0.009, 0.012, slat, 0, 0.098 - s * 0.0105, 0.002, shut);
    box(0.018, 0.012, 0.006, mat(0x1d6b3a, 0.5), 0.058, 0.02, 0.014, shut);
    shut.position.set(-0.36, base, -0.35); shut.scale.setScalar(1.4); scene.add(shut); tag(shut, 'Domostore', '#p-domostore');

    // thermomètre : plaque d'essai bleue, 3 bornes, afficheur à 2 chiffres
    var thermo = new THREE.Group(), blue = mat(0x2a3a9a, 0.5);
    rbox(0.1, 0.15, 0.008, 0.005, blue, 0, 0.075, 0, thermo);
    box(0.085, 0.1, 0.003, mat(0xf2f2ee, 0.6), 0, 0.07, 0.0055, thermo);
    [[-0.03, 0x111111], [0, 0xd33a30], [0.03, 0x2fb36a]].forEach(function (p) { var po = cyl(0.0055, 0.0055, 0.008, mat(p[1], 0.4, 0.3), p[0], 0.135, 0.008, thermo); po.rotation.x = Math.PI / 2; });
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.032), mat(0xffffff, 0.5, 0, { map: segTex() })), -0.022, 0.035, 0.0075, thermo);
    box(0.012, 0.032, 0.004, black, 0.012, 0.075, 0.0075, thermo); box(0.012, 0.022, 0.004, black, 0.012, 0.045, 0.0075, thermo); box(0.01, 0.04, 0.004, black, 0.03, 0.06, 0.0075, thermo);
    [[0xd33a30, -0.03, 0.06], [0xf2c230, 0.0, 0.052], [0xf08a2a, 0.022, 0.092], [0x2a6fd0, -0.012, 0.085], [0x2fb36a, 0.035, 0.03]].forEach(function (w) { box(0.026, 0.002, 0.002, mat(w[0], 0.6), w[1], w[2], 0.0085, thermo).rotation.z = 0.5; });
    thermo.position.set(-0.17, base, -0.35); thermo.rotation.x = -0.2; thermo.scale.setScalar(1.4); scene.add(thermo); tag(thermo, 'Thermomètre numérique', '#p-thermo');

    // Escape Race : petit robot blanc, 4 roues, capteurs à ultrasons à l'avant
    var esc = new THREE.Group();
    slab(0.07, 0.11, 0.03, 0.01, white, 0, 0.032, 0, esc);
    [[-0.045, -0.035], [0.045, -0.035], [-0.045, 0.035], [0.045, 0.035]].forEach(function (p) {
      var w = cyl(0.02, 0.02, 0.014, black, p[0], 0.02, p[1], esc); w.rotation.z = Math.PI / 2;
      var hub = cyl(0.008, 0.008, 0.0145, mat(0xd33a30, 0.5), p[0], 0.02, p[1], esc); hub.rotation.z = Math.PI / 2;
    });
    box(0.05, 0.02, 0.004, mat(0x1d5fb0, 0.5), 0, 0.048, 0.056, esc);
    [-0.014, 0.014].forEach(function (x) { var e = cyl(0.0085, 0.0085, 0.012, metal, x, 0.048, 0.062, esc); e.rotation.x = Math.PI / 2; var d = cyl(0.005, 0.005, 0.002, black, x, 0.048, 0.0685, esc); d.rotation.x = Math.PI / 2; });
    esc.position.set(0.02, base, -0.35); esc.scale.setScalar(1.4); scene.add(esc); tag(esc, 'Escape Race', '#p-escape');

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

    // BIP 2026 : bras orange qui porte un panneau solaire
    var arm = new THREE.Group(), org = mat(0xe8590c, 0.45);
    cyl(0.024, 0.03, 0.026, org, 0, 0.013, 0, arm);
    limb([0, 0.026, 0], [0.006, 0.07, 0], 0.01, org, arm); ball(0.0115, black, 0.006, 0.07, 0, arm);
    limb([0.006, 0.07, 0], [-0.004, 0.112, 0.004], 0.009, org, arm); ball(0.0105, black, -0.004, 0.112, 0.004, arm);
    var head = new THREE.Group();
    box(0.05, 0.005, 0.05, white, 0, 0, 0, head); box(0.042, 0.003, 0.042, mat(0x24348a, 0.25, 0.3), 0, 0.006, 0, head);
    head.position.set(-0.004, 0.128, 0.008); head.rotation.set(0.7, 0, 0.25); arm.add(head);
    arm.position.set(0.335, base, -0.35); arm.scale.setScalar(1.25); scene.add(arm); tag(arm, 'Suiveur solaire et onduleur', '#p-bip'); hitZone(arm, 0.06, 0.15, 0.06, 0.075, 0);
  }

  function target() {
    var g = new THREE.Group();
    var boss = cyl(0.225, 0.225, 0.03, mat(0xd6b98c, 0.9), 0, 0, 0, g); boss.rotation.x = Math.PI / 2;
    var face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.9 }));
    face.position.z = 0.0155; g.add(face);
    g.position.set(0.85, 1.55, -0.435); scene.add(g); tag(g, "Tir à l'arc", '#experience');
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
    var g = new THREE.Group();
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), 0, 0, 0, g);
    g.position.set(-1.08, 1.32, -0.44); scene.add(g); tag(g, 'Échange au Canada', '#canada');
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
    bulbLight.intensity = dark ? 1.1 : 0.15;
    bulbMat.emissiveIntensity = dark ? 1 : 0;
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
    '#academiques': [-0.3, 0.16, 0.62], '#perso': [0.25, 0.62, 0.7], '#cv': [0.12, 0.08, 0.72], '#contact': [0.35, 0.12, 0.55],
    '#experience': [-0.22, 0.04, 0.72], '#medaille': [0.2, 0.05, 0.6], '#canada': [0.25, 0.03, 0.72],
    '#p-ultrason': [0.3, 0.3, 0.6], '#p-bip': [-0.3, 0.1, 0.66], '#p-cachan': [0.35, 0.34, 0.6], '#p-escape': [0.3, 0.2, 0.6],
    '#p-thermo': [0.15, 0.06, 0.66], '#p-ipod': [0.25, 0.06, 0.6], '#p-domostore': [-0.2, 0.08, 0.66]
  };
  // vue rapprochée : l'objet est centré dans la place que la fenêtre laisse libre, et remplit cette place
  function focusView(g) {
    var s = size(), box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3());
    var v = VUES[g.userData.href] || [0.15, 0.12, 0.6], wide = s.w > 760;
    var pw = wide ? panel.offsetWidth + 16 : 0, ph = wide ? 0 : panel.offsetHeight;
    var fw = s.w - pw, fh = s.h - ph, k = s.h / (2 * Math.tan(camera.fov * Math.PI / 360));
    var r = k * Math.max(d.x / (fw * v[2]), (d.y + d.z * Math.sin(v[1])) / (fh * v[2])) + d.z / 2;
    focusL.position.set(c.x - 0.35, c.y + 0.55, c.z + 1.3); focusL.target.position.copy(c);
    focusL.angle = Math.min(0.6, Math.max(0.16, Math.atan(Math.max(d.x, d.y) * 1.2 / 1.45)));
    return { az: v[0] + spin.az, el: v[1] + spin.el, r: Math.max(0.5, r), tx: c.x, ty: c.y, tz: c.z, ox: pw / 2, oy: ph / 2 };
  }
  function goTo(to) {
    tween = { from: view ? copy(view) : defaultView(), to: to, t0: null, dur: 800 };
    render();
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
    if (osc) { osc.draw(now / 1000); osc.tex.needsUpdate = true; }
    var on = Math.floor(now / 500) % 2 === 0;
    screens.forEach(function (s) { if (s.on !== on) { s.on = on; s.draw(on); s.tex.needsUpdate = true; } });
    if (ledMesh) ledMesh.material.emissiveIntensity = Math.floor(now / 600) % 2 ? 0.1 : 1.0;
    if (grenade) grenade.rotation.y = now / 2500;
    if (pop && spinStart !== null) {
      var k = Math.min(1, (now - spinStart) / 900);
      pop.rotation.y = 0.45 + (1 - Math.pow(1 - k, 3)) * Math.PI * 2;
      if (k >= 1) spinStart = null;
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
      // pas d'objet pour cette fiche (FabLab) : on garde l'objet en cours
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
    for (var o = hit.object; o; o = o.parent) if (o.userData && (o.userData.href || o.userData.spin)) return o;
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
    monitor(-0.28, 0.1, codeScreen(11, '#7aa2ff')); monitor(0.28, -0.1, codeScreen(23, '#d63a2f'));
    keyboard(); mouseAndPad(); oscilloscope(); breadboardAndEsp(); solderingIron();
    lamp(); micro(); gamepad(); poster(); metaGlasses(); jinxGrenade(); jinxPop(); shelf(); target(); canadaFlag(); medal();
    scene.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    live = !reduced;
    bind(); resize(); applyTheme();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(host); else window.addEventListener('resize', resize);
  }

  function check() {
    if (root.getAttribute('data-world') !== '2') { live = false; if (focused) closeFocus(true); return; }
    if (failed) return;
    if (!inited) init();
    else { live = !reduced; resize(); applyTheme(); }
  }
  new MutationObserver(function () { check(); if (inited) applyTheme(); }).observe(root, { attributes: true, attributeFilter: ['data-world', 'data-theme'] });
  check();
})();
