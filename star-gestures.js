(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StarGestures = factory();
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";
  const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  const ramp = (n,lo,hi) => clamp((n-lo)/(hi-lo));
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const norm = (v) => Math.hypot(v[0],v[1],v[2]);
  const dist = (a,b) => norm(sub(a,b));
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cosine = (a,b) => clamp(dot(a,b)/Math.max(1e-9,norm(a)*norm(b)),-1,1);
  const fingers = [[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];

  function points(list,aspect) {
    if (!list || list.length !== 21) return null;
    const p = [];
    for (const v of list) {
      if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || (v.z != null && !Number.isFinite(v.z))) return null;
      p.push([v.x*aspect,v.y,(v.z || 0)*aspect]);
    }
    return p;
  }

  function finger(p,ids,palm) {
    const [m,a,b,t] = ids.map((i) => p[i]);
    const first = sub(a,m), second = sub(b,a), third = sub(t,b);
    const axis = sub(t,m);
    const length = norm(first)+norm(second)+norm(third);
    const straight = norm(axis)/Math.max(1e-8,length);
    const reach = (dist(t,p[0])-dist(m,p[0]))/palm;
    const bend = Math.min(cosine(first,second),cosine(second,third));
    const extend = .54*ramp(straight,.60,.93)+.33*ramp(reach,-.04,.65)+.13*ramp(bend,-.36,.76);
    const curl = .54*(1-ramp(straight,.65,.94))+.38*(1-ramp(reach,.02,.58))+.08*(1-ramp(bend,.16,.85));
    const open = .58*ramp(straight,.60,.92)+.42*ramp(reach,-.01,.67);
    return {axis,extend,curl,open,reach};
  }

  function measure(p) {
    const palmSide = sub(p[5],p[17]);
    const span = norm(palmSide), palm = (dist(p[0],p[9])+span)*.5;
    if (palm < 1e-5 || span < .13*palm) return null;
    const [index,middle,ring,little] = fingers.map((ids) => finger(p,ids,palm));
    const innerLow = Math.min(index.extend,middle.extend);
    const innerReach = Math.min(index.reach,middle.reach);
    const outerLow = Math.min(ring.curl,little.curl);
    const inner = .65*innerLow+.35*Math.max(index.extend,middle.extend);
    const outer = .56*outerLow+.44*Math.max(ring.curl,little.curl);
    const parallel = cosine(index.axis,middle.axis);
    const gap = dist(p[8],p[12])/Math.max(.34*palm,dist(p[5],p[9]));
    const pair = .68*ramp(parallel,.53,.96)+.32*(1-ramp(gap,1.40,3.38));

    // The thumb must extend away from the curled fingers. This remains measurable when the hand rolls.
    const thumb = sub(p[4],p[2]);
    const outside = dot(sub(p[4],p[5]),palmSide)/(span*palm);
    const side = cosine(thumb,palmSide);
    const separation = Math.min(dist(p[4],p[16]),dist(p[4],p[20]))/palm;
    const splay = cosine(thumb,add(index.axis,middle.axis));
    const length = norm(thumb)/palm;
    const reach = norm(thumb)/Math.max(1e-8,dist(p[2],p[3])+dist(p[3],p[4]));
    const clear = dist(p[4],p[5])/palm;
    const thumbScore = .35*ramp(outside,-.21,.42)+.23*ramp(side,-.23,.75)+.23*ramp(separation,.46,1.18)
      +.12*(1-ramp(splay,.65,.94))+.07*ramp(length,.24,.63);
    const thumbOut = (outside > .04 && side > -.25) || (outside > -.13 && side > .21 && separation > .63)
      || (outside > -.21 && side > -.03 && separation > .94 && splay < .66);
    const thumbFits = (loose) => thumbOut && thumbScore > (loose ? .49 : .51)
      && (separation > (loose ? .42 : .50) || outside > .21)
      && reach > (loose ? .49 : .58) && clear > .22 && length > .22 && (splay < .91 || outside > .36);
    const pairFits = (loose) => parallel > (loose ? .48 : .60) && gap < (loose ? 3.70 : 3.24)
      && (parallel > (loose ? .66 : .73) || gap < (loose ? 2.91 : 2.60));
    const shape = (loose) => inner > (loose ? .49 : .57) && innerLow > (loose ? .31 : .40)
      && (innerReach > (loose ? .03 : .10) || innerLow > (loose ? .58 : .64))
      && outer > (loose ? .37 : .44) && outerLow > (loose ? .14 : .19) && pairFits(loose);
    const score = .32*inner+.25*outer+.32*thumbScore+.11*pair;
    return {open:(index.open+middle.open+ring.open+little.open)*.25,
      score, gun:shape(false) && thumbFits(false) && score > .59,
      hold:shape(true) && thumbFits(true) && score > .50,
      near:shape(true) && !thumbFits(false)};
  }

  function assess(landmarks,worldLandmarks,videoAspect = 4/3) {
    const aspect = Number.isFinite(videoAspect) ? clamp(videoAspect,.43,2.8) : 4/3;
    const screen = points(landmarks,aspect);
    if (!screen || Math.max(dist(screen[0],screen[9]),dist(screen[5],screen[17])) < .006) return null;
    const world = points(worldLandmarks,1);
    const a = world && measure(world), b = measure(screen);
    if (!a && !b) return null;
    const viewScore = b?.score ?? 0;
    const worldScore = a?.score ?? 0;
    const gun = !!(a?.gun || b?.gun);
    const hold = !!(a?.hold || b?.hold || gun);
    // A second projection can recover a hidden knuckle. Agreement supplies faster confirmation.
    const strong = !!((a?.gun && a.score > .78) || (b?.gun && b.score > .83)
      || (a?.gun && b?.gun && (a.score+b.score)*.5 > .74));
    return {open:(a || b).open, score:clamp(Math.max(viewScore,worldScore)),gun,hold,strong,
      near:!hold && !!(a?.near || b?.near)};
  }

  const EVIDENCE_MS = 345;
  const HAND_LOSS_MS = 690;
  function createGate() {
    let heart = false, lastSeen = -Infinity, lastFit = -Infinity, opposingSince = null, opposing = 0;
    let seen = [], lastResult = null, interval = 0;
    const lossGrace = () => clamp(interval*2.15,HAND_LOSS_MS,1650);
    function reset() {
      heart = false; lastSeen = lastFit = -Infinity; opposingSince = null; opposing = 0; seen = [];
      lastResult = null; interval = 0;
    }
    function update(pose,time) {
      if (lastResult !== null && time > lastResult) {
        const sample = clamp(time-lastResult,20,900);
        interval = interval ? interval + (sample-interval)*(sample > interval ? .48 : .24) : sample;
      }
      lastResult = time;
      if (pose) lastSeen = time;
      if (heart) {
        if (pose?.hold) { lastFit = time; opposing = 0; opposingSince = null; }
        else if (pose) {
          if (opposingSince === null) opposingSince = time;
          opposing++;
        }
        if (time-lastSeen >= lossGrace() || time-lastFit >= Math.max(820,lossGrace()*1.2)
            || (opposing >= 2 && time-opposingSince >= 175)) {
          heart = false; opposing = 0; opposingSince = null; seen = [];
        }
        return {heart,pending:false};
      }
      // Allow consecutive observations to agree even on a slow camera or device.
      const evidenceFor = clamp(interval*2.5,EVIDENCE_MS,1450);
      seen = seen.filter((item) => time-item.at <= evidenceFor).slice(-6);
      if (pose) seen.push({at:time,match:pose.gun,strong:pose.strong});
      const hits = seen.filter((item) => item.match);
      if (pose?.gun && hits.length >= 2) {
        const span = time-hits[0].at;
        const strong = hits.filter((item) => item.strong).length;
        const ratio = hits.length/seen.length;
        if ((strong >= 2 && span >= 54 && ratio >= .50)
            || (hits.length >= 3 && span >= 73 && ratio >= .48)
            || (span >= 124 && ratio >= .5)) {
          heart = true; lastFit = time; opposing = 0; opposingSince = null; seen = [];
        }
      }
      const pending = !heart && hits.length > 0 && time-hits[hits.length-1].at <= clamp(interval*1.45,160,800);
      return {heart,pending};
    }
    return {update,reset,lossGrace};
  }

  const whole = Object.freeze({x:0,y:0,size:1});
  const crop = (cx,cy,size) => ({x:clamp(cx-size*.5,0,1-size),y:clamp(cy-size*.5,0,1-size),size});
  const focusOn = (hand) => crop(hand.x,hand.y,clamp(hand.size*2.40,.36,.59));
  const sweep = [crop(.50,.50,.57),crop(.31,.31,.62),crop(.69,.31,.62),whole,
    crop(.31,.69,.62),crop(.69,.69,.62),whole];

  function handBox(marks,aspect = 4/3) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const {x,y} of marks) {
      x0 = Math.min(x0,x); x1 = Math.max(x1,x); y0 = Math.min(y0,y); y1 = Math.max(y1,y);
    }
    return {x:(x0+x1)*.5,y:(y0+y1)*.5,size:Math.max((x1-x0)*aspect,y1-y0)/Math.min(1,aspect)};
  }

  function selectHand(candidates,previous,holding,aspect = 4/3) {
    if (!candidates.length) return null;
    const distance = (c) => previous ? Math.hypot((c.box.x-previous.x)*aspect,c.box.y-previous.y) : Infinity;
    const near = candidates.reduce((a,b) => distance(a) <= distance(b) ? a : b);
    const sameHand = distance(near) <= Math.max(.16,(previous?.size || 0)*.42);
    if (holding && sameHand && near.pose.hold) return near;
    const candidatesForHeart = candidates.filter((c) => c.pose.gun);
    if (candidatesForHeart.length) {
      const priority = (c) => c.pose.score+(sameHand && c===near ? .07 : 0);
      return candidatesForHeart.reduce((a,b) => priority(a) >= priority(b) ? a : b);
    }
    if (sameHand) return near;
    if (holding && previous) return null;
    return candidates.reduce((a,b) => a.box.size >= b.box.size ? a : b);
  }

  function createSearch() {
    let inView = null, misses = 0, slot = 0, smallHits = 0, lastFocus = -Infinity, lastWide = -Infinity;
    function next(time = 0, confirming = false) {
      if (inView) {
        if (inView !== whole && !confirming && time-lastWide > 1050 && time-lastFocus > 450) return whole;
        return inView;
      }
      if (misses < 2) return whole;
      return sweep[slot++ % sweep.length];
    }
    function report(view,hand,time) {
      if (view === whole) lastWide = time;
      if (!hand) {
        if (view === whole && inView && inView !== whole) return;
        smallHits = 0;
        if (++misses >= 2) inView = null;
        return;
      }
      misses = slot = 0;
      if (view === whole && inView && inView !== whole && hand.size < .25
          && hand.x > inView.x+.09*inView.size && hand.x < inView.x+.91*inView.size
          && hand.y > inView.y+.09*inView.size && hand.y < inView.y+.91*inView.size) return;
      if (view !== whole && inView !== view) lastFocus = time;
      inView = view;
      smallHits = view === whole && hand.size < .24 ? smallHits+1 : 0;
      if (smallHits >= 2 && time-lastFocus > 1150) {
        inView = focusOn(hand);
        smallHits = 0;
        lastFocus = time;
      } else if (view !== whole && hand.size < .19 && time-lastFocus > 520) {
        const focus = focusOn(hand);
        if (focus.size < view.size*.81) {
          inView = focus;
          lastFocus = time;
        }
      }
    }
    return {next,report};
  }

  function restoreLandmarks(landmarks,view) {
    if (!landmarks || view.size === 1) return landmarks;
    return landmarks.map(({x,y,z}) => ({x:view.x+x*view.size,y:view.y+y*view.size,z:(z || 0)*view.size}));
  }

  return {assess,createGate,createSearch,restoreLandmarks,handBox,selectHand,whole,HAND_LOSS_MS};
});
