(function () {
  'use strict';
  var T = window.THREE;
  if (!T) {
    document.getElementById('statusText').textContent = 'Three.js failed';
    return;
  }

  var canvas = document.getElementById('scene');
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  var scene = new T.Scene();
  scene.background = new T.Color(0x06111f);
  scene.fog = new T.FogExp2(0x091523, 0.0105);
  var camera = new T.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 180);
  var target = new T.Vector3(0, 4.4, -1.2);
  var orbit = { radius: 25, theta: 0.42, phi: 1.27, dragging: false, x: 0, y: 0 };
  function updateCamera() {
    camera.position.set(
      orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta),
      1.8 + orbit.radius * Math.cos(orbit.phi),
      orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta)
    );
    camera.lookAt(target);
  }
  updateCamera();
  canvas.addEventListener('pointerdown', function (e) {
    orbit.dragging = true; orbit.x = e.clientX; orbit.y = e.clientY; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!orbit.dragging) return;
    orbit.theta -= (e.clientX - orbit.x) * 0.006;
    orbit.phi = Math.max(0.67, Math.min(1.48, orbit.phi + (e.clientY - orbit.y) * 0.004));
    orbit.x = e.clientX; orbit.y = e.clientY; updateCamera();
  });
  canvas.addEventListener('pointerup', function (e) {
    orbit.dragging = false; canvas.releasePointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointercancel', function () { orbit.dragging = false; });
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault(); orbit.radius = Math.max(9, Math.min(36, orbit.radius + e.deltaY * 0.016)); updateCamera();
  }, { passive: false });

  var state = { lights: true, snow: true, fire: true, aurora: true, night: 0.72 };
  var groups = {
    treeLights: new T.Group(),
    snow: new T.Group(),
    fire: new T.Group(),
    aurora: new T.Group()
  };
  scene.add(groups.treeLights, groups.snow, groups.fire, groups.aurora);
  var warmLights = [], bulbs = [], flames = [], snowPoints, fireLight;
  var randSeed = 20261224;
  function rnd() {
    randSeed = (1664525 * randSeed + 1013904223) >>> 0;
    return randSeed / 4294967296;
  }
  function mat(c, rough, metal, extra) {
    var o = { color: c, roughness: rough == null ? 0.75 : rough, metalness: metal || 0 };
    if (extra) for (var k in extra) o[k] = extra[k];
    return new T.MeshStandardMaterial(o);
  }
  function box(parent, size, pos, m, rot) {
    var mesh = new T.Mesh(new T.BoxGeometry(size[0], size[1], size[2]), m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function sphere(parent, r, pos, m, seg) {
    var mesh = new T.Mesh(new T.SphereGeometry(r, seg || 20, Math.max(12, Math.floor((seg || 20) * 0.65))), m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function cyl(parent, rt, rb, h, pos, m, seg) {
    var mesh = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 24), m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function torus(parent, r, tube, pos, m, rot) {
    var mesh = new T.Mesh(new T.TorusGeometry(r, tube, 14, 64), m);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set.apply(mesh.rotation, rot || [Math.PI / 2, 0, 0]);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function glowTexture() {
    var c = document.createElement('canvas'); c.width = 128; c.height = 128;
    var x = c.getContext('2d'); var g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c);
  }
  var glowMap = glowTexture();
  function glow(pos, color, size, parent) {
    var s = new T.Sprite(new T.SpriteMaterial({ map: glowMap, color: color, transparent: true, opacity: 0.76, depthWrite: false, blending: T.AdditiveBlending }));
    s.position.set(pos[0], pos[1], pos[2]); s.scale.set(size, size, 1); (parent || scene).add(s); return s;
  }

  // Sky, stars and aurora
  var sky = new T.Mesh(
    new T.SphereGeometry(95, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: { uNight: { value: state.night }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uNight; uniform float uTime; varying vec3 v; void main(){ float h=clamp(v.y*.5+.5,0.,1.); vec3 a=vec3(.12,.22,.34); vec3 b=vec3(.006,.018,.06); vec3 c=mix(a,b,smoothstep(.12,.92,h)); float r=smoothstep(.15,.75,h)*(0.36+0.18*sin(v.x*5.0+uTime*.06)); c+=vec3(.05,.18,.22)*r*(1.-uNight*.3); c*=mix(1.05,.7,uNight); gl_FragColor=vec4(c,1.); }'
    })
  );
  scene.add(sky);
  var starGeo = new T.BufferGeometry(), starPos = [];
  for (var si = 0; si < 520; si++) {
    var a = rnd() * Math.PI * 2, y = 0.08 + rnd() * 0.82, rr = Math.sqrt(1 - y * y), rad = 78 + rnd() * 15;
    starPos.push(Math.cos(a) * rr * rad, y * rad, Math.sin(a) * rr * rad);
  }
  starGeo.setAttribute('position', new T.Float32BufferAttribute(starPos, 3));
  var stars = new T.Points(starGeo, new T.PointsMaterial({ color: 0xd7edff, size: 0.11, transparent: true, opacity: 0.82 }));
  scene.add(stars);
  var moon = sphere(scene, 2.05, [-29, 24, -36], mat(0xb8d6ff, .25, .05, { emissive: 0x6b9cca, emissiveIntensity: .55 }));
  moon.castShadow = false; glow([-29, 24, -36], 0x6aa6db, 7.5);
  function auroraRibbon(y, color, phase, width) {
    var pts = [];
    for (var i = 0; i <= 20; i++) pts.push(new T.Vector3(-42 + i * 4.2, y + Math.sin(i * .65 + phase) * 1.3, -38 - Math.cos(i * .33 + phase) * 1.2));
    var tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 140, width, 8, false), new T.MeshBasicMaterial({ color: color, transparent: true, opacity: .14, depthWrite: false, blending: T.AdditiveBlending }));
    groups.aurora.add(tube); return tube;
  }
  var auroras = [auroraRibbon(19, 0x63f4cc, .4, .14), auroraRibbon(17.4, 0x6fa8ff, 2.3, .11), auroraRibbon(15.8, 0xd36cff, 4.2, .09)];

  // Cabin and snowy floor
  var cabin = new T.Group(); scene.add(cabin);
  var woodDark = mat(0x294452, .8, .04, { emissive: 0x0b202c, emissiveIntensity: .3 }), wood = mat(0x50372f, .92, .02), woodLight = mat(0x8a624d, .84, .02);
  box(cabin, [24, .35, 18], [0, -.2, -1.8], mat(0x263642, .9, .02));
  box(cabin, [24, 10, .35], [0, 5.2, -10.2], woodDark);
  box(cabin, [.35, 10, 18], [-12, 5.2, -1.8], woodDark);
  box(cabin, [.35, 10, 18], [12, 5.2, -1.8], woodDark);
  box(cabin, [25.2, .5, .5], [0, 10.3, -10.2], woodLight);
  box(cabin, [.5, .5, 18], [-12, 10.3, -1.8], woodLight);
  box(cabin, [.5, .5, 18], [12, 10.3, -1.8], woodLight);
  for (var beam = -10; beam <= 10; beam += 2.5) box(cabin, [.16, 9.2, .16], [beam, 5.15, -10.02], woodLight);
  torus(cabin, 6.2, .72, [-.9, .02, -1.8], mat(0x5e2e2b, .9, 0), [0, 0, 0]);
  torus(cabin, 4.8, .15, [-.9, .03, -1.8], mat(0xd3a35a, .7, .1), [0, 0, 0]);
  var snowFloor = new T.Mesh(new T.PlaneGeometry(120, 120), mat(0xdcecff, .98, 0));
  snowFloor.rotation.x = -Math.PI / 2; snowFloor.position.y = -.28; snowFloor.receiveShadow = true; scene.add(snowFloor);
  var lake = new T.Mesh(new T.PlaneGeometry(54, 34), new T.MeshStandardMaterial({ color: 0x162b3a, roughness: .28, metalness: .26, transparent: true, opacity: .78 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(0, -.18, 10); lake.receiveShadow = true; scene.add(lake);
  var mountainMat = mat(0x1a314a, 1, 0);
  for (var mi = 0; mi < 9; mi++) {
    var mw = 8 + rnd() * 9, mh = 8 + rnd() * 10;
    var mountain = new T.Mesh(new T.ConeGeometry(mw, mh, 5), mountainMat);
    mountain.position.set(-34 + mi * 8.5 + rnd() * 4, mh * .35, -32 - rnd() * 5); mountain.rotation.y = rnd() * Math.PI; scene.add(mountain);
  }

  // Window
  var win = new T.Group(); win.position.set(-6.5, 5.6, -9.98); cabin.add(win);
  var frame = mat(0x2a2022, .78, .02);
  box(win, [5.8, .24, .28], [0, 2.3, 0], frame); box(win, [5.8, .24, .28], [0, -2.3, 0], frame);
  box(win, [.24, 4.8, .28], [-2.8, 0, 0], frame); box(win, [.24, 4.8, .28], [2.8, 0, 0], frame);
  box(win, [.18, 4.6, .3], [0, 0, -.02], frame); box(win, [5.6, .18, .3], [0, 0, -.02], frame);
  box(win, [5.35, 4.35, .14], [0, 0, .08], new T.MeshStandardMaterial({ color: 0x1f5a86, emissive: 0x0e5aa2, emissiveIntensity: .86, roughness: .12 }));
  var sill = new T.Mesh(new T.PlaneGeometry(5.2, 1.4), new T.MeshBasicMaterial({ color: 0xe7f4ff, transparent: true, opacity: .7 }));
  sill.position.set(0, -1.35, -.01); win.add(sill);
  for (var wi = 0; wi < 16; wi++) sphere(win, .035 + rnd() * .05, [-2.5 + rnd() * 5, -.1 + rnd() * 3.5, -.14], new T.MeshBasicMaterial({ color: 0xd5eeff, transparent: true, opacity: .76 }), 8);

  // Fireplace with animated fire
  var hearth = new T.Group(); hearth.position.set(7.1, 0, -7.8); cabin.add(hearth);
  var stone = mat(0x3d4950, .95, 0), stoneLight = mat(0x5e6a6f, .92, 0);
  box(hearth, [5.5, .7, 2.2], [0, .35, 0], stoneLight); box(hearth, [4.6, 6.5, 1.8], [0, 3.7, 0], stone); box(hearth, [5.6, .55, 2.2], [0, 7.05, 0], stoneLight);
  box(hearth, [4.0, 3.4, 1.9], [0, 3.2, -.05], mat(0x15181c, .82, .02));
  for (var sy = 1.2; sy < 7; sy += 1.2) box(hearth, [4.95, .08, 2.05], [0, sy, .04], mat(0x718087, .88, 0));
  var fireBox = new T.Group(); fireBox.position.set(7.1, 1.2, -7.1); scene.add(fireBox);
  var logMat = mat(0x4a241a, .95, 0);
  for (var li = 0; li < 3; li++) { var log = cyl(fireBox, .2, .24, 2.3, [-.6 + li * .6, .2 + li * .02, .32 + (li % 2) * .18], logMat, 12); log.rotation.z = Math.PI / 2; log.rotation.y = (li - 1) * .3; }
  var fireA = new T.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3300, emissiveIntensity: 2.8, roughness: .35 });
  var fireB = new T.MeshStandardMaterial({ color: 0xffc44a, emissive: 0xff7b00, emissiveIntensity: 3.5, roughness: .28 });
  for (var fi = 0; fi < 8; fi++) {
    var fl = new T.Mesh(new T.ConeGeometry(.25 + rnd() * .2, 1.2 + rnd() * .8, 12), fi % 2 ? fireA : fireB);
    fl.position.set(-.9 + rnd() * 1.8, .62 + rnd() * .26, .18 + rnd() * .35); fl.rotation.z = (rnd() - .5) * .5; groups.fire.add(fl); flames.push(fl);
  }
  fireLight = new T.PointLight(0xff6129, 7.2, 15, 2); fireLight.position.set(7.1, 2.5, -6.2); fireLight.castShadow = true; scene.add(fireLight);
  glow([7.1, 2.35, -6.2], 0xff6b24, 3.4, groups.fire);
  for (var st = 0; st < 2; st++) {
    box(hearth, [.62, 1.08, .24], [st ? .9 : -.9, 6.2, -.98], mat(st ? 0x214a61 : 0x9b2f35, .72, 0), [0, 0, st ? .05 : -.05]);
    sphere(hearth, .36, [st ? .9 : -.9, 5.66, -.98], mat(0xa7b8c2, .62, 0), 18);
  }
  for (var ca = 0; ca < 4; ca++) {
    cyl(hearth, .1, .11, .6, [-1.4 + ca * .9, 7.45, -.58], mat(ca % 2 ? 0xe7cb99 : 0x7fa3b8, .8, 0), 16);
    var cf = sphere(hearth, .09, [-1.4 + ca * .9, 7.78, -.58], new T.MeshBasicMaterial({ color: 0xffb03e }), 10);
    var cl = new T.PointLight(0xffb84a, 1.6, 3.2, 2); cl.position.copy(cf.position); hearth.add(cl); warmLights.push(cl);
  }

  // Christmas tree, garland, lights and ornaments
  var tree = new T.Group(); tree.position.set(-1, 0, -2.6); scene.add(tree);
  cyl(tree, .42, .56, 2.15, [0, 1, 0], mat(0x543624, .95, 0), 16);
  cyl(tree, .96, 1.2, .34, [0, .05, 0], mat(0x1a2027, .9, .03), 32);
  var greens = [
    mat(0x0b3d35, .9, .01, { emissive: 0x05261f, emissiveIntensity: .34 }),
    mat(0x124f42, .87, .02, { emissive: 0x06271f, emissiveIntensity: .32 }),
    mat(0x17604b, .82, .02, { emissive: 0x07382b, emissiveIntensity: .28 })
  ];
  var tiers = [{ r: 4.9, h: 4.55, y: 2.65 }, { r: 4.25, h: 4.25, y: 5.35 }, { r: 3.48, h: 3.95, y: 7.65 }, { r: 2.45, h: 3.6, y: 9.7 }];
  for (var ti = 0; ti < tiers.length; ti++) {
    var td = tiers[ti], cone = new T.Mesh(new T.ConeGeometry(td.r, td.h, 48), greens[ti % greens.length]);
    cone.position.y = td.y; cone.castShadow = true; cone.receiveShadow = true; tree.add(cone);
    var cap = new T.Mesh(new T.ConeGeometry(td.r * .72, td.h * .42, 48), new T.MeshStandardMaterial({ color: 0xb7d8e8, roughness: .98, transparent: true, opacity: .34 }));
    cap.position.y = td.y + td.h * .14; cap.scale.y = .18; cap.castShadow = true; tree.add(cap);
  }
  for (var tw = 0; tw < 24; tw++) {
    var ty = 2.1 + rnd() * 7.4, tr = Math.max(.3, 4.7 - (ty - 2.1) * .45) * (.55 + rnd() * .35);
    var twig = cyl(tree, .06, .16, .9 + rnd() * .7, [Math.cos(tw * .9) * tr, ty, Math.sin(tw * .9) * tr], mat(0x0e3c32, .95, 0), 7);
    twig.rotation.z = (rnd() - .5) * .8; twig.rotation.x = (rnd() - .5) * .8;
  }
  var starShape = new T.Shape();
  for (var sp = 0; sp < 10; sp++) { var aa = Math.PI / 2 + sp * Math.PI / 5, sr = sp % 2 ? .47 : 1.1, sx = Math.cos(aa) * sr, syy = Math.sin(aa) * sr; if (!sp) starShape.moveTo(sx, syy); else starShape.lineTo(sx, syy); }
  starShape.closePath();
  var star = new T.Mesh(new T.ExtrudeGeometry(starShape, { depth: .2, bevelEnabled: true, bevelSegments: 2, bevelSize: .06, bevelThickness: .05 }), new T.MeshStandardMaterial({ color: 0xffd66e, emissive: 0xff9f1b, emissiveIntensity: 2.1, metalness: .32, roughness: .28 }));
  star.position.set(0, 11.8, .1); star.scale.setScalar(1.18); star.castShadow = true; tree.add(star);
  var starLight = new T.PointLight(0xffc557, 2.4, 8, 2); starLight.position.set(0, 11.9, .5); tree.add(starLight); warmLights.push(starLight); glow([-.99, 11.9, -2.1], 0xffc557, 2.1, tree);
  var garlandPts = [];
  for (var gp = 0; gp <= 120; gp++) { var gt = gp / 120, gy = 2.6 + gt * 7.5, gr = 4.75 * (1 - gt) + .55, ga = gt * Math.PI * 4.5; garlandPts.push(new T.Vector3(Math.cos(ga) * gr, gy, Math.sin(ga) * gr)); }
  tree.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(garlandPts), 220, .045, 8, false), new T.MeshStandardMaterial({ color: 0xf7cc68, emissive: 0xc56c22, emissiveIntensity: 1.4, metalness: .5, roughness: .32 })));
  var bulbColors = [0xff4f61, 0x5bd6ff, 0xffd064, 0xa878ff, 0x5df1ac];
  for (var bi = 0; bi < 48; bi++) {
    var bt = .07 + (bi / 48) * .84, by = 2.55 + bt * 7.55, br = 4.55 * (1 - bt) + .48, ba = bt * Math.PI * 5.2 + (bi % 3) * .27;
    var bp = [Math.cos(ba) * br - 1, by, Math.sin(ba) * br - 2.6], bc = bulbColors[bi % bulbColors.length];
    var bulb = sphere(groups.treeLights, .13 + (bi % 5 === 0 ? .05 : 0), bp, new T.MeshStandardMaterial({ color: bc, emissive: bc, emissiveIntensity: 3.2, roughness: .22 }), 14);
    bulbs.push(bulb); glow(bp, bc, .46, groups.treeLights);
    if (bi % 5 === 0) { var bl = new T.PointLight(bc, 1.2, 2.8, 2.2); bl.position.set(bp[0], bp[1], bp[2]); groups.treeLights.add(bl); warmLights.push(bl); }
  }
  var ornamentMats = [mat(0xc84e5b, .24, .42), mat(0xd8a64d, .24, .42), mat(0x4f8fbe, .24, .42), mat(0x8a5ac3, .24, .42), mat(0xbad7d8, .24, .42)];
  for (var oi = 0; oi < 19; oi++) {
    var oy = 3.1 + rnd() * 7.3, orr = Math.max(.35, 4.55 - (oy - 2.6) * .43) * (.72 + rnd() * .2), oa = rnd() * Math.PI * 2;
    var om = sphere(tree, .16 + rnd() * .1, [Math.cos(oa) * orr, oy, Math.sin(oa) * orr], ornamentMats[oi % ornamentMats.length], 18);
    om.scale.y = 1.1; cyl(tree, .055, .055, .08, [om.position.x, om.position.y + .2, om.position.z], mat(0xd1b36b, .45, .55), 10);
  }

  // Presents and lantern
  var presents = new T.Group(); presents.position.set(3.3, 0, .2); scene.add(presents);
  function present(pos, scale, boxColor, ribbonColor, tilt) {
    var g = new T.Group(); g.position.set(pos[0], pos[1], pos[2]); g.rotation.y = tilt || 0; g.scale.setScalar(scale || 1); presents.add(g);
    var bm = mat(boxColor, .68, .08), rm = mat(ribbonColor, .48, .18, { emissive: ribbonColor, emissiveIntensity: .2 });
    box(g, [1.75, 1.25, 1.75], [0, .67, 0], bm); box(g, [.19, 1.3, 1.8], [0, .67, 0], rm); box(g, [1.8, 1.3, .19], [0, .67, 0], rm); torus(g, .3, .07, [0, 1.38, 0], rm, [0, 0, 0]);
  }
  present([3.1, 0, -1.7], 1.22, 0xa52e38, 0xe9be58, -.1);
  present([5, 0, -.9], .95, 0x1f5570, 0xded4b3, .22);
  present([4.05, 0, 1.2], .74, 0xb0732d, 0x7bd0dd, -.32);
  present([2.2, 0, 1.3], .62, 0x6d3b79, 0xdda13f, .18);
  var lantern = new T.Group(); lantern.position.set(-5.3, .35, .6); scene.add(lantern);
  cyl(lantern, .72, .72, .18, [0, 0, 0], mat(0x6d4a24, .48, .55), 24);
  cyl(lantern, .52, .62, 1.05, [0, .58, 0], new T.MeshStandardMaterial({ color: 0x1a2025, roughness: .38, metalness: .4, transparent: true, opacity: .85 }), 24);
  torus(lantern, .57, .06, [0, 1.12, 0], mat(0xd3a24c, .42, .62));
  sphere(lantern, .25, [0, .52, 0], new T.MeshStandardMaterial({ color: 0xffc25d, emissive: 0xff7c1e, emissiveIntensity: 3.5 }), 16);
  var lanternLight = new T.PointLight(0xffa546, 2.2, 6, 2.1); lanternLight.position.set(-5.3, .9, .6); scene.add(lanternLight); warmLights.push(lanternLight); glow([-5.3, .87, .6], 0xffa546, 1.1);

  // Snow particles and smoke
  var snowCount = 1150, snowGeo = new T.BufferGeometry(), snowArr = new Float32Array(snowCount * 3), snowVel = new Float32Array(snowCount);
  for (var sn = 0; sn < snowCount; sn++) { snowArr[sn * 3] = -38 + rnd() * 76; snowArr[sn * 3 + 1] = .5 + rnd() * 34; snowArr[sn * 3 + 2] = -45 + rnd() * 64; snowVel[sn] = .8 + rnd() * 1.6; }
  snowGeo.setAttribute('position', new T.BufferAttribute(snowArr, 3));
  snowPoints = new T.Points(snowGeo, new T.PointsMaterial({ color: 0xdff4ff, size: .12, transparent: true, opacity: .82, depthWrite: false }));
  groups.snow.add(snowPoints);
  var smokeGeo = new T.BufferGeometry(), smokeArr = new Float32Array(70 * 3);
  for (var sm = 0; sm < 70; sm++) { smokeArr[sm * 3] = 7.1 + (rnd() - .5) * .8; smokeArr[sm * 3 + 1] = 3.1 + rnd() * 6.2; smokeArr[sm * 3 + 2] = -7.15 + (rnd() - .5) * .6; }
  smokeGeo.setAttribute('position', new T.BufferAttribute(smokeArr, 3));
  var smoke = new T.Points(smokeGeo, new T.PointsMaterial({ color: 0xdde9f2, size: .17, transparent: true, opacity: .09, depthWrite: false })); scene.add(smoke);

  // Lighting
  var hemi = new T.HemisphereLight(0x9ab7d4, 0x10151c, .86); scene.add(hemi);
  var moonLight = new T.DirectionalLight(0x7fb8ff, 1.72); moonLight.position.set(-24, 28, -26); moonLight.castShadow = true; moonLight.shadow.mapSize.set(2048, 2048); moonLight.shadow.camera.left = -28; moonLight.shadow.camera.right = 28; moonLight.shadow.camera.top = 28; moonLight.shadow.camera.bottom = -15; scene.add(moonLight);
  var frontFill = new T.DirectionalLight(0xffd1a0, .72); frontFill.position.set(10, 14, 18); frontFill.target.position.set(0, 4, -2); scene.add(frontFill); scene.add(frontFill.target);
  var cabinFill = new T.PointLight(0xffb86e, 5.3, 24, 2); cabinFill.position.set(-1, 7, 2); scene.add(cabinFill); warmLights.push(cabinFill);
  var coolFill = new T.PointLight(0x4d9bd1, 2.25, 22, 2); coolFill.position.set(-7, 6, -7); scene.add(coolFill);

  function setFeature(name, enabled) {
    state[name] = enabled;
    if (name === 'lights') groups.treeLights.visible = enabled;
    if (name === 'snow') groups.snow.visible = enabled;
    if (name === 'fire') { groups.fire.visible = enabled; fireLight.visible = enabled; }
    if (name === 'aurora') groups.aurora.visible = enabled;
    var b = document.querySelector('[data-action="' + name + '"]'); if (b) b.setAttribute('data-active', enabled ? 'true' : 'false');
  }
  var tween = null;
  function moveTo(radius, theta, phi, tx, ty, tz) {
    tween = { startR: orbit.radius, startT: orbit.theta, startP: orbit.phi, startTarget: target.clone(), endR: radius, endT: theta, endP: phi, endTarget: new T.Vector3(tx, ty, tz), t: 0 };
  }
  function ease(t) { return t * t * (3 - 2 * t); }
  function updateTween(dt) {
    if (!tween) return;
    tween.t += dt * 1000; var k = ease(Math.min(1, tween.t / 1000));
    orbit.radius = tween.startR + (tween.endR - tween.startR) * k; orbit.theta = tween.startT + (tween.endT - tween.startT) * k; orbit.phi = tween.startP + (tween.endP - tween.startP) * k; target.lerpVectors(tween.startTarget, tween.endTarget, k); updateCamera(); if (k >= 1) tween = null;
  }
  document.querySelectorAll('button[data-action]').forEach(function (button) {
    button.addEventListener('click', function () {
      var a = button.getAttribute('data-action');
      if (a === 'lights' || a === 'snow' || a === 'fire' || a === 'aurora') setFeature(a, !state[a]);
      if (a === 'tree') moveTo(16, .28, 1.19, -1.2, 5.8, -2.7);
      if (a === 'hearth') moveTo(14.7, 1.08, 1.22, 6.6, 3.5, -6.6);
      if (a === 'wide') moveTo(25, .42, 1.27, 0, 4.4, -1.2);
      if (a === 'export') {
        var link = document.createElement('a'); link.download = 'christmas-cabin-scene.png'; link.href = renderer.domElement.toDataURL('image/png'); link.click();
        document.getElementById('statusText').textContent = 'image saved'; setTimeout(function () { document.getElementById('statusText').textContent = 'live render'; }, 1600);
      }
    });
  });
  var night = document.getElementById('night'), nightValue = document.getElementById('nightValue');
  night.addEventListener('input', function () {
    state.night = Number(night.value) / 100; nightValue.textContent = night.value + '%'; sky.material.uniforms.uNight.value = state.night;
    moonLight.intensity = .4 + 1.4 * state.night; hemi.intensity = .36 + .32 * (1 - state.night); cabinFill.intensity = 1.6 + 2 * (1 - state.night); renderer.toneMappingExposure = 1.04 + .3 * (1 - state.night);
  });

  var clock = new T.Clock();
  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(.033, clock.getDelta()), t = clock.elapsedTime;
    sky.material.uniforms.uTime.value = t;
    updateTween(dt);
    if (state.snow) {
      var p = snowGeo.attributes.position.array;
      for (var i = 0; i < snowCount; i++) { var ii = i * 3; p[ii + 1] -= dt * snowVel[i]; p[ii] += Math.sin(t * .38 + i) * dt * .08; if (p[ii + 1] < .15) { p[ii + 1] = 32 + rnd() * 4; p[ii] = -38 + rnd() * 76; } }
      snowGeo.attributes.position.needsUpdate = true;
    }
    var flick = .72 + .28 * Math.sin(t * 7) + .12 * Math.sin(t * 13.7);
    fireLight.intensity = state.fire ? 6.3 + flick * 2.4 : 0;
    flames.forEach(function (m, i) { var k = .82 + .24 * Math.sin(t * (6.4 + i * .33) + i * 1.8); m.scale.set(1 + .08 * Math.sin(t * 4 + i), k, 1 + .08 * Math.cos(t * 5 + i)); });
    bulbs.forEach(function (b, i) { b.material.emissiveIntensity = state.lights ? 2.4 + (.5 + .5 * Math.sin(t * (2.1 + (i % 7) * .12) + i * .67)) * 2.2 : 0; });
    for (var ai = 0; ai < auroras.length; ai++) { auroras[ai].position.x = Math.sin(t * .08 + ai * 1.7) * 1.4; auroras[ai].material.opacity = state.aurora ? .1 + .045 * Math.sin(t * .7 + ai) : 0; }
    var sa = smokeGeo.attributes.position.array; for (var q = 0; q < 70; q++) { var qi = q * 3; sa[qi + 1] += .0035 + .0016 * Math.sin(t + q); sa[qi] += Math.sin(t * .6 + q * .4) * .0008; if (sa[qi + 1] > 9.7) { sa[qi + 1] = 3.1; sa[qi] = 7.1 + (rnd() - .5) * .8; } } smokeGeo.attributes.position.needsUpdate = true;
    star.rotation.z = t * .18; stars.rotation.y = t * .002; lantern.rotation.y = Math.sin(t * .4) * .012;
    renderer.render(scene, camera);
  }
  window.addEventListener('resize', function () { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
  animate();
})();
