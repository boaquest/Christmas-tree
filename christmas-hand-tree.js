(function () {
  "use strict";
  const T = window.THREE, field = window.StarField, gestures = window.StarGestures;
  const el = (id) => document.getElementById(id);
  const canvas = el("scene"), loading = el("loading"), video = el("cameraVideo");
  const sceneOptions = el("sceneOptions"), panel = document.querySelector(".panel");
  const cameraButton = el("cameraButton"), heartButton = el("heartButton"), slider = el("manualGesture");
  const preview = el("camFrame"), overlay = el("handOverlay"), ink = overlay.getContext("2d");
  const cameraCaption = el("cameraCaption");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const handheld = matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const TAU = 2 * Math.PI;
  let renderer;
  function showFailure(message) {
    loading.hidden = false;
    loading.textContent = message;
    cameraButton.disabled = true;
    heartButton.disabled = true;
    sceneOptions.hidden = true;
  }
  if (!T || !field || !gestures) {
    showFailure("3D 文件没有加载完整。请解压整个网页包后重新打开。");
    return;
  }
  try {
    renderer = new T.WebGLRenderer({canvas, antialias:!handheld, alpha:false, powerPreference:"high-performance"});
  } catch (error) {
    showFailure("当前设备没有可用的 3D 图形支持。可以试试更新 Chrome 或 Android System WebView。");
    console.error(error);
    return;
  }
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;

  const scene = new T.Scene();
  scene.background = new T.Color(0x0a1724);
  scene.fog = new T.FogExp2(0x182a38, .021);
  const camera = new T.PerspectiveCamera(37, 1, .12, 170);
  const focus = new T.Vector3(0, 5.83, 0);
  const orbit = {distance:27, scale:1, yaw:.25, polar:1.465};
  const pointers = new Map();
  const place = () => {
    const r = orbit.distance * orbit.scale;
    camera.position.set(r * Math.sin(orbit.polar) * Math.sin(orbit.yaw),
      focus.y + r * Math.cos(orbit.polar), r * Math.sin(orbit.polar) * Math.cos(orbit.yaw));
    camera.lookAt(focus);
  };
  function zoom(factor) {
    orbit.scale = T.MathUtils.clamp(orbit.scale * factor, .66, 1.62);
    place();
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    const after = [e.clientX, e.clientY];
    if (pointers.size < 2) {
      orbit.yaw -= (after[0] - before[0]) * .006;
      orbit.polar = T.MathUtils.clamp(orbit.polar - (after[1] - before[1]) * .005, .83, 1.57);
      place();
    } else if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1];
      const oldGap = Math.hypot(before[0] - other[0], before[1] - other[1]);
      const newGap = Math.hypot(after[0] - other[0], after[1] - other[1]);
      if (newGap > 10 && oldGap > 10) zoom(oldGap / newGap);
    }
    pointers.set(e.pointerId, after);
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(eventName, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    zoom(Math.exp(T.MathUtils.clamp(dy, -110, 110) * .0016));
  }, {passive:false});

  const rng = field.seeded(241225);
  const rand = (a, b) => a + (b - a) * rng();
  const standard = (color, roughness = .75, metalness = 0, extra = {}) => new T.MeshStandardMaterial({color, roughness, metalness, ...extra});
  function mesh(parent, geometry, material, x, y, z) {
    const object = new T.Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d");
    const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(.19, "rgba(255,255,255,.75)");
    gradient.addColorStop(.50, "rgba(255,255,255,.24)");
    gradient.addColorStop(.76, "rgba(255,255,255,.06)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 96, 96);
    return new T.CanvasTexture(c);
  }
  const glowMap = glowTexture();
  function halo(x, y, z, color, size, opacity) {
    const sprite = new T.Sprite(new T.SpriteMaterial({map:glowMap, color, opacity, transparent:true,
      depthWrite:false, blending:T.AdditiveBlending, fog:false, toneMapped:false}));
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size, 1);
    scene.add(sprite);
    return sprite;
  }

  // A midnight sky and a slow aurora above the fir grove.
  const skyMaterial = new T.ShaderMaterial({side:T.BackSide, depthWrite:false, fog:false,
    uniforms:{uTime:{value:0}, uRose:{value:0}},
    vertexShader:"varying vec3 vP; void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader:[
      "uniform float uTime,uRose; varying vec3 vP;",
      "float band(float alt,float h,float w){return exp(-pow((alt-h)/w,2.0));}",
      "void main(){",
      " vec3 d=normalize(vP); float h=d.y; float az=atan(d.x,-d.z);",
      " vec3 c=mix(vec3(.094,.152,.205),vec3(.018,.037,.076),smoothstep(-.10,.46,h));",
      " c=mix(c,vec3(.010,.016,.040),smoothstep(.36,.93,h));",
      " float envelope=.71+.29*cos(az*2.); float wave=.215+.051*sin(az*3.+uTime*.060)+.020*cos(az*7.-uTime*.081);",
      " float green=band(h,wave,.032)*(.37+.23*sin(az*9.0+sin(az*6.0)+uTime*.075))*envelope;",
      " float haze=band(h,wave+.025,.095)*(.70+.30*sin(az*5.0));",
      " float high=band(h,wave+.090,.044)*(.30+.15*cos(az*11.0+uTime*.069));",
      " vec3 aurora=mix(vec3(.041,.225,.188),vec3(.153,.057,.170),uRose*.81);",
      " c+=green*aurora+haze*vec3(.009,.036,.047)+high*vec3(.039,.037,.078);",
      " gl_FragColor=vec4(c,1.);",
      "}"
    ].join("\n")});
  const sky = mesh(scene, new T.SphereGeometry(110, 42, 22), skyMaterial, 0, 0, 0);
  sky.renderOrder = -5;

  const skyp = [], skySeeds = [];
  for (let i = 0; i < 830; i++) {
    const a = rand(0, TAU), height = rand(.075, .995), r = Math.sqrt(1 - height * height) * 91;
    skyp.push(Math.cos(a) * r, height * 91, Math.sin(a) * r);
    skySeeds.push(rng(), rng());
  }
  const nightGeo = new T.BufferGeometry();
  nightGeo.setAttribute("position", new T.Float32BufferAttribute(skyp, 3));
  nightGeo.setAttribute("aSeed", new T.Float32BufferAttribute(skySeeds, 2));
  const nightMat = new T.ShaderMaterial({transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    uniforms:{uTime:{value:0}, uRes:{value:1}},
    vertexShader:["attribute vec2 aSeed; uniform float uTime,uRes; varying float vA;",
      "void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);",
      "gl_PointSize=uRes*(1.15+1.55*pow(aSeed.x,4.0));",
      "vA=(.14+.34*aSeed.x)*(.80+.20*sin(uTime*(1.23+aSeed.y)+aSeed.y*372.));}"].join("\n"),
    fragmentShader:"varying float vA;void main(){vec2 p=2.*(gl_PointCoord-.5);gl_FragColor=vec4(.79,.88,.98,vA*exp(-4.2*dot(p,p)));}"});
  const night = new T.Points(nightGeo, nightMat);
  night.renderOrder = -4;
  scene.add(night);

  const moonAt = [-22, 14.2, -47];
  const moonMat = new T.ShaderMaterial({fog:false,
    vertexShader:"varying vec3 vP;void main(){vP=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader:["varying vec3 vP;",
      "float spot(vec3 n,vec3 o,float r){return 1.-smoothstep(r*.52,r,distance(n,normalize(o)));}",
      "void main(){vec3 n=normalize(vP);float phase=smoothstep(-.17,.75,dot(n,normalize(vec3(-.49,.34,.83))));",
      "float marks=spot(n,vec3(-.32,-.29,.79),.37)*.20+spot(n,vec3(.25,.35,.74),.23)*.24+spot(n,vec3(-.16,.42,.63),.14)*.11;",
      "marks+=.035*sin(n.y*49.+5.*cos(n.x*37.))*cos(n.x*37.+4.*sin(n.z*31.));",
      "vec3 c=mix(vec3(.09,.17,.24),vec3(1.,.976,.865)*(1.-marks),phase); gl_FragColor=vec4(c,1.);}"].join("\n")});
  mesh(scene,new T.SphereGeometry(.84,28,18),moonMat,...moonAt);
  halo(...moonAt, 0x9bc8eb, 5.1, .20).renderOrder = -1;

  // Layered snow and contact shadows give the gifts a place in the scene.
  const ground = new T.PlaneGeometry(142, 142, 54, 54);
  const heights = ground.getAttribute("position");
  const groundColors = [];
  const cool = new T.Color(0x627685), pale = new T.Color(0x9ca9b7), mixed = new T.Color();
  ground.rotateX(-Math.PI / 2);
  for (let i = 0; i < heights.count; i++) {
    const x = heights.getX(i), z = heights.getZ(i);
    const edge = T.MathUtils.smoothstep(Math.hypot(x, z), 5, 20);
    const wave = (Math.sin(x * .236 + z * .18) * .50 + Math.cos(z * .40 - x * .25) * .45
      + Math.sin(z * .58 + x * .18) * .21);
    heights.setY(i, -.36 + (.042 + edge * .45) * wave);
    mixed.copy(cool).lerp(pale, .45 + .19 * wave + rand(-.11, .11));
    groundColors.push(mixed.r, mixed.g, mixed.b);
  }
  ground.computeVertexNormals();
  ground.setAttribute("color", new T.Float32BufferAttribute(groundColors, 3));
  const terrainMat = standard(0xffffff, .98, 0, {vertexColors:true});
  terrainMat.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying vec2 vSnowSite;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nvSnowSite=(modelMatrix*vec4(transformed,1.)).xz;");
    shader.fragmentShader = "varying vec2 vSnowSite;\n" + shader.fragmentShader.replace("#include <color_fragment>",[
      "#include <color_fragment>",
      "vec2 p=vSnowSite;",
      "float swale=sin(p.x*.60+p.y*.54+.76*sin(p.y*.49-p.x*.26));",
      "float cured=cos(p.y*2.60-p.x*1.73+2.2*sin(p.y*.99+p.x*.59))*sin(p.x*3.3+p.y*1.05);",
      "vec2 grit=floor(p*74.); float speck=fract(sin(dot(grit,vec2(47.13,99.91)))*397.1);",
      "float scale=1.-smoothstep(.025,.12,length(fwidth(p)));",
      "diffuseColor.rgb *= .91+.083*swale+.059*cured+.14*(speck-.33)*scale;"
    ].join("\n"));
  };
  mesh(scene,ground,terrainMat,0,0,0);

  function shadow(x, z, w, h, strength) {
    const object = mesh(scene, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({map:glowMap,
      color:0x091b2c, transparent:true, opacity:strength, depthWrite:false, polygonOffset:true,
      polygonOffsetFactor:-2, polygonOffsetUnits:-2}), x, -.286, z);
    object.rotation.x = -Math.PI / 2;
    object.renderOrder = -1;
    return object;
  }
  const contact = shadow(0, .6, 10.7, 8.1, .24);
  const snowshine = mesh(scene, new T.PlaneGeometry(13.7, 11.5), new T.MeshBasicMaterial({map:glowMap,
    color:0xffca82, transparent:true, opacity:.25, depthWrite:false, blending:T.AdditiveBlending,
    toneMapped:false, polygonOffset:true, polygonOffsetFactor:-3, polygonOffsetUnits:-3}), 0, -.275, .5);
  snowshine.rotation.x = -Math.PI / 2;
  snowshine.renderOrder = -1;

  function firBough() {
    const vertices = [0,1.2,0], tones = [1,1,1], indices = [], n = 28;
    for (let tier = 0; tier < 4; tier++) {
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n;
        const ragged = (i % 2 ? .71 : 1) * (1 + .125 * Math.sin(i * 4.33));
        const r = [.26,.61,.96,.58][tier] * ragged;
        const y = [.75,.26,-.20,-.30][tier] - (i % 2 ? .038 : .15) + .048*Math.sin(i*2.07);
        vertices.push(r * Math.cos(a), y, r * Math.sin(a));
        const sh = [.85,.74,.53,.35][tier] + (i % 2 ? 0 : .16);
        tones.push(sh,sh,sh);
        const v = 1 + tier * n + i, next = 1 + tier * n + (i + 1) % n;
        if (tier === 0) indices.push(0, next, v);
        else indices.push(v - n, next - n, v, next - n, next, v);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(tones,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  const forest = new T.InstancedMesh(firBough(),standard(0xffffff,.94,0,{vertexColors:true,side:T.DoubleSide}),640);
  const dummy = new T.Object3D();
  const landscapeRng = field.seeded(110741);
  const groveRand = (a,b) => a + (b-a)*landscapeRng();
  const groveColors = [0x1e333b,0x2b4551,0x324653,0x253f4b,0x304553,0x394959].map((c) => new T.Color(c));
  const az = orbit.yaw, aCos = Math.cos(az), aSin = Math.sin(az);
  let bough = 0;
  function plant(u, v, scale) {
    const x = aCos*u+aSin*v, z = -aSin*u+aCos*v;
    const yaw = groveRand(0,TAU), lean = groveRand(-.17,.17);
    const tint = groveColors[Math.floor(groveRand(0,groveColors.length))];
    const stretch = groveRand(.82,1.24), size = groveRand(.92,1.13);
    for (let j = 0; j < 6; j++) {
      const factor = (1.55 - j * .236) * scale * size;
      dummy.position.set(x+lean*j,scale*(.74+.67*j*stretch)-.39,z);
      dummy.rotation.set(-lean*.16,yaw+j*.50,lean*.11);
      dummy.scale.set(factor,factor*.95*stretch,factor*groveRand(.82,1.16));
      dummy.updateMatrix();
      forest.setMatrixAt(bough, dummy.matrix);
      forest.setColorAt(bough, tint);
      bough++;
    }
  }
  for (const side of [-1,1]) {
    for (let i = 0; i < 26; i++) {
      const v = groveRand(-41,9);
      const edge = 7.9 - Math.min(0,v)*.187 + (v > 0 ? v*.55 : 0);
      plant(side*(edge+groveRand(0,21)),v,groveRand(.94,2.21));
    }
    for (let i = 0; i < 17; i++) {
      plant(side*groveRand(0,37),groveRand(-56,-43),groveRand(.56,1.25));
    }
  }
  forest.count = bough;
  scene.add(forest);

  const parcelGeo = new Map();
  function parcelGeometry(w, h, d) {
    const key = `${w}/${h}/${d}`;
    if (parcelGeo.has(key)) return parcelGeo.get(key);
    const bevel = .034, a = w * .5 - bevel, b = d * .5 - bevel;
    const s = new T.Shape();
    s.moveTo(-a,-b); s.lineTo(a,-b); s.lineTo(a,b); s.lineTo(-a,b); s.closePath();
    const g = new T.ExtrudeGeometry(s, {depth:h-2*bevel, steps:1, bevelEnabled:true, bevelSize:bevel,
      bevelThickness:bevel, bevelSegments:2, curveSegments:1});
    g.rotateX(-Math.PI / 2);
    g.translate(0, bevel-h*.5, 0);
    parcelGeo.set(key,g);
    return g;
  }
  const bowGeo = new T.TorusGeometry(.233, .035, 8, 21, TAU*.88);
  const knotGeo = new T.SphereGeometry(.095, 10, 8);
  function gift(x, z, scale, color, ribbon, rotation) {
    const present = new T.Group();
    present.position.set(x, -.32, z);
    present.scale.setScalar(scale);
    present.rotation.y = rotation;
    scene.add(present);
    shadow(x, z + .06, 2.85 * scale, 2.75 * scale, .72);
    const paper = standard(color,.55,.07);
    const band = standard(ribbon,.37,.38,{emissive:ribbon,emissiveIntensity:.075});
    mesh(present, parcelGeometry(1.24,.83,1.24), paper, 0, .42, 0);
    mesh(present, new T.BoxGeometry(.15,.84,1.253), band, 0, .425,0);
    mesh(present, new T.BoxGeometry(1.253,.84,.15), band, 0, .425,0);
    mesh(present, parcelGeometry(1.31,.12,1.31), paper, 0, .87,0);
    mesh(present, new T.BoxGeometry(.153,.12,1.318), band, 0, .879,0);
    mesh(present, new T.BoxGeometry(1.318,.12,.153), band, 0, .879,0);
    const left = mesh(present,bowGeo,band,-.196,1.015,0), right = mesh(present,bowGeo,band,.196,1.015,0);
    left.scale.set(1,.46,.63); left.rotation.set(-.34,-.25,-.40);
    right.scale.set(1,.46,.63); right.rotation.set(.39,.19,.40 + Math.PI);
    mesh(present,knotGeo,band,0,1.004,.014).scale.set(1,.62,.82);
  }
  gift(-2.37,2.18,1.29,0xa53442,0xe2b674,-.22);
  gift(1.72,2.23,1.15,0x276e70,0xe0b36a,.26);
  gift(2.91,.87,.83,0x9d634d,0xf5d69d,-.33);
  gift(-3.22,.49,.78,0x354f74,0xbbc5dc,.17);
  gift(-.67,3.00,.70,0x794361,0xebad9f,.37);
  gift(.45,1.70,.54,0x953a39,0xdca968,-.38);

  const hemi = new T.HemisphereLight(0xadc7ed, 0x435564, 1.12);
  const key = new T.DirectionalLight(0xb6d6f5,1.32);
  key.position.set(-6,16,9);
  const rim = new T.DirectionalLight(0x789da8,.72);
  rim.position.set(7,5,-8);
  const bounce = new T.PointLight(0xffc17c,26,16,2);
  bounce.position.set(.3,3.12,1.6);
  scene.add(hemi,key,rim,bounce);

  const pointRange = renderer.getContext().getParameter(renderer.getContext().ALIASED_POINT_SIZE_RANGE);
  const starCloud = field.create(handheld ? 4250 : 5700, pointRange && pointRange[1]);
  scene.add(starCloud.object);
  const u = starCloud.uniforms;
  const topperHalo = halo(0,10.92,0,0xffc675,4.0,.26);
  topperHalo.renderOrder = 1;

  // Soft flurries run on the GPU. Larger crystals have individual 3D motion.
  const snowGeo = new T.BufferGeometry(), snowPositions = [], snowSeeds = [];
  for (let i = 0; i < (handheld ? 620 : 1000); i++) {
    snowPositions.push(rand(-27,27),rand(0,23),rand(-13,30));
    snowSeeds.push(rng(),rng(),rng());
  }
  snowGeo.setAttribute("position",new T.Float32BufferAttribute(snowPositions,3));
  snowGeo.setAttribute("aSeed",new T.Float32BufferAttribute(snowSeeds,3));
  const snowMat = new T.ShaderMaterial({transparent:true, depthWrite:false,
    uniforms:{uTime:{value:0},uRes:{value:1}},
    vertexShader:["attribute vec3 aSeed; uniform float uTime,uRes; varying float vA;",
      "void main(){vec3 p=position; p.y=mod(p.y-uTime*(.64+aSeed.x*1.42),23.)-.39;",
      "p.x+=.65*sin(aSeed.y*97.+uTime*(.19+aSeed.x*.33)); p.z+=.39*cos(aSeed.z*47.+uTime*.61);",
      "vec4 e=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*e;",
      "gl_PointSize=clamp(uRes*(1.24+2.7*aSeed.y)*18./max(2.,-e.z),1.,9.5*uRes);",
      "vA=(.28+.49*aSeed.z)*(1.-smoothstep(-6.,-1.5,e.z));}"].join("\n"),
    fragmentShader:"varying float vA; void main(){vec2 p=2.*(gl_PointCoord-.5);float r=dot(p,p);gl_FragColor=vec4(.84,.93,1.,vA*exp(-3.9*r)*(1.-smoothstep(.68,1.,r)));}"});
  const flurry = new T.Points(snowGeo,snowMat);
  flurry.frustumCulled = false;
  flurry.renderOrder = 3;
  scene.add(flurry);

  function crystalGeometry() {
    const vertices = [], indices = [];
    function arm(x, y, a, length, width) {
      const s = Math.sin(a), c = Math.cos(a), k = vertices.length / 3;
      const dx = -s * width / 2, dy = c * width / 2;
      const tx = x + c * length, ty = y + s * length;
      vertices.push(x+dx,y+dy,0,x-dx,y-dy,0,tx+dx,ty+dy,0,tx-dx,ty-dy,0);
      indices.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6;
      arm(0,0,a,.5,.041);
      for (const [offset,length] of [[.25,.16],[.38,.12]]) {
        const x = Math.cos(a) * offset, y = Math.sin(a) * offset;
        arm(x,y,a+.91,length,.027); arm(x,y,a-.91,length,.027);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);
    return g;
  }
  const flakeCount = handheld ? 46 : 74;
  const crystalMat = new T.MeshBasicMaterial({color:0xc4dcef, side:T.DoubleSide, transparent:true,
    opacity:.64, depthWrite:false, toneMapped:false});
  crystalMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
      "diffuseColor.a *= smoothstep(2.8,7.7,1.0/gl_FragCoord.w);\n#include <opaque_fragment>");
  };
  const crystals = new T.InstancedMesh(crystalGeometry(),crystalMat,flakeCount);
  crystals.instanceMatrix.setUsage(T.DynamicDrawUsage);
  crystals.frustumCulled = false;
  crystals.renderOrder = 4;
  const flakes = Array.from({length:flakeCount}, () => ({x:rand(-18,18), y:rand(0,18), z:rand(-9,20),
    fall:rand(.55,1.3), size:rand(.115,.295), phase:rand(0,TAU), spin:rand(-1.04,1.04)}));
  scene.add(crystals);

  let toastTimer;
  function toast(message) {
    const element = el("toast");
    element.textContent = message;
    element.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("on"), 4600);
  }

  let manualOpen = Number(slider.value)/100, openTarget = manualOpen, openness = manualOpen, smoothHand = manualOpen;
  let manualHeart = false, handHeart = false, goal = false, morph = 0, found = false, pending = false, thumbHint = false;
  let snow = true, twinkle = true, cameraPhase = "manual", statusKey = "", cameraRun = null;
  const gate = gestures.createGate();

  function setCameraPhase(phase) {
    cameraPhase = phase;
    el("cameraState").dataset.mode = phase;
    el("cameraStateText").textContent = {manual:"演示模式",starting:"正在启用…",camera:"本机识别中",error:"摄像头未启用"}[phase];
    cameraButton.textContent = {manual:"启用摄像头",starting:"取消启用",camera:"关闭摄像头",error:"重试摄像头"}[phase];
    cameraButton.disabled = false;
    slider.disabled = phase === "camera";
  }
  function updateUI() {
    goal = manualHeart || handHeart;
    const mode = goal ? "heart" : "tree";
    if (document.body.dataset.shape !== mode) document.body.dataset.shape = mode;
    if (cameraPhase === "camera") {
      const label = found ? "手部已识别 · 本机" : "寻找手部 · 本机";
      if (cameraCaption.textContent !== label) cameraCaption.textContent = label;
    }
    const next = goal ? (manualHeart ? "demo-heart" : "hand-heart") :
      cameraPhase !== "camera" ? "demo-tree" : pending ? "pending" : !found ? "waiting" : thumbHint ? "thumb" :
      smoothHand > .70 ? "open" : smoothHand < .28 ? "closed" : "tracking";
    if (next === statusKey) return;
    statusKey = next;
    const text = {
      "demo-heart":["♥","星光爱心","轻点「回到星树」即可切换"],
      "hand-heart":["♥","星光爱心","松开手势，星星就会回到树形"],
      "demo-tree":["✦","星光圣诞树","伸出食指、中指和拇指，变出爱心"],
      pending:["✧","快要变成爱心","保持手势片刻"],
      waiting:["✦","等待手势","请让整只手留在摄像头画面内"],
      open:["✦","星树展开","握拳收拢，也可以试试两指手势"],
      closed:["✦","星树收拢","张开手掌，让星星舒展开"],
      thumb:["✦","已识别到手","拇指再抬起一点，离开弯曲的手指"],
      tracking:["✦","正在跟随你的手势","伸出食指、中指和拇指，其余两指弯曲"]
    }[next];
    el("gestureIcon").textContent = text[0];
    el("gestureTitle").textContent = text[1];
    el("gestureHint").textContent = text[2];
  }
  heartButton.addEventListener("click", () => {
    manualHeart = !manualHeart;
    heartButton.setAttribute("aria-pressed",String(manualHeart));
    heartButton.textContent = manualHeart ? "回到星树" : "预览爱心";
    updateUI();
  });
  slider.addEventListener("input", () => {
    manualOpen = Number(slider.value)/100;
    el("manualValue").value = `${slider.value}%`;
    if (cameraPhase !== "camera" || !found) openTarget = manualOpen;
  });
  el("snowToggle").addEventListener("click", (e) => {
    snow = !snow;
    e.currentTarget.setAttribute("aria-pressed",String(snow));
    flurry.visible = crystals.visible = snow;
  });
  el("lightToggle").addEventListener("click", (e) => {
    twinkle = !twinkle;
    e.currentTarget.setAttribute("aria-pressed",String(twinkle));
  });
  el("viewButton").addEventListener("click", () => {
    orbit.scale = 1; orbit.yaw = .25; orbit.polar = 1.465;
    place();
    toast("已重置视角");
  });
  el("saveButton").addEventListener("click", () => {
    const name = goal ? "snowlight-heart.png" : "snowlight-christmas-tree.png";
    try {
      renderer.render(scene,camera);
      if (window.SnowlightAndroid && typeof window.SnowlightAndroid.savePng === "function") {
        window.SnowlightAndroid.savePng(canvas.toDataURL("image/png"),name);
        return;
      }
      canvas.toBlob((blob) => {
        if (!blob) { toast("暂时无法保存画面"); return; }
        const link = document.createElement("a"), url = URL.createObjectURL(blob);
        link.href = url;
        link.download = name;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast("已开始保存 PNG");
      },"image/png");
    } catch (error) {
      toast("暂时无法保存画面");
      console.warn("PNG export",error);
    }
  });

  const handEdges = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],
    [0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];
  function drawHand(landmarks, heart) {
    if (!ink) return;
    ink.clearRect(0,0,overlay.width,overlay.height);
    if (!landmarks) return;
    const w = overlay.width, h = overlay.height;
    ink.lineCap = "round";
    ink.lineJoin = "round";
    ink.lineWidth = Math.max(2,w/190);
    ink.strokeStyle = heart ? "#ffc5df" : "#f9de9e";
    ink.fillStyle = "#fff6e1";
    ink.beginPath();
    for (const [a,b] of handEdges) {
      ink.moveTo(landmarks[a].x*w,landmarks[a].y*h);
      ink.lineTo(landmarks[b].x*w,landmarks[b].y*h);
    }
    ink.stroke();
    ink.beginPath();
    const r = Math.max(2.2,w/155);
    for (const i of [4,8,12,16,20]) {
      const x = landmarks[i].x*w, y = landmarks[i].y*h;
      ink.moveTo(x+r,y);
      ink.arc(x,y,r,0,TAU);
    }
    ink.fill();
  }
  function onHands(run, results) {
    if (cameraRun !== run || cameraPhase !== "camera") return;
    const now = performance.now();
    run.lastResult = now;
    const view = run.frameView || gestures.whole;
    const aspect = run.frameAspect || 4/3;
    const hands = (results.multiHandLandmarks || []).map((points,i) => {
      const marks = gestures.restoreLandmarks(points,view);
      const pose = gestures.assess(marks,results.multiHandWorldLandmarks?.[i],aspect);
      return pose && {pose,marks,box:gestures.handBox(marks,aspect)};
    }).filter(Boolean);
    const selected = gestures.selectHand(hands,run.activeHand,handHeart,aspect);
    const pose = selected?.pose;
    run.search.report(view,selected?.box,now);
    const state = gate.update(pose,now);
    handHeart = state.heart;
    pending = state.pending;
    if (pose) {
      const weight = found ? 1 - Math.exp(-Math.min(now-run.lastHand,180)*.009) : .65;
      run.lastHand = now;
      run.activeHand = selected.box;
      found = true;
      run.nearSince = pose.near ? (run.nearSince ?? now) : null;
      thumbHint = run.nearSince !== null && now-run.nearSince > 230;
      smoothHand += (pose.open - smoothHand) * weight;
      const extent = T.MathUtils.clamp((smoothHand-.09)/.82,0,1);
      if (!handHeart && !pending) openTarget = extent;
      drawHand(selected.marks,state.heart);
    } else {
      if (now-run.lastHand > 290) drawHand(null);
      if (now-run.lastHand > gate.lossGrace()) clearHand(run);
    }
    updateUI();
  }

  function clearHand(run) {
    found = thumbHint = false;
    run.nearSince = null;
    run.activeHand = null;
    openTarget = manualOpen;
    drawHand(null);
  }

  function cameraLayout(run,w,h) {
    if (run.videoWidth === w && run.videoHeight === h) return;
    run.videoWidth = w;
    run.videoHeight = h;
    overlay.width = Math.min(640,w);
    overlay.height = Math.max(1,Math.round(overlay.width*h/w));
    preview.style.aspectRatio = `${w} / ${h}`;
  }

  function cameraImage(run,now) {
    const w = video.videoWidth || 640, h = video.videoHeight || 480;
    cameraLayout(run,w,h);
    const view = run.search.next(now,pending);
    if (run.frameView && run.frameView !== view) run.model.reset?.();
    run.frameView = view;
    run.frameAspect = w/h;
    if (view.size === 1) return video;
    if (!run.cropCanvas) {
      run.cropCanvas = document.createElement("canvas");
      run.cropInk = run.cropCanvas.getContext("2d",{alpha:false});
    }
    const cw = Math.max(1,Math.round(w*view.size)), ch = Math.max(1,Math.round(h*view.size));
    if (run.cropCanvas.width !== cw) run.cropCanvas.width = cw;
    if (run.cropCanvas.height !== ch) run.cropCanvas.height = ch;
    run.cropInk.drawImage(video,w*view.x,h*view.y,w*view.size,h*view.size,0,0,cw,ch);
    return run.cropCanvas;
  }

  function captureError(error, setupPhase) {
    if (setupPhase === "model") return "识别组件启动失败。请更新浏览器或 Android System WebView 后重试。";
    switch (error?.name) {
      case "NotAllowedError": case "PermissionDeniedError":
        return "摄像头权限未开启。请在浏览器或手机的应用权限里允许摄像头。";
      case "NotFoundError": case "DevicesNotFoundError":
        return "没有找到可用的摄像头。仍可以点击「预览爱心」。";
      case "NotReadableError": case "TrackStartError": case "AbortError":
        return "摄像头暂时无法读取。请检查隐私开关，关闭可能占用摄像头的应用。";
      case "SecurityError":
        return "当前页面无法访问摄像头。请从本地启动器或安卓应用打开。";
      default:
        return "摄像头没有启动。可以重试，也可以点击「预览爱心」。";
    }
  }
  const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());
  function retireCamera(message, nextPhase = "manual") {
    const run = cameraRun;
    cameraRun = null;
    if (run) {
      if (run.frame != null) {
        if (run.videoFrame && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(run.frame);
        else cancelAnimationFrame(run.frame);
      }
      stopTracks(run.stream);
      run.modelWork.catch(() => {}).then(() => run.model?.close()).catch(() => {});
    }
    video.pause();
    video.srcObject = null;
    preview.hidden = true;
    handHeart = found = pending = thumbHint = false;
    gate.reset();
    drawHand(null);
    smoothHand = openTarget = manualOpen;
    setCameraPhase(nextPhase);
    updateUI();
    if (message) toast(message);
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext || location.protocol === "file:") {
      setCameraPhase("error");
      toast("请通过网页包里的本地启动器打开，浏览器才能请求摄像头权限。");
      return;
    }
    if (!window.Hands) {
      setCameraPhase("error");
      toast("手势识别文件未加载。请重新解压整个网页包后打开。");
      return;
    }
    const run = {stream:null,model:null,modelWork:Promise.resolve(),frame:null,videoFrame:!!video.requestVideoFrameCallback,
      lastHand:-Infinity,lastTick:-Infinity,lastVideoTime:-1,errors:0,frameView:null,frameAspect:4/3,nearSince:null,
      lastResult:-Infinity,search:gestures.createSearch(),activeHand:null};
    cameraRun = run;
    setCameraPhase("starting");
    let phase = "device";
    try {
      run.stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"user"},
        width:{ideal:1280},height:{ideal:960},frameRate:{ideal:24,max:30}}});
      if (cameraRun !== run) { stopTracks(run.stream); return; }
      for (const track of run.stream.getVideoTracks()) {
        track.addEventListener("ended",() => {
          if (cameraRun === run) retireCamera("摄像头已断开，可以重新启用。","error");
        },{once:true});
      }
      video.srcObject = run.stream;
      preview.hidden = false;
      cameraCaption.textContent = "正在启动 · 本机";
      await video.play();
      if (cameraRun !== run) return;
      cameraLayout(run,video.videoWidth || 640,video.videoHeight || 480);
      phase = "model";
      run.model = new window.Hands({locateFile:(file) => new URL(`./mediapipe/${file}`,document.baseURI).href});
      run.model.setOptions({maxNumHands:2,modelComplexity:1,
        minDetectionConfidence:.46,minTrackingConfidence:.44,selfieMode:false});
      run.model.onResults((results) => onHands(run,results));
      run.modelWork = run.model.initialize();
      await run.modelWork;
      if (cameraRun !== run) return;
      run.lastResult = performance.now();
      setCameraPhase("camera");
      updateUI();
      const schedule = () => {
        if (cameraRun !== run) return;
        run.frame = run.videoFrame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
      };
      async function tick(now) {
        if (cameraRun !== run) return;
        run.frame = null;
        if (video.readyState >= 2 && now-run.lastTick >= (handheld ? 37 : 30) && video.currentTime !== run.lastVideoTime) {
          run.lastTick = now;
          run.lastVideoTime = video.currentTime;
          try {
            run.modelWork = run.model.send({image:cameraImage(run,now)});
            await run.modelWork;
            run.errors = 0;
          } catch (error) {
            if (cameraRun === run && ++run.errors >= 3) {
              console.warn("Hand tracking failed",error);
              retireCamera(captureError(error,"model"),"error");
              return;
            }
          }
        }
        schedule();
      }
      schedule();
    } catch (error) {
      if (cameraRun === run) {
        console.warn("Camera setup failed",error);
        retireCamera(captureError(error,phase),"error");
      }
    }
  }
  cameraButton.addEventListener("click",() => {
    if (cameraRun) retireCamera("摄像头已关闭");
    else startCamera();
  });
  window.addEventListener("pagehide",() => { if (cameraRun) retireCamera(); });
  document.addEventListener("visibilitychange",() => {
    if (document.hidden && cameraPhase === "camera") retireCamera();
  });

  const pixelRatio = () => Math.min(devicePixelRatio || 1,handheld ? 1.45 : 1.7);
  function resize() {
    const w = innerWidth, h = innerHeight, ratio = pixelRatio();
    const landscape = w > h && h <= 520;
    const stacked = (w <= 940 || w/h <= 1.2) && !landscape;
    const side = panel.getBoundingClientRect();
    const openTop = document.querySelector(".intro").getBoundingClientRect().bottom;
    const freeWidth = stacked ? w*.94 : Math.max(w*.55,side.left - 18);
    const freeHeight = stacked ? Math.max(h*.46,side.top - openTop - 7) : h*.81;
    const tangent = Math.tan(camera.fov*Math.PI/360);
    const safeW = freeWidth / h, safeH = freeHeight / h;
    orbit.distance = Math.max(22.2,5.20/(safeW*tangent),(stacked ? 6.01 : 6.55)/(safeH*tangent));
    const cx = stacked ? w * .5 : freeWidth * (landscape ? .55 : .58);
    const cy = stacked ? Math.max(h*.43,Math.min(h*.5,(side.top+openTop)*.5)) : h*.50;
    camera.aspect = w / h;
    camera.setViewOffset(w,h,w*.5-cx,h*.5-cy,w,h);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    const perspectiveScale = T.MathUtils.clamp(h/830,.67,1.5);
    u.uPixels.value = ratio*perspectiveScale;
    snowMat.uniforms.uRes.value = ratio;
    nightMat.uniforms.uRes.value = ratio;
    place();
  }
  window.addEventListener("resize",resize);
  function positionMobileHints() {
    const height = Math.ceil(panel.getBoundingClientRect().height);
    document.body.style.setProperty("--panel-height",`${height}px`);
  }
  if (window.ResizeObserver) new ResizeObserver(positionMobileHints).observe(panel);
  else sceneOptions.addEventListener("toggle",positionMobileHints);

  const goldLight = new T.Color(0xffc17c), pinkLight = new T.Color(0xff87a9);
  let elapsed = 0, reducedElapsed = 0, last = performance.now(), seenFirstFrame = false;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    if (cameraPhase === "camera" && cameraRun && (found || handHeart || pending)
        && now-cameraRun.lastResult > Math.max(2000,gate.lossGrace()+450)) {
      handHeart = pending = false;
      gate.reset();
      clearHand(cameraRun);
      updateUI();
    }
    const dt = Math.min(.05,(now-last)*.001);
    last = now;
    elapsed += dt;
    if (snow) reducedElapsed += dt;
    openness += (openTarget-openness) * (1-Math.exp(-dt*6.2));
    morph += ((goal ? 1 : 0)-morph) * (1-Math.exp(-dt*(reduce.matches ? 13 : 4.6)));
    if (Math.abs(morph-(goal ? 1 : 0)) < .0004) morph = goal ? 1 : 0;
    u.uTime.value = reduce.matches ? elapsed*.23 : elapsed;
    u.uOpen.value = openness;
    u.uMorph.value = morph;
    u.uYaw.value = orbit.yaw;
    u.uTwinkle.value = twinkle ? (reduce.matches ? .27 : 1) : 0;
    u.uPulse.value = reduce.matches || !twinkle ? 0 : Math.sin(elapsed*2.3);
    skyMaterial.uniforms.uTime.value = u.uTime.value;
    skyMaterial.uniforms.uRose.value = morph;
    nightMat.uniforms.uTime.value = u.uTime.value;
    topperHalo.material.opacity = Math.max(0,1-1.42*morph) * (.24 + u.uTwinkle.value*.053*Math.sin(elapsed*2.2));
    bounce.color.copy(goldLight).lerp(pinkLight,morph);
    bounce.intensity = 24.8 + 9.5*morph;
    snowshine.material.color.copy(bounce.color);
    snowshine.material.opacity = .18 + .06*morph;
    contact.material.opacity = .24 - .085*morph;
    if (snow) {
      const t = reducedElapsed * (reduce.matches ? .27 : 1);
      snowMat.uniforms.uTime.value = t;
      for (let i = 0; i < flakeCount; i++) {
        const f = flakes[i];
        dummy.position.set(f.x+.55*Math.sin(f.phase+t*.41),((f.y-t*f.fall)%19+19)%19-.34,f.z+.35*Math.cos(t*.37+f.phase));
        dummy.scale.setScalar(f.size);
        dummy.rotation.set(f.phase*.40+t*f.spin*.25,f.phase+t*f.spin*.55,f.phase+t*f.spin);
        dummy.updateMatrix();
        crystals.setMatrixAt(i,dummy.matrix);
      }
      crystals.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene,camera);
    if (!seenFirstFrame) {
      seenFirstFrame = true;
      loading.hidden = true;
    }
  }

  setCameraPhase("manual");
  updateUI();
  positionMobileHints();
  resize();
  requestAnimationFrame(frame);
})();
