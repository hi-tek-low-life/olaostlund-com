// confetti.burst({x, y, n, colors, shape}) and confetti.rain({n, colors, shape, grid})
{
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ps = [], live = false, last = 0;
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    cv.width = innerWidth * d; cv.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0);
  };
  addEventListener('resize', size);
  const draw = p => {
    g.save(); g.translate(p.x, p.y); g.fillStyle = p.c;
    if (p.shape === 'pixel') g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
    else {
      g.rotate(p.r); g.scale(1, p.shape === 'square' ? 1 : Math.cos(p.t)); g.beginPath();
      if (p.k === 0) g.rect(-p.s / 2, -p.s / 3, p.s, p.s / 1.5);
      else if (p.k === 1) g.arc(0, 0, p.s / 2, 0, 7);
      else { g.moveTo(-p.s / 2, 0); g.quadraticCurveTo(0, -p.s / 1.5, p.s / 2, 0); g.quadraticCurveTo(0, p.s / 1.5, -p.s / 2, 0); }
      g.fill();
    }
    g.restore();
  };
  const tick = now => {
    const dt = Math.min((now - last) / 16.7, 3); last = now;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      if (!p.grid) { p.vy += .16 * dt; p.vx *= .985; p.vy = Math.min(p.vy, p.max); p.r += p.vr * dt; p.t += .12 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; draw(p);
    }
    ps = ps.filter(p => p.y < innerHeight + 30);
    if (ps.length) requestAnimationFrame(tick); else live = false;
  };
  const add = list => {
    if (!cv.isConnected) { document.body.append(cv); size(); }
    if (still) {
      g.clearRect(0, 0, innerWidth, innerHeight);
      list.slice(0, 70).forEach(p => { p.x = R(0, innerWidth); p.y = R(0, innerHeight); draw(p); });
      setTimeout(() => g.clearRect(0, 0, innerWidth, innerHeight), 2500);
      return;
    }
    ps = ps.concat(list).slice(-900);
    if (!live) { live = true; last = performance.now(); requestAnimationFrame(tick); }
  };
  const base = o => ({ c: pick(o.colors), shape: o.shape || 'paper', k: Math.random() * 3 | 0, s: R(8, 18) * (o.scale || 1), r: R(0, 6), t: R(0, 6), vr: R(-.12, .12), max: R(2.5, 5) });
  window.confetti = {
    burst: o => add(Array.from({ length: o.n || 120 }, () => {
      const a = R(0, 6.283), v = R(3, 17);
      return { ...base(o), x: o.x ?? innerWidth / 2, y: o.y ?? innerHeight / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5 };
    })),
    rain: o => add(Array.from({ length: o.n || 80 }, () => o.grid
      ? { ...base(o), k: 0, grid: 1, shape: 'pixel', s: 10, x: 12 + 24 * (Math.random() * innerWidth / 24 | 0), y: -24 * (1 + Math.random() * 6 | 0), vx: 0, vy: 4 }
      : { ...base(o), x: R(0, innerWidth), y: R(-140, -10), vx: R(-1.5, 1.5), vy: R(1, 3) }))
  };
}
