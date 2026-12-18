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
  var hemi, sun, lampLight, glowL, glowR, bulbMat;
  var clickables = [], hovered = null;
  var yaw = 0, pitch = 0;       // décalages de la caméra (glisser pour tourner)
  var ray, mouse;
  var osc, screens = [], ledMesh, grenade;                 // éléments animés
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
      g.fillStyle = '#9a6b3f'; g.fillRect(0, 0, w, h);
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

  /* ---------- objets du bureau ---------- */
  function monitor(x, ry, tex) {
    var g = new THREE.Group();
    box(0.54, 0.31, 0.02, mat(0x15181d, 0.5), 0, 0, 0, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.28), screenMat(tex)), 0, 0, 0.0105, g);
    cyl(0.012, 0.012, 0.08, mat(0x20242b, 0.5, 0.4), 0, -0.2, -0.012, g);
    box(0.2, 0.008, 0.14, mat(0x20242b, 0.5, 0.4), 0, -0.231, 0.02, g);
    g.position.set(x, T + 0.235, -0.22); g.rotation.y = ry;
    scene.add(g); tag(g, 'CV', '#cv');
    return g;
  }
  function keyboard() {
    var g = new THREE.Group(), keyM = mat(0x2a2b31, 0.6);
    box(0.29, 0.018, 0.1, mat(0x141418, 0.6), 0, 0.009, 0, g);
    var inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0175, 0.008, 0.0175), keyM, 70), m4 = new THREE.Matrix4(), n = 0;
    for (var r = 0; r < 5; r++) for (var c = 0; c < 14; c++) {
      m4.makeTranslation(-0.1332 + c * 0.0205, 0.021, -0.041 + r * 0.0205); inst.setMatrixAt(n++, m4);
    }
    g.add(inst);
    g.position.set(-0.05, T, 0.13); scene.add(g);
  }
  function mouseAndPad() {
    box(0.34, 0.002, 0.24, mat(0x1c1f26, 0.9), 0.27, T + 0.001, 0.13, scene);
    var g = new THREE.Group(), body = ball(0.03, mat(0x0e0e10, 0.4), 0, 0.016, 0, g);
    body.scale.set(0.95, 0.55, 1.55);
    box(0.004, 0.002, 0.04, mat(0x00ff66, 0.4, 0, { emissive: 0x00ff66, emissiveIntensity: 0.6 }), 0, 0.027, -0.005, g);
    g.position.set(0.27, T + 0.002, 0.13); scene.add(g);
  }
  function oscilloscope() {
    var g = new THREE.Group();
    box(0.32, 0.16, 0.37, mat(0xcfd3d8, 0.6), 0, 0.08, 0, g);
    box(0.32, 0.16, 0.01, mat(0x2b2f36, 0.5), 0, 0.08, 0.185, g);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.09), screenMat(oscTex())), -0.07, 0.095, 0.1905, g);
    for (var i = 0; i < 4; i++) {
      var k = cyl(0.011, 0.011, 0.014, mat(0x9aa0a8, 0.4, 0.5), 0.045 + (i % 2) * 0.05, 0.115 - Math.floor(i / 2) * 0.045, 0.197, g);
      k.rotation.x = Math.PI / 2;
    }
    for (var j = 0; j < 2; j++) { var b = cyl(0.007, 0.007, 0.012, mat(0xd8b64a, 0.4, 0.6), -0.1 + j * 0.05, 0.03, 0.196, g); b.rotation.x = Math.PI / 2; }
    g.position.set(0.8, T, -0.17); scene.add(g); tag(g, 'Projets académiques', '#academiques');
    // alimentation de labo posée dessus
    var p = new THREE.Group();
    box(0.22, 0.09, 0.3, mat(0x2e333b, 0.5), 0, 0.045, 0, p);
    put(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.0375), screenMat(psuTex())), -0.04, 0.056, 0.1505, p);
    var a = cyl(0.007, 0.007, 0.012, mat(0xd33a30, 0.4, 0.4), 0.05, 0.022, 0.155, p); a.rotation.x = Math.PI / 2;
    var c = cyl(0.007, 0.007, 0.012, mat(0x111111, 0.4, 0.4), 0.075, 0.022, 0.155, p); c.rotation.x = Math.PI / 2;
    p.position.set(0.8, T + 0.16, -0.17); scene.add(p);
  }
  function breadboardAndEsp() {
    var g = new THREE.Group();
    box(0.17, 0.01, 0.07, mat(0xe9e9e4, 0.7), 0, 0.005, 0, g);
    var top = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07), new THREE.MeshStandardMaterial({ map: boardTex(), roughness: 0.7 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.0102; g.add(top);
    box(0.045, 0.003, 0.003, mat(0xd33a30), -0.02, 0.0125, 0.008, g);
    box(0.003, 0.003, 0.03, mat(0x2a6fd0), 0.02, 0.0125, -0.005, g);
    box(0.05, 0.003, 0.003, mat(0xf2c230), 0.03, 0.0125, -0.018, g);
    ledMesh = cyl(0.004, 0.004, 0.008, mat(0xd33a30, 0.3, 0, { emissive: 0x551010, emissiveIntensity: 0.6 }), -0.05, 0.014, -0.01, g);
    ledMesh.userData.keep = true;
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
    box(0.05, 0.016, 0.05, mat(0x30343b, 0.5, 0.3), 0, 0.008, 0, g);
    var h = cyl(0.011, 0.011, 0.12, mat(0x1c1c1f, 0.6), -0.03, 0.03, 0, g); h.rotation.z = Math.PI / 2;
    var s = cyl(0.004, 0.004, 0.07, mat(0xb9bec6, 0.3, 0.8), 0.06, 0.03, 0, g); s.rotation.z = Math.PI / 2;
    var t = cyl(0.0006, 0.003, 0.02, mat(0xd9dde3, 0.2, 0.9), 0.105, 0.03, 0, g); t.rotation.z = -Math.PI / 2;
    g.position.set(0.48, T, 0.3); g.rotation.y = 0.5; scene.add(g);
  }
  function lamp() {
    var g = new THREE.Group(), dark = mat(0x23262d, 0.5, 0.4);
    cyl(0.07, 0.08, 0.015, dark, 0, 0.0075, 0, g);
    cyl(0.006, 0.006, 0.32, dark, 0, 0.175, 0, g);
    var arm = cyl(0.006, 0.006, 0.18, dark, 0.09, 0.335, 0, g); arm.rotation.z = Math.PI / 2;
    var shadeM = mat(0xe8e4dc, 0.6, 0, { side: THREE.DoubleSide });
    cyl(0.02, 0.06, 0.07, shadeM, 0.18, 0.31, 0, g, 28).geometry = new THREE.CylinderGeometry(0.02, 0.06, 0.07, 28, 1, true);
    bulbMat = mat(0xfff2cf, 0.4, 0, { emissive: 0xffd9a0, emissiveIntensity: 0 });
    ball(0.02, bulbMat, 0.18, 0.285, 0, g);
    g.position.set(-0.95, T, -0.25); scene.add(g);
    lampLight = new THREE.SpotLight(0xffd9a0, 0, 4, 0.95, 0.5, 1);
    lampLight.position.set(-0.77, T + 0.285, -0.25);
    lampLight.target.position.set(-0.5, T, 0.05);
    lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024);
    scene.add(lampLight); scene.add(lampLight.target);
  }
  function metaGlasses() {
    var g = new THREE.Group(), black = mat(0x0c0c0e, 0.35);
    cyl(0.035, 0.038, 0.008, mat(0x2a2d33, 0.5, 0.3), 0, 0.004, 0, g);
    cyl(0.005, 0.005, 0.09, mat(0x2a2d33, 0.5, 0.3), 0, 0.05, 0, g);
    var f = new THREE.Group();
    box(0.05, 0.036, 0.006, black, -0.03, 0, 0, f); box(0.05, 0.036, 0.006, black, 0.03, 0, 0, f);
    box(0.012, 0.006, 0.006, black, 0, 0.008, 0, f);
    box(0.004, 0.004, 0.06, black, -0.056, 0.01, -0.03, f); box(0.004, 0.004, 0.06, black, 0.056, 0.01, -0.03, f);
    f.position.set(0, 0.11, 0.0); g.add(f);
    g.position.set(-0.88, T, 0.27); scene.add(g); tag(g, 'Contact et réseaux', '#contact');
  }
  function jinxGrenade() {
    var g = new THREE.Group();
    ball(0.035, mat(0x38b6e0, 0.35, 0.3), 0, 0.035, 0, g);
    cyl(0.0375, 0.0375, 0.01, mat(0xf050a0, 0.4), 0, 0.035, 0, g);
    cyl(0.012, 0.012, 0.014, mat(0x4a4f58, 0.4, 0.6), 0, 0.074, 0, g);
    for (var i = 0; i < 4; i++) box(0.007, 0.01, 0.004, mat(0xffffff, 0.5), -0.0135 + i * 0.009, 0.022, 0.034, g);
    g.position.set(-0.64, T, 0.2); scene.add(g); grenade = g;
  }
  function jinxPop() {
    var g = new THREE.Group(), blue = mat(0x59c8f0, 0.5);
    box(0.05, 0.008, 0.05, mat(0xf2f2f2, 0.6), 0, 0.004, 0, g);
    cyl(0.015, 0.017, 0.04, mat(0x2b3a67, 0.6), 0, 0.028, 0, g);
    ball(0.027, mat(0xf1d7c8, 0.6), 0, 0.075, 0, g);
    ball(0.004, mat(0xf050a0, 0.4), -0.01, 0.076, 0.025, g); ball(0.004, mat(0xf050a0, 0.4), 0.01, 0.076, 0.025, g);
    cyl(0.004, 0.004, 0.1, blue, -0.03, 0.04, 0.0, g); cyl(0.004, 0.004, 0.1, blue, 0.03, 0.04, 0.0, g);
    g.position.set(-0.78, T, -0.02); scene.add(g);
  }

  /* ---------- étagère avec les modèles de projets ---------- */
  function shelf() {
    var wood = mat(0x7a5230, 0.7), Y = 1.55;
    box(1.3, 0.025, 0.2, wood, -0.25, Y, -0.35, scene);
    box(0.02, 0.07, 0.15, mat(0x2a2d33, 0.5, 0.4), -0.8, Y - 0.045, -0.36, scene);
    box(0.02, 0.07, 0.15, mat(0x2a2d33, 0.5, 0.4), 0.3, Y - 0.045, -0.36, scene);
    var base = Y + 0.0125;

    var bot = new THREE.Group();   // oscillo bot : robot suiveur de ligne
    box(0.1, 0.025, 0.13, mat(0x16181d, 0.5), 0, 0.03, 0, bot);
    box(0.09, 0.008, 0.012, mat(0xd33a30, 0.5), 0, 0.02, 0.07, bot);
    var w1 = cyl(0.02, 0.02, 0.012, mat(0x0a0a0a, 0.8), -0.056, 0.02, -0.03, bot), w2 = cyl(0.02, 0.02, 0.012, mat(0x0a0a0a, 0.8), 0.056, 0.02, -0.03, bot);
    w1.rotation.z = w2.rotation.z = Math.PI / 2;
    box(0.04, 0.012, 0.05, mat(0x2a6fd0, 0.5), 0, 0.05, -0.01, bot);
    bot.position.set(-0.72, base, -0.35); bot.scale.setScalar(1.4); scene.add(bot); tag(bot, "L'oscillo bot", '#p-cachan');

    var ipod = new THREE.Group();  // iPod OK Computer Edition
    box(0.062, 0.1, 0.012, mat(0xe4e6ea, 0.35, 0.3), 0, 0.05, 0, ipod);
    box(0.048, 0.034, 0.002, mat(0x101820, 0.3), 0, 0.075, 0.0065, ipod);
    var wheel = cyl(0.019, 0.019, 0.002, mat(0xc9ccd2, 0.4), 0, 0.03, 0.0065, ipod); wheel.rotation.x = Math.PI / 2;
    var cen = cyl(0.007, 0.007, 0.003, mat(0xe4e6ea, 0.4), 0, 0.03, 0.0072, ipod); cen.rotation.x = Math.PI / 2;
    ipod.position.set(-0.54, base, -0.35); ipod.scale.setScalar(1.4); ipod.rotation.y = 0.15; scene.add(ipod); tag(ipod, 'iPod OK Computer Edition', '#p-ipod');

    var shut = new THREE.Group();  // Domostore : volet roulant
    box(0.1, 0.012, 0.03, mat(0x30343b, 0.5), 0, 0.1, 0, shut);
    for (var i = 0; i < 7; i++) box(0.09, 0.009, 0.014, mat(0xcfd3d8, 0.5), 0, 0.09 - i * 0.011, 0, shut);
    box(0.008, 0.1, 0.03, mat(0x30343b, 0.5), -0.05, 0.055, 0, shut); box(0.008, 0.1, 0.03, mat(0x30343b, 0.5), 0.05, 0.055, 0, shut);
    shut.position.set(-0.36, base, -0.35); shut.scale.setScalar(1.4); scene.add(shut); tag(shut, 'Domostore', '#p-domostore');

    var thermo = new THREE.Group(); // thermomètre à afficheurs 7 segments
    box(0.11, 0.008, 0.06, mat(0x1d6b3a, 0.5), 0, 0.012, 0, thermo);
    for (var d = 0; d < 2; d++) {
      box(0.03, 0.014, 0.04, mat(0x101010, 0.4), -0.022 + d * 0.036, 0.023, 0, thermo);
      box(0.018, 0.002, 0.024, mat(0xff3b30, 0.3, 0, { emissive: 0xff3b30, emissiveIntensity: 0.7 }), -0.022 + d * 0.036, 0.031, 0, thermo);
    }
    thermo.position.set(-0.17, base, -0.35); thermo.scale.setScalar(1.4); scene.add(thermo); tag(thermo, 'Thermomètre numérique', '#p-thermo');

    var esc = new THREE.Group();   // Escape Race : robot à deux capteurs à ultrasons
    box(0.1, 0.02, 0.13, mat(0xb98a54, 0.7), 0, 0.03, 0, esc);
    for (var s = 0; s < 2; s++) {
      var eye = cyl(0.014, 0.014, 0.012, mat(0xcfd3d8, 0.3, 0.6), -0.026 + s * 0.052, 0.05, 0.07, esc); eye.rotation.x = Math.PI / 2;
    }
    var w3 = cyl(0.018, 0.018, 0.012, mat(0x0a0a0a, 0.8), -0.056, 0.018, -0.03, esc), w4 = cyl(0.018, 0.018, 0.012, mat(0x0a0a0a, 0.8), 0.056, 0.018, -0.03, esc);
    w3.rotation.z = w4.rotation.z = Math.PI / 2;
    esc.position.set(0.02, base, -0.35); esc.scale.setScalar(1.4); scene.add(esc); tag(esc, 'Escape Race', '#p-escape');

    var us = new THREE.Group();    // mesure de distance par ultrasons
    box(0.1, 0.006, 0.06, mat(0x1d6b3a, 0.5), 0, 0.008, 0, us);
    for (var u = 0; u < 2; u++) {
      var tr = cyl(0.012, 0.012, 0.012, mat(0xc9ccd2, 0.3, 0.7), -0.026 + u * 0.052, 0.02, 0, us); tr.rotation.x = Math.PI / 2;
    }
    us.position.set(0.2, base, -0.35); us.scale.setScalar(1.4); scene.add(us); tag(us, 'Mesure de distance par ultrasons', '#p-ultrason');
  }

  function target() {
    var g = new THREE.Group();
    var boss = cyl(0.225, 0.225, 0.03, mat(0xd6b98c, 0.9), 0, 0, 0, g); boss.rotation.x = Math.PI / 2;
    var face = new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshStandardMaterial({ map: targetTex(), roughness: 0.9 }));
    face.position.z = 0.0155; g.add(face);
    g.position.set(0.85, 1.55, -0.435); scene.add(g); tag(g, "Tir à l'arc", '#experience');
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
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005;
    var c = sun.shadow.camera; c.left = -1.8; c.right = 1.8; c.top = 1.8; c.bottom = -1.8; c.near = 0.5; c.far = 7;
    scene.add(sun);
    glowL = new THREE.PointLight(0x7aa2ff, 0, 1.2); glowL.position.set(-0.28, T + 0.25, -0.05); scene.add(glowL);
    glowR = new THREE.PointLight(0x7aa2ff, 0, 1.2); glowR.position.set(0.28, T + 0.25, -0.05); scene.add(glowR);
  }
  function applyTheme() {
    var dark = isDark();
    scene.background = new THREE.Color(dark ? 0x0b1020 : 0xdfe9f5);
    hemi.intensity = dark ? 0.1 : 0.85;
    sun.intensity = dark ? 0.08 : 1.0; sun.color.setHex(dark ? 0x6a7cc0 : 0xfff1dd);
    lampLight.intensity = dark ? 1.8 : 0;
    bulbMat.emissiveIntensity = dark ? 1 : 0;
    glowL.intensity = glowR.intensity = dark ? 0.5 : 0.12;
    render();
  }

  /* ---------- caméra, rendu, interactions ---------- */
  var wrap = document.getElementById('world2'), panel = document.getElementById('stage-panel'), pBody = document.getElementById('sp-body'),
      pTitle = document.getElementById('sp-title'), pOpen = document.getElementById('sp-open'), pBack = document.getElementById('sp-back');
  var focused = null, tween = null, view = null;
  var KEYS = ['az', 'el', 'r', 'tx', 'ty', 'tz', 'ox', 'oy'];

  function size() { return { w: host.clientWidth || 1, h: host.clientHeight || 1 }; }
  function copy(v) { var o = {}; KEYS.forEach(function (k) { o[k] = v[k]; }); return o; }
  function defaultView() {
    var s = size(), aspect = s.w / s.h;
    return { az: 0.35 + yaw + (live ? Math.sin(tNow / 4000) * 0.01 : 0), el: 0.2 + pitch, r: 2.35 * Math.min(2.6, Math.max(1, 1.3 / aspect)), tx: -0.05, ty: 1.0, tz: -0.1, ox: 0, oy: 0 };
  }
  // vue rapprochée d'un objet : il se place à gauche (ordinateur) ou en haut (mobile), la fenêtre occupe le reste
  function focusView(g) {
    var s = size(), box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3());
    var big = Math.max(d.x, d.y, d.z), wide = s.w > 760;
    var pw = wide ? Math.min(560, s.w * 0.5) : 0, ph = wide ? 0 : s.h * 0.55;
    return { az: 0.15, el: 0.12, r: Math.max(0.8, big * 3.2), tx: c.x, ty: c.y, tz: c.z, ox: pw / 2, oy: ph / 2 };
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

  /* ---------- la fenêtre : on réutilise le contenu des pages du portfolio ---------- */
  function fillPanel(hash) {
    var id = hash.replace('#', ''), src = document.querySelector('.page[data-page="' + id + '"]');
    if (!src) return false;
    var tmp = document.createElement('div'); tmp.innerHTML = src.innerHTML;
    Array.prototype.forEach.call(tmp.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
    pBody.innerHTML = '';
    while (tmp.firstChild) pBody.appendChild(tmp.firstChild);
    pOpen.setAttribute('href', hash); panel.scrollTop = 0;
    return true;
  }
  function openFocus(g) {
    if (!fillPanel(g.userData.href)) { if (window.goPortfolio) window.goPortfolio(g.userData.href); return; }
    pTitle.textContent = g.userData.label;
    if (hovered) { glow(hovered, false); hovered = null; }
    tip.hidden = true; focused = g; panel.hidden = false; wrap.classList.add('has-panel');
    goTo(focusView(g));
    pBack.focus({ preventScroll: true });
  }
  function closeFocus(instant) {
    if (!focused) return;
    focused = null; panel.hidden = true; wrap.classList.remove('has-panel');
    if (instant) { tween = null; view = defaultView(); } else goTo(defaultView());
    render();
  }
  panel.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a) return;
    var href = a.getAttribute('href');
    if (a === pOpen) { e.preventDefault(); closeFocus(true); if (window.goPortfolio) window.goPortfolio(href); return; }
    if (href && href.charAt(0) === '#') {
      e.preventDefault();
      if (href === '#accueil') closeFocus();
      else if (fillPanel(href)) { var h = pBody.querySelector('h2'); if (h) pTitle.textContent = h.textContent; }
    }
  });
  pBack.addEventListener('click', function () { closeFocus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && focused && document.getElementById('lb').hidden) closeFocus(); });

  function pick(ev) {
    var r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    var hit = ray.intersectObjects(scene.children, true)[0];
    if (!hit) return null;
    for (var o = hit.object; o; o = o.parent) if (o.userData && o.userData.href) return o;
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
      if (wasClick) { var g = pick(e); if (g && g !== focused) openFocus(g); }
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
    lamp(); metaGlasses(); jinxGrenade(); jinxPop(); shelf(); target();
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
