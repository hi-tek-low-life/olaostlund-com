// How the lifelike Ola dances. Written by hand (ola-hd.js, which builds him, is made by a script).
// olaDance.move(figure, n, beat) poses one figure: figure is what olaHD(...).add() returned, n is which dance he starts on,
// and beat counts dance cycles in radians (2*PI is one cycle). He does each dance for four cycles, then eases into the next.
// The legs are not posed by angle. Each foot is told where to be, and the hip and knee bend to reach it, so his feet stay on the turntable while his hips move.
window.olaDance = (() => {
  const PI = Math.PI, {sin, cos, max, min, atan2, acos, hypot} = Math, clamp = (x, a, b) => max(a, min(b, x)), ease = x => { x = clamp(x,0,1); return x*x*(3-2*x); };
  // A pose is seven rows of numbers:
  //   hips  [to his left, up, forward] from standing        body  [bow forward, twist, lean]        head  [nod, turn, tilt]
  //   arm   [swing forward, raise sideways, turn inward, bend the elbow], once for each arm
  //   foot  [sideways, up, forward, heel lift, turn], once for each foot
  // The first arm and foot are the ones on the viewer's left when he faces you.
  const mix = (a, b, u) => a.map((row, i) => row.map((x, j) => x+(b[i][j]-x)*u));

  // Step and sway, elbows pumping
  const groove = b => { const s = sin(b), dip = .5-.5*cos(2*b), w = [max(0,s), max(0,-s)];      // w: how far each foot is off its heel
    return [[.2*s, -.04-.1*dip, 0], [.03, .12*s, -.06*s], [.06*cos(2*b), -.1*s, .05*s],
      [.3-.45*s, .25, .2, 1.4+.35*s], [.3+.45*s, .25, .2, 1.4-.35*s],
      [.1*w[0], .03*w[0], 0, .5*w[0], 0], [-.1*w[1], .03*w[1], 0, .5*w[1], 0]]; };
  // One arm points up and out, then down across the body; the other hand rests on the hip
  const point = b => { const u = ease(.5-.62*cos(b)), v = 2*u-1, bob = .5-.5*cos(2*b);
    return [[-.2*v, -.05-.06*bob, 0], [0, .2*v, -.09*v], [.1-.24*u, .35*v, -.06*v],
      [-.3, .72, 1.5, 1.45], [.8-.7*u, -.5+2.85*u, .2-.2*u, .22-.12*u],
      [0, 0, 0, .45*(1-u), 0], [0, 0, 0, .45*u, 0]]; };
  // Both hands push up, twice a cycle, from a crouch
  const roof = b => { const p = ease(.5-.6*cos(2*b)), s = sin(b);
    return [[.06*s, -.24+.2*p, 0], [.1-.14*p, .06*s, 0], [.1-.24*p, 0, .04*s],
      [.95+.95*p, .4+.1*p, 0, 2.15-1.35*p], [.95+.95*p, .4+.1*p, 0, 2.15-1.35*p],
      [0, 0, 0, .3*p, 0], [0, 0, 0, .3*p, 0]]; };
  // The twist: knees bent, shoulders one way, feet the other
  const twist = b => { const s = sin(b), c = cos(b);
    return [[.07*s, -.3+.05*cos(2*b), 0], [.1, .36*s, .04*s], [0, -.3*s, 0],
      [.3+.5*s, .32, .25, 1.5], [.3-.5*s, .32, .25, 1.5],
      [0, 0, -.1*c, .2, -.32*s], [0, 0, .1*c, .2, -.32*s]]; };
  const dances = [groove, point, roof, twist], HOLD = 4;

  // The pose at a beat: the dance of the moment, eased in from the one before over the first half cycle
  const at = (n, b) => { const q = max(0,b)/(2*PI*HOLD), k = Math.floor(q), u = ease((q-k)*HOLD*2), now = dances[(k+n)%dances.length](b);
    return u < 1 ? mix(dances[(k+n+dances.length-1)%dances.length](b), now, u) : now; };

  // Puts a figure in a pose. When the hips sink he sits back a little and leans forward over his feet, as anyone does to keep their balance.
  const put = (f, P) => { const R = f.rest, sink = max(0,-P[0][1]), hips = [P[0][0], P[0][1], P[0][2]-.45*sink], body = P[1], head = P[2];
    f.body.position.set(R.pelvis[0]+hips[0], R.pelvis[1]+hips[1], R.pelvis[2]+hips[2]); f.body.rotation.set(body[0]+.4*sink, body[1], body[2]);
    f.neck.rotation.set(head[0]-.3*sink, head[1], head[2]);
    f.arms.forEach((a, i) => { const [swing, raise, turn, bend] = P[3+i]; a.upper.rotation.set(-swing, -a.s*turn, a.s*raise); a.lower.rotation.x = -bend; });
    f.legs.forEach((l, i) => { const [fx, fy, fz, heel, yaw] = P[5+i];
      // from the hip to where the ankle should be (a lifted heel raises the ankle, so the toes stay on the floor)
      const dx = fx-hips[0], dy = R.ankle+fy+.6*sin(max(0,heel))-R.hip-hips[1], dz = fz-hips[2];
      const side = atan2(dx,-dy), r = hypot(dx,dy), d = min(hypot(r,dz), R.thigh+R.shin-.002), A = R.thigh, B = R.shin;
      const knee = PI-acos(clamp((A*A+B*B-d*d)/(2*A*B),-1,1)), th = atan2(dz,r)+acos(clamp((A*A+d*d-B*B)/(2*A*d),-1,1));      // how far the knee bends, and how far forward the thigh swings
      l.hip.position.set(l.s*R.x+hips[0], R.hip+hips[1], R.z+hips[2]); l.hip.rotation.set(-th,0,side); l.knee.rotation.x = knee;
      l.ankle.rotation.set(th-knee,0,-side);                                                                                 // undoes the leg's tilt, so the shoe stays flat
      l.foot.rotation.set(heel, l.s*R.toesOut+yaw, 0); }); };

  return {dances, at, put, move: (f, n, b) => put(f, at(n, b))};
})();
