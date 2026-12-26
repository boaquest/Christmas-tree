(function (root) {
  "use strict";
  const T = root.THREE;
  const TAU = Math.PI * 2;

  function seeded(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function treePoint(rng, kind) {
    if (kind === 4) {
      const step = Math.floor(rng() * 10), blend = rng(), u = blend < .5 ? 2*blend*blend : 1-2*(1-blend)*(1-blend);
      const a = Math.PI * .5 + step * Math.PI / 5, b = a + Math.PI / 5;
      const r0 = step % 2 ? .36 : .93, r1 = step % 2 ? .93 : .36;
      const r = rng() < .61 ? .91 + rng() * .095 : Math.sqrt(rng());
      const depth = (rng() * 2 - 1) * .18 * Math.sqrt(1.04 - r * r);
      return [r * T.MathUtils.lerp(r0 * Math.cos(a), r1 * Math.cos(b), u),
        10.88 + r * T.MathUtils.lerp(r0 * Math.sin(a), r1 * Math.sin(b), u), depth];
    }
    if (kind === 3) {
      const a = rng() * TAU;
      const r = .21 * Math.sqrt(rng());
      return [r * Math.cos(a), .26 + rng() * 1.11, r * Math.sin(a)];
    }
    let t = Math.pow(rng(), 1.24);
    let angle = rng() * TAU;
    if (kind === 1) angle = .46 + t * TAU * 5.35 + (rng() - .5) * .30;
    const y = 1.14 + 9.35 * t;
    const skirt = 1 + .108 * Math.cos(t * TAU * 5.6) + .028 * Math.sin(angle * 7 + t * 21);
    const limit = (.054 + 4.08 * Math.pow(1 - t, .88)) * skirt;
    let fraction = kind === 1 ? .99 + rng() * .075 : kind === 2 ? .82 + rng() * .19 : Math.pow(rng(), .45) * .985;
    const r = limit * fraction;
    return [r * Math.cos(angle), y + (rng() - .5) * .11, r * Math.sin(angle)];
  }

  const outline = [];
  let total = 0;
  for (let i = 0; i <= 360; i++) {
    const a = i * TAU / 360;
    const x = Math.pow(Math.sin(a), 3) * 4.49;
    const y = (13 * Math.cos(a) - 5 * Math.cos(a * 2) - 2 * Math.cos(a * 3) - Math.cos(a * 4)) * .285;
    if (i) total += Math.hypot(x - outline[i - 1][0], y - outline[i - 1][1]);
    outline.push([x, y, total]);
  }

  function heartPoint(rng, rim) {
    const length = rng() * total;
    let low = 0, high = outline.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (outline[middle][2] > length) high = middle; else low = middle;
    }
    const left = outline[low], right = outline[high];
    const f = (length - left[2]) / (right[2] - left[2]);
    const r = rim ? .938 + rng() * .061 : Math.sqrt(rng()) * .978;
    const x = T.MathUtils.lerp(left[0], right[0], f) * r;
    const y = -.26 + (T.MathUtils.lerp(left[1], right[1], f) + .26) * r;
    const depth = (rng() * 2 - 1) * 1.59 * Math.sqrt(1 - r * r);
    return [x, 6.42 + y, depth];
  }

  const vertex = [
    "attribute vec3 aHeart;",
    "attribute vec3 aFirColor;",
    "attribute vec3 aHeartColor;",
    "attribute vec4 aStar;",
    "uniform float uTime, uMorph, uOpen, uYaw, uPixels, uTwinkle, uPulse, uPointLimit;",
    "varying vec3 vColor;",
    "varying vec4 vShine;",
    "vec2 rotation(vec2 v, float a){float s=sin(a),c=cos(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}",
    "void main(){",
    "  float seed=aStar.y;",
    "  float progress=smoothstep(aStar.z, aStar.z + .78, uMorph);",
    "  float envelope=sin(3.141593*progress);",
    "  vec3 fir=position;",
    "  float spread=mix(.62,1.075,uOpen);",
    "  if(fir.y>10.12 && length(fir.xz)<1.0){",
    "    fir.xz=rotation(fir.xz,-uYaw + .35*sin(uTime*.59));",
    "  }else{",
    "    fir.xz=rotation(fir.xz*spread,uTime*.109 + .021*fir.y*sin(uTime*.5));",
    "  }",
    "  fir.y += (1.0-uOpen)*sqrt(length(position.xz))*.14;",
    "  vec3 heart=aHeart;",
    "  heart.xy=vec2(0.,6.42)+(heart.xy-vec2(0.,6.42))*(1.+uPulse*.016);",
    "  heart.xz=rotation(heart.xz,-uYaw + .235*sin(uTime*.38));",
    "  vec3 point=mix(fir,heart,progress);",
    "  point.xz=rotation(point.xz,envelope*(.30+.58*seed));",
    "  point.y+=envelope*(.38+seed*.46)*sin(seed*19.7+position.y*.48);",
    "  point.y+=.037*sin(uTime*(.85+seed*.6)+seed*36.);",
    "  point.xz+=envelope*.23*vec2(sin(seed*293.),cos(seed*217.));",
    "  vec4 view=modelViewMatrix*vec4(point,1.0);",
    "  gl_Position=projectionMatrix*view;",
    "  float wave=.5+.5*sin(uTime*(1.7+seed*3.0)+seed*97.);",
    "  float glint=pow(.5+.5*sin(uTime*(1.09+seed*2.2)+seed*613.0),16.0);",
    "  float bright=mix(.72,.45+.44*wave+.28*glint,uTwinkle);",
    "  gl_PointSize=clamp(aStar.x*uPixels*25.0/max(7.0,-view.z)*(.88+.25*bright),1.35,uPointLimit);",
    "  vColor=mix(aFirColor,aHeartColor,progress);",
    "  vShine=vec4(bright,aStar.w,uTwinkle*(.32+.68*glint),seed);",
    "}"
  ].join("\n");

  const fragment = [
    "varying vec3 vColor;",
    "varying vec4 vShine;",
    "void main(){",
    "  vec2 p=(gl_PointCoord-.5)*2.0;",
    "  float r2=dot(p,p);",
    "  if(r2>1.0) discard;",
    "  float c=exp(-r2*mix(12.,31.,vShine.y));",
    "  float glow=exp(-r2*5.5)*mix(.107,.22,vShine.y);",
    "  float angle=vShine.w*1.4-.7;",
    "  mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));",
    "  vec2 q=abs(turn*p);",
    "  float beam=exp(-q.x*41.0)*pow(max(0.0,1.0-q.y),2.0)",
    "    +exp(-q.y*41.0)*pow(max(0.0,1.0-q.x),3.0);",
    "  float rays=beam*vShine.y*(.35+.67*vShine.z);",
    "  float a=(c*.79+glow+rays)*vShine.x*(1.-smoothstep(.63,1.,r2));",
    "  vec3 color=mix(vColor,vec3(1.0,.967,.90),clamp((c*.26+rays*.12)*mix(.59,1.24,vShine.y),0.,.78));",
    "  gl_FragColor=vec4(color,clamp(a,0.,1.));",
    "  #include <colorspace_fragment>",
    "}"
  ].join("\n");

  function create(count, pointLimit) {
    const rng = seeded(7418592);
    const g = new T.BufferGeometry();
    const fir = new Float32Array(count * 3), heart = new Float32Array(count * 3);
    const cFir = new Float32Array(count * 3), cHeart = new Float32Array(count * 3);
    const props = new Float32Array(count * 4);
    const treeColors = [0x2d9a71, 0x60e8a2, 0x88e1af, 0xc0f8d1, 0x6dbbce, 0xd6edae, 0xf2d18c].map((c) => new T.Color(c));
    const gold = [0xe7a24d, 0xfbc78b, 0xffe4a7, 0xfff6cd, 0xfaffdf].map((c) => new T.Color(c));
    const rose = [0xff297f, 0xfb4c9c, 0xff80b4, 0xff9cc6, 0xfa8391, 0xffbb93, 0xffe9c4].map((c) => new T.Color(c));
    const treePoints = [], heartPoints = [];
    const pick = (set) => set[Math.floor(rng() * set.length)];
    for (let i = 0; i < count; i++) {
      const chance = rng();
      const kind = i < 174 ? 4 : chance < .193 ? 1 : chance < .448 ? 2 : chance < .463 ? 3 : 0;
      treePoints.push({xyz: treePoint(rng,kind), kind});
      heartPoints.push({xyz: heartPoint(rng,rng() < .19)});
    }
    // Pair nearby height and side ranks to keep the flow legible during the morph.
    const byHeight = (a,b) => a.xyz[1]-b.xyz[1];
    const bySide = (a,b) => a.xyz[0]+.32*a.xyz[2] - b.xyz[0]-.32*b.xyz[2];
    treePoints.sort(byHeight); heartPoints.sort(byHeight);
    for (let row = 0; row < count; row += 75) {
      const from = treePoints.slice(row,row+75).sort(bySide);
      const to = heartPoints.slice(row,row+75).sort(bySide);
      from.forEach((origin,j) => {
        const i = row+j;
        fir.set(origin.xyz,i*3);
        heart.set(to[j].xyz,i*3);
        const tint = (origin.kind === 1 || origin.kind >= 3) ? pick(gold) : pick(treeColors);
        tint.toArray(cFir,i*3); pick(rose).toArray(cHeart,i*3);
        const chance = rng(), isGlint = chance < .032 || (origin.kind === 1 && chance < .145) || (origin.kind === 4 && chance < .13);
        const size = isGlint ? 14 + Math.pow(rng(),2) * 16
          : origin.kind === 1 || origin.kind === 4 ? 4.6 + rng() * 3.7 : 2.9 + Math.pow(rng(),2) * 4.5;
        props.set([size, rng(), rng()*.216, isGlint ? .78+rng()*.22 : rng()*.18],i*4);
      });
    }
    g.setAttribute("position", new T.BufferAttribute(fir,3));
    g.setAttribute("aHeart", new T.BufferAttribute(heart,3));
    g.setAttribute("aFirColor", new T.BufferAttribute(cFir,3));
    g.setAttribute("aHeartColor", new T.BufferAttribute(cHeart,3));
    g.setAttribute("aStar", new T.BufferAttribute(props,4));
    const uniforms = {
      uTime:{value:0}, uMorph:{value:0}, uOpen:{value:.84},
      uYaw:{value:.18}, uPixels:{value:1}, uPointLimit:{value:Math.min(64,pointLimit || 64)},
      uTwinkle:{value:1}, uPulse:{value:0}
    };
    const m = new T.ShaderMaterial({
      uniforms, vertexShader:vertex, fragmentShader:fragment, transparent:true, depthWrite:false,
      blending:T.AdditiveBlending, toneMapped:false
    });
    const object = new T.Points(g,m);
    object.name = "Fir and heart stars"; object.frustumCulled = false; object.renderOrder = 2;
    return {object, uniforms};
  }

  root.StarField = {create, seeded};
})(window);
