// The lifelike Ola for the show. Made by make-hd.js from the 3D model page (ola-3d-model-v2/index.html) and show-rig.js: change him there, then run it again.
// olaHD(THREE, renderer, photo) builds him in a scene of his own, with his own lamps, and returns {scene, add, fit}.
// add() puts one more of him in the scene and returns his joints (ola-dance.js moves them); fit() brings the lamps over wherever the figures now stand.
window.olaHD = (T, ren, img) => {
const SH = {
  'glsl-light': `// Studio lighting shared by the hand-written skin and hair shaders. It matches the lamps in the scene.
const vec3 L1 = vec3(.352,.616,.704), L2 = vec3(-.760,.405,-.507), L3 = vec3(.741,.395,-.543);
float lightAmt(vec3 W){ return max(dot(W,L1),0.)*.52 + max(dot(W,L2),0.)*.30 + max(dot(W,L3),0.)*.26 + .50 + .10*W.y; }
float hash2(vec2 q){ return fract(sin(dot(q,vec2(41.3,289.1)))*43758.5); }
float noise2(vec2 q){ vec2 i=floor(q), f=fract(q); f=f*f*(3.-2.*f); return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x), mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x), f.y); }
`,
  'head-vs': `attribute vec2 puv; attribute float tt;
varying vec3 p, n, w; varying vec2 vuv; varying float vt;
void main(){ p = position; n = normal; w = normalize(mat3(modelMatrix)*normal); vuv = puv; vt = tt; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }
`,
  'head-fs': `uniform sampler2D photo, mask, tone; uniform vec3 skin, hairDark, hairLight;
varying vec3 p, n, w; varying vec2 vuv; varying float vt;
void main(){
  vec3 N = normalize(n), W = normalize(w);
  float a = atan(p.z + .02, p.x);
  float edge = (noise2(vec2(a*40., vt*30.)) - .5)*.05;
  // Where hair grows: over the top, down the back to the nape, and behind a line from the temple to the ear
  float back = 1. - smoothstep(-.02, .05, p.z + .02 + edge - (vt < .5 ? (.5-vt)*.75 : -max(0., vt-.6)*.9));
  float nape = 1. - smoothstep(.86, .92, vt + edge);
  float top  = 1. - smoothstep(.17, .24, vt + edge + max(0., p.z)*.12);
  float hm = max(back*nape, top);
  float strand = noise2(vec2(a*34. + vt*7., vt*7.))*.6 + noise2(vec2(a*90., vt*16.))*.4;
  vec3 hair = mix(hairDark, hairLight, strand*strand);
  float d = lightAmt(W);
  vec2 uv = vec2(vuv.x/500., 1. - vuv.y/500.);
  vec3 local = texture2D(tone, mix(uv, vec2(.45,.62), .1)).rgb;       // the skin tone the photo has near this spot
  vec3 sk = mix(local, skin, smoothstep(.55, .1, N.z)) * (d/.87);
  sk = mix(sk, sk*vec3(1.05,.93,.9), .3*(1.-smoothstep(.55,1.,d)));     // warmer where the light falls off
  vec3 col = mix(sk, hair*d, hm);
  float k = smoothstep(mix(.42,.16,smoothstep(.2,.4,vt)), mix(.72,.5,smoothstep(.2,.4,vt)), N.z) * step(-.02, p.z) * smoothstep(0.,.05,vt) * texture2D(mask, uv).r;
  vec3 ph = texture2D(photo, uv).rgb;
  gl_FragColor = vec4(mix(col, ph*(.9+.12*min(1.,d)), k), 1.);
}
`,
  'skin-vs': `varying vec3 w, wp, op;
void main(){ op = position; w = normalize(mat3(modelMatrix)*normal); vec4 q = modelMatrix*vec4(position,1.); wp = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }
`,
  'skin-fs': `uniform vec3 base; uniform vec2 shade;    // shade: the two heights between which the skin falls into shadow
varying vec3 w, wp, op;
void main(){
  vec3 W = normalize(w); if(!gl_FrontFacing) W = -W;
  vec3 V = normalize(cameraPosition - wp);
  float d = lightAmt(W);
  vec3 col = base*(d/.87);
  col = mix(col, col*vec3(1.05,.93,.9), .3*(1.-smoothstep(.55,1.,d)));
  col += vec3(.05,.025,.02)*pow(1.-max(dot(W,V),0.),3.);
  col *= .97 + .06*noise2(op.xy*70.+op.z*31.);
  col *= mix(1., .78, smoothstep(shade.x, shade.y, op.y));
  gl_FragColor = vec4(col,1.);
}
`,
  'hair-vs': `attribute vec3 col, tang; varying vec3 C, w, tw, wp;
void main(){ C = col; w = normalize(mat3(modelMatrix)*normal); tw = normalize(mat3(modelMatrix)*tang); vec4 q = modelMatrix*vec4(position,1.); wp = q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }
`,
  'hair-fs': `varying vec3 C, w, tw, wp;
void main(){
  vec3 W = normalize(w), Tg = normalize(tw), V = normalize(cameraPosition - wp);
  float d = lightAmt(W);
  float th = dot(Tg, normalize(L1 + V));
  float sp = pow(max(1.-th*th, 0.), 28.) * max(dot(W,L1)+.35, 0.);    // the band of shine that runs across combed hair
  gl_FragColor = vec4(C*d*.98 + (C*.5+vec3(.2))*sp*.28, 1.);
}
`
};
const PI = Math.PI, GL = id => SH[id];
let seed = 7; const rnd = () => (seed = seed*16807 % 2147483647) / 2147483647;      // repeatable, so the figure is the same on every load
const G = (d, s) => Math.exp(-d*d/(2*s*s)), smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x-a)/(b-a))); return u*u*(3-2*u); };

// ---------- renderer, lights, studio reflections ----------
ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(), lamps = new T.Group(), man = new T.Group(), parts = {}; scene.add(lamps);      // lamps: every lamp, moved as one to stay over the figures
// A joint: a named group that turns about the point at, holding pieces that keep their places on the standing figure
const joint = (name, at, parent) => { const g = new T.Group(), inner = new T.Group(); g.name = name; g.position.set(at[0],at[1],at[2]); inner.position.set(-at[0],-at[1],-at[2]); g.add(inner); parent.add(g); return {g, inner}; };
const REST = {pelvis:[0,3.62,0], x:.308, hip:3.6, knee:1.98, ankle:.2, z:.01, thigh:1.62, shin:1.78, toesOut:.16};      // where the leg joints are on the standing figure, and how long its two halves are
const top = joint('body', REST.pelvis, man).inner;      // everything above the legs: it sways, leans and twists as one over the hips
let into = top;                                         // the group new pieces are added to
scene.add(new T.HemisphereLight(0xffffff, 0xb9bcc4, .5));
const lamp = (x,y,z,i) => { const l = new T.DirectionalLight(0xffffff, i); l.position.set(x,y,z); lamps.add(l, l.target); return l; };
const key = lamp(10,17.5,20,1.05);      /* the same direction as on the model page, from further off, so that a row of figures fits in its shadow map */ key.castShadow = true; key.shadow.mapSize.set(1024,1024); Object.assign(key.shadow.camera, {left:-4, right:4, top:9, bottom:-2, far:30}); key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 5;
lamp(-7.5,4,-5,.85); lamp(7.5,4,-5.5,.7); lamp(-6,3,6,.25);
{ // a plain studio for the shoes and zip to reflect: pale ceiling, grey walls, dark floor, three soft boxes
  const env = new T.Scene(), c = document.createElement('canvas'); c.width = 16; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0,0,0,256);
  gr.addColorStop(0,'#ffffff'); gr.addColorStop(.45,'#c4c7cd'); gr.addColorStop(.56,'#85888e'); gr.addColorStop(1,'#34353a'); g.fillStyle = gr; g.fillRect(0,0,16,256);
  env.add(new T.Mesh(new T.SphereGeometry(50,32,16), new T.MeshBasicMaterial({map:new T.CanvasTexture(c), side:T.BackSide})));
  const box = (x,y,z,w,h,i) => { const m = new T.Mesh(new T.PlaneGeometry(w,h), new T.MeshBasicMaterial({color:new T.Color(i,i,i), side:T.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,4,0); env.add(m); };
  box(8,12,10,10,8,4); box(-12,8,-6,8,10,2.5); box(10,6,-10,6,8,2);
  scene.environment = new T.PMREMGenerator(ren).fromScene(env, .03).texture;
}

// ---------- materials ----------
const std = (c, r, m=0, o={}) => new T.MeshStandardMaterial({color:new T.Color(c).convertSRGBToLinear(), roughness:r, metalness:m, ...o});
const NOISE3 = 'float h3(vec3 q){return fract(sin(dot(q,vec3(41.3,289.1,97.7)))*43758.5);}\nfloat n3(vec3 q){vec3 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}';
// Adds a fine woven surface (bump) and the pale edge that soft cloth shows where it turns away from you (sheen)
const cloth = (m, bump, sheen) => { m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 oP;\n' + NOISE3 + '\nfloat bump(vec3 q){return ' + bump + ';}')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float b=bump(oP);vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition),ra=cross(dy,normal),rb=cross(normal,dx);float dt=dot(dx,ra);normal=normalize(abs(dt)*normal+sign(dt)*(dFdx(b)*ra+dFdy(b)*rb));}')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb+=vec3(' + sheen + ')*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.5);\n#include <tonemapping_fragment>');
  }; m.customProgramCacheKey = () => bump + sheen; return m; };
const SKIN = new T.Vector3(.78,.55,.44);       // replaced by the tone measured from the photo
const skinMat = (tint, shade=[99,100]) => new T.ShaderMaterial({side:T.DoubleSide, uniforms:{base:{value:SKIN}, shade:{value:new T.Vector2(shade[0],shade[1])}}, vertexShader:GL('skin-vs'), fragmentShader:GL('glsl-light')+GL('skin-fs').replace('base*(d/.87)', 'base*vec3('+tint+')*(d/.87)')});
const M = {
  jacket: cloth(std(0x1a1c22,.74,0,{side:T.DoubleSide}), '.004*n3(q*vec3(7.,4.,7.))+.0009*n3(q*80.)+.0005*n3(q*220.)', '.035,.037,.045'),
  trim:   cloth(std(0x111216,.92,0,{side:T.DoubleSide}), '.004*sin(q.x*260.)*sin(q.z*260.)+.0015*n3(q*90.)', '.02,.021,.025'),
  pants:  cloth(std(0x17171a,.9), '.005*n3(q*vec3(10.,4.,10.))+.0012*n3(q*60.)+.0006*n3(q*190.)', '.022,.022,.025'),
  shoe: std(0x0b0b0d,.45), sole: std(0x060607,.75), zip: std(0x4a4c53,.35,.85,{side:T.DoubleSide}),
  hand: skinMat('.97,.93,.92'), neck: skinMat('.95,.9,.88',[6.3,6.6]), ear: skinMat('.98,.93,.9')
};

// ---------- lofting: a smooth skin stretched over a stack of rounded cross sections ----------
// Smooth interpolation through keyed values
const at = (keys, y) => { let i = 0; while (i < keys.length-2 && y > keys[i+1][0]) i++;
  const a = keys[Math.max(0,i-1)], b = keys[i], c = keys[i+1], d = keys[Math.min(keys.length-1,i+2)], u = Math.min(1, Math.max(0, (y-b[0])/(c[0]-b[0])));
  return b.map((_,k) => { const h = c[0]-b[0], m1 = (c[k]-a[k])/((c[0]-a[0])||1)*h, m2 = (d[k]-b[k])/((d[0]-b[0])||1)*h, u2 = u*u, u3 = u2*u; return (2*u3-3*u2+1)*b[k] + (u3-2*u2+u)*m1 + (-2*u3+3*u2)*c[k] + (u3-u2)*m2; }); };
// key = [along, centreA, centreB, radiusA, radiusB]. axis 'y' stacks upward (A = x, B = z); axis 'z' stacks front to back (A = x, B = y).
const loft = (keys, mat, {rings=40, seg=40, pow=2.3, bend, caps=true, parent=into, axis='y', floor=-1e9, span}={}) => {
  const l0 = span ? span[0] : keys[0][0], l1 = span ? span[1] : keys[keys.length-1][0], v = [], ix = [], e = 2/pow, flip = axis === 'z';
  const tri = (a,b,c) => flip ? ix.push(a,c,b) : ix.push(a,b,c);
  for (let r = 0; r <= rings; r++) { const l = l0+(l1-l0)*r/rings, k = at(keys,l);
    for (let s = 0; s < seg; s++) { const a = s/seg*PI*2, c = Math.cos(a), n = Math.sin(a);
      const A = k[1]+Math.sign(c)*Math.pow(Math.abs(c),e)*Math.max(k[3],0), B = k[2]+Math.sign(n)*Math.pow(Math.abs(n),e)*Math.max(k[4],0);
      let p = flip ? [A, Math.max(B,floor), l] : [A, l, B]; if (bend) p = bend(p, a, r/rings); v.push(p[0],p[1],p[2]); } }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r*seg+s, b = r*seg+(s+1)%seg; tri(a,a+seg,b); tri(b,a+seg,b+seg); }
  if (caps) for (const r of [0,rings]) { const c = v.length/3, b = r*seg; let x = 0, y = 0, z = 0; for (let s = 0; s < seg; s++) { x += v[(b+s)*3]; y += v[(b+s)*3+1]; z += v[(b+s)*3+2]; } v.push(x/seg,y/seg,z/seg);
    for (let s = 0; s < seg; s++) r ? tri(b+s, c, b+(s+1)%seg) : tri(b+s, b+(s+1)%seg, c); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v,3)); g.setIndex(ix); g.computeVertexNormals();
  const o = new T.Mesh(g, mat); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const out = (p, a, k) => { p[0] += Math.cos(a)*k; p[2] += Math.sin(a)*k; return p; };

// ---------- jacket ----------
const TORSO = [[3.70,0,0,.60,.40],[3.80,0,0,.612,.41],[3.92,0,.005,.63,.428],[4.30,0,.018,.615,.425],[4.80,0,.02,.635,.43],[5.30,0,.02,.675,.435],[5.62,0,.005,.715,.42],[5.85,0,-.02,.775,.385],[5.97,0,-.03,.77,.355],[6.05,0,-.04,.70,.33],[6.13,0,-.045,.56,.305],[6.21,0,-.05,.38,.28],[6.29,0,-.05,.27,.255]];
// Cloth gathers above the hem band and creases at the waist; the zip line stays flat
const torsoBend = (p, a) => { const y = p[1], flat = 1-G(a-PI/2,.24);
  return out(p, a, flat*smooth(3.8,3.96,y)*(.004*G(y-4.02,.2)*Math.sin(a*11+Math.sin(y*5)*1.2) + .010*G(y-4.5,.4)*Math.sin(a*6+y*7)*Math.sin(y*9+a) + .005*G(y-5.3,.5)*Math.sin(a*4+y*3))); };
const torsoPt = (a, y, lift=0) => { const k = at(TORSO,y), e = 2/2.6, c = Math.cos(a), n = Math.sin(a);
  return out(torsoBend([k[1]+Math.sign(c)*Math.pow(Math.abs(c),e)*k[3], y, k[2]+Math.sign(n)*Math.pow(Math.abs(n),e)*k[4]], a), a, lift); };
loft(TORSO, M.jacket, {rings:90, seg:84, pow:2.6, bend:torsoBend});
loft([[3.655,0,0,.588,.391],[3.68,0,0,.613,.411],[3.74,0,0,.617,.415],[3.775,0,0,.607,.406]], M.jacket, {rings:10, seg:100, pow:2.6});      // turned hem
// A flat band that follows the jacket front between two points given as (angle round the body, height)
const strip = (a0, y0, a1, y1, w, mat, lift, n=30) => { const v = [], ix = [], R = .5, dx = (a1-a0)*R, dy = y1-y0, L = Math.hypot(dx,dy)||1, pa = -dy/L*w/R, py = dx/L*w;
  for (let i = 0; i <= n; i++) { const u = i/n, a = a0+(a1-a0)*u, y = y0+(y1-y0)*u; v.push(...torsoPt(a-pa,y-py,lift), ...torsoPt(a+pa,y+py,lift)); if (i < n) { const q = i*2; ix.push(q,q+1,q+2,q+1,q+3,q+2); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v,3)); g.setIndex(ix); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.receiveShadow = true; top.add(m); };
strip(PI/2,3.66,PI/2,6.14,.022,M.trim,.006,60); strip(PI/2,3.66,PI/2,6.14,.005,M.zip,.009,60);                                                // zip tape and teeth
{ const p = torsoPt(PI/2,6.05,.018), slider = new T.Mesh(new T.BoxGeometry(.036,.05,.016), M.zip), tab = new T.Mesh(new T.BoxGeometry(.022,.08,.008), M.zip);
  slider.position.set(p[0],p[1],p[2]); tab.position.set(p[0],p[1]-.062,p[2]+.004); tab.rotation.x = -.12; top.add(slider, tab); }
for (const s of [-1,1]) { strip(PI/2-s*.62,4.62,PI/2-s*.86,4.12,.013,M.trim,.007); strip(PI/2-s*.62,4.62,PI/2-s*.86,4.12,.004,M.zip,.010);       // slanted hand pockets
  strip(PI/2-s*.3,6.1,PI/2-s*1.0,5.5,.006,M.trim,.004); }                                                                                      // seams from the collar to the armpits
// Stand collar, open at the front
{ const v = [], ix = [], n = 64, rows = 10, gap = .24;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const u = j/rows, a = PI/2+gap*(.35+u)+(PI*2-2*gap*(.35+u))*i/n, f = Math.pow(Math.max(0,Math.sin(a)),3), r = .275+.035*u+.03*f*u; v.push(Math.cos(a)*r*1.02, 6.2+u*(.3-.12*f)-.1*f, -.05+Math.sin(a)*r*.93); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j*(n+1)+i; ix.push(a,a+n+1,a+1,a+1,a+n+1,a+n+2); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v,3)); g.setIndex(ix); g.computeVertexNormals(); const o = new T.Mesh(g, M.jacket); o.castShadow = o.receiveShadow = true; top.add(o); }

// ---------- arms, hands, legs, shoes ----------
const cap = (a, b, r0, r1, mat) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), m = new T.Mesh(new T.CylinderGeometry(r1,r0,d.length(),14), mat);
  m.position.copy(A).addScaledVector(d,.5); m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0), d.normalize()); m.castShadow = true; into.add(m);
  for (const [q,r] of [[A,r0],[B,r1]]) { const k = new T.Mesh(new T.SphereGeometry(r,14,10), mat); k.position.copy(q); k.castShadow = true; into.add(k); } };
for (const s of [-1,1]) {
  // Sleeve: creases bunch at the elbow, stack above the cuff and fan out from the armpit
  const SLEEVE = [[3.80,s*.81,.125,.112,.122],[3.95,s*.82,.10,.122,.132],[4.30,s*.84,.04,.14,.15],[4.72,s*.85,-.02,.155,.17],[5.20,s*.822,-.03,.176,.196],[5.50,s*.80,-.03,.188,.212],[5.66,s*.772,-.032,.19,.215],[5.80,s*.735,-.035,.175,.19],[5.90,s*.695,-.037,.14,.15],[5.96,s*.66,-.039,.095,.10],[6.0,s*.63,-.04,.04,.04]];
  const crease = (p,a) => { const y = p[1]; return out(p, a, .016*G(y-4.72,.34)*Math.sin(y*26+Math.sin(a*2+s)*1.6)*(.6+.4*Math.sin(a*3+y*4)) + .010*G(y-4.0,.16)*Math.sin(y*38+a*2) + .008*G(y-5.75,.2)*Math.sin(a*5+y*9)); };
  // The arm turns at the shoulder and bends at the elbow. The sleeve is made in two lengths that overlap at the elbow, with a ball of cloth inside the bend.
  const EL = [s*.85,4.72,-.02], upper = joint('shoulder'+s, [s*.69,5.84,-.036], top), lower = joint('elbow'+s, EL, upper.inner); upper.g.rotation.order = 'XZY';      // swing forward, then raise sideways, then turn about its own length
  into = upper.inner; loft(SLEEVE, M.jacket, {rings:64, seg:56, pow:2.1, bend:crease, span:[4.62,6.0]});
  { const ball = new T.Mesh(new T.SphereGeometry(1,28,20), M.jacket); ball.scale.set(.157,.166,.172); ball.position.set(EL[0],EL[1],EL[2]); ball.castShadow = ball.receiveShadow = true; into.add(ball); }
  into = lower.inner; loft(SLEEVE, M.jacket, {rings:52, seg:56, pow:2.1, bend:crease, span:[3.80,4.80]});
  loft([[3.70,s*.806,.14,.10,.11],[3.73,s*.807,.138,.114,.124],[3.82,s*.811,.123,.118,.128],[3.85,s*.812,.118,.108,.118]], M.jacket, {rings:8, seg:40, pow:2.1});      // cuff
  // Hand: palm facing the thigh, fingers loosely curled, thumb forward
  const x = s*.805, z = .15;
  loft([[3.165,x,z+.03,.018,.112],[3.185,x,z+.03,.034,.132],[3.20,x,z+.03,.042,.14],[3.30,x,z+.025,.056,.16],[3.46,x,z+.012,.062,.158],[3.60,x,z,.058,.125],[3.76,x,z-.005,.062,.1]], M.hand, {rings:22, seg:28, pow:2.3});
  [[.115,.30,.034],[.04,.335,.036],[-.035,.31,.033],[-.105,.24,.029]].forEach(([dz,len,r], i) => { let q = [x,3.215,z+.03+dz], ang = .16+i*.05;
    [.46,.30,.24].forEach((f, j) => { const L = len*f, q2 = [q[0]-s*Math.sin(ang)*L, q[1]-Math.cos(ang)*L, q[2]-.012*(i-1.5)*L/.1]; cap(q, q2, r*(1-j*.12), r*(1-(j+1)*.12), M.hand); q = q2; ang += .3+i*.05; }); });
  cap([x-s*.005,3.52,z+.115],[x-s*.035,3.39,z+.2],.042,.036,M.hand); cap([x-s*.035,3.39,z+.2],[x-s*.07,3.285,z+.235],.035,.028,M.hand);
  // Trouser leg: cloth stacks on the shoe and creases behind the knee
  const LEG = [[.13,s*.31,0,.225,.26],[.35,s*.31,-.01,.225,.255],[.90,s*.31,-.03,.232,.258],[1.55,s*.31,-.015,.243,.265],[1.98,s*.308,.01,.252,.272],[2.60,s*.30,.012,.275,.30],[3.10,s*.29,.005,.295,.33],[3.45,s*.28,0,.30,.34],[3.78,s*.25,0,.31,.35]];
  const fold = (p,a) => { const y = p[1], k = at(LEG,y), u = (p[0]-k[1])/k[3]*s; p[2] += .012*Math.pow(Math.max(0,Math.sin(a)),24);
      if (u < 0) p[0] = k[1]-s*k[3]*Math.pow(-u, 1-.6*smooth(2.95,3.3,y));      // above where the legs part, their inner sides square up and meet along the centre seam
      return out(p, a, .016*G(y-.42,.22)*Math.sin(y*34+Math.sin(a*2+s)*1.5) + .008*G(y-1.95,.3)*Math.sin(y*22+a*2+s) + .008*G(y-3.2,.3)*Math.sin(a*3+y*10+s)); };
  // The leg turns at the hip, bends at the knee, and keeps its shoe flat at the ankle. The trouser leg is made in two lengths that meet at the knee, with a ball of cloth there that fills the bend.
  const KN = [s*REST.x,REST.knee,REST.z], hip = joint('hip'+s, [s*REST.x,REST.hip,REST.z], man), knee = joint('knee'+s, KN, hip.inner), ankle = joint('ankle'+s, [s*REST.x,REST.ankle,REST.z], knee.inner);
  hip.g.rotation.order = 'ZXY'; ankle.g.rotation.order = 'XZY';
  into = hip.inner; loft(LEG, M.pants, {rings:62, seg:56, pow:2.2, bend:fold, span:[1.95,3.78]});
  { const ball = new T.Mesh(new T.SphereGeometry(1,28,20), M.pants); ball.scale.set(.262,.268,.284); ball.position.set(KN[0],KN[1],KN[2]); ball.castShadow = ball.receiveShadow = true; into.add(ball); }
  into = knee.inner; loft(LEG, M.pants, {rings:58, seg:56, pow:2.2, bend:fold, span:[.13,2.01]});
  // Shoe: a leather upper shaped along its length, on a flat sole, toes turned out a little
  const foot = new T.Group(); foot.position.set(s*.31,0,-.02); foot.rotation.y = s*REST.toesOut; foot.rotation.order = 'YXZ'; foot.name = 'foot'+s; ankle.inner.add(foot);
  loft([[-.34,0,.16,.02,.05],[-.31,0,.19,.10,.13],[-.22,0,.24,.15,.22],[-.08,0,.27,.165,.26],[.08,0,.205,.175,.175],[.28,0,.155,.19,.115],[.50,0,.13,.18,.085],[.66,0,.11,.12,.06],[.72,0,.10,.02,.025]], M.shoe, {rings:40, seg:36, pow:2.4, axis:'z', floor:.07, parent:foot});
  loft([[0,0,.19,.18,.53],[.02,0,.19,.196,.546],[.075,0,.19,.196,.546],[.09,0,.19,.186,.532]], M.sole, {rings:6, seg:48, pow:2.5, parent:foot, bend:p => { p[0] *= .84+.16*smooth(-.3,.3,p[2]); return p; }});
  into = top;
}
loft([[3.0,0,0,.04,.06],[3.08,0,0,.14,.18],[3.3,0,0,.3,.25],[3.8,0,0,.45,.28]], M.pants, {rings:20, seg:40, pow:2.6});      // fills the centre seam
loft([[5.9,0,-.07,.27,.25],[6.15,0,-.06,.225,.22],[6.4,0,-.05,.205,.21],[6.62,0,-.055,.2,.21],[6.8,0,-.07,.2,.2]], M.neck, {rings:20, seg:36});

// ---------- the photo, straightened ----------
// In the photo his head is rolled about 7 degrees and turned a little to one side. TH levels the eyes; the per-row mapping in headPt squares the face up.
const TH = 6.7*PI/180, MX = 224.25, MY = 157.5, cT = Math.cos(TH), sT = Math.sin(TH);          // roll, and the point midway between the eyes
const straight = (x, y) => [MX+(x-MX)*cT-(y-MY)*sT, MY+(x-MX)*sT+(y-MY)*cT];
// Outlines traced on the original photo: the whole head (left and right edges by row) and the bare skin of the face
const HEAD_L = [[205,3],[166,14],[146,30],[135,55],[131,80],[132,110],[142,140],[150,165],[154,190],[160,215],[173,240],[190,262],[206,276],[226,286]];
const HEAD_R = [[243,3],[280,14],[300,30],[313,55],[318,80],[319,110],[318,140],[317,165],[316,190],[311,215],[302,240],[284,262],[268,276],[246,286]];
const FACE = [[160,122],[172,98],[196,84],[226,78],[256,78],[283,87],[300,105],[308,130],[312,160],[313,195],[307,226],[295,251],[277,271],[255,283],[238,286],[220,280],[200,266],[182,246],[167,220],[158,190],[156,160]];
const outline = [...HEAD_L, ...HEAD_R.slice().reverse()].map(p => straight(p[0],p[1])), face = FACE.map(p => straight(p[0],p[1]));
const YT = Math.min(...outline.map(p => p[1])), YB = Math.max(...outline.map(p => p[1])), Y0 = Math.ceil(YT);
const ROW = []; for (let y = Y0; y <= Math.floor(YB); y++) { let lo = 1e9, hi = -1e9; outline.forEach((a, i) => { const b = outline[(i+1)%outline.length]; if ((a[1]-y)*(b[1]-y) <= 0 && a[1] !== b[1]) { const x = a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]); lo = Math.min(lo,x); hi = Math.max(hi,x); } }); ROW.push([lo,hi]); }
for (let pass = 0; pass < 8; pass++) for (let i = 1; i < ROW.length-1; i++) for (const k of [0,1]) ROW[i][k] = (ROW[i-1][k]+2*ROW[i][k]+ROW[i+1][k])/4;
const rowAt = y => { const f = Math.min(ROW.length-1.001, Math.max(0, y-Y0)), i = f|0, u = f-i, lo = ROW[i][0]+(ROW[i+1][0]-ROW[i][0])*u, hi = ROW[i][1]+(ROW[i+1][1]-ROW[i][1])*u; return {hw:Math.max((hi-lo)/2,.5), xc:(lo+hi)/2}; };

// ---------- head ----------
const PX = 283, HY = 6.44, HZ = -.02;                       // photo pixels per unit, chin height, centre depth
const FZ = [[0,.06],[.05,.22],[.14,.33],[.28,.4],[.42,.425],[.52,.405],[.64,.42],[.76,.425],[.88,.405],[.96,.37],[1,.31]];      // front of the head by height
const BZ = [[0,.08],[.05,.25],[.15,.385],[.35,.465],[.55,.45],[.72,.375],[.86,.285],[1,.2]];                                     // back of the head by height
// A point on the head: a = angle round it (PI/2 is the nose), t = 0 at the crown to 1 at the chin. Also returns where that point sits in the straightened photo.
const headPt = (a, t, lift=0) => { const y = YT+t*(YB-YT), {hw, xc} = rowAt(y), c = Math.cos(a), n = Math.sin(a), e = 2/2.25;
  const x = Math.sign(c)*Math.pow(Math.abs(c),e)*hw/PX; let z = Math.sign(n)*Math.pow(Math.abs(n),e)*(n > 0 ? at(FZ,t)[1] : at(BZ,t)[1]);
  // The mesh is symmetric. Each row of the photo is turned so that the line between the eyes lands on the centre and the head's edges land on the sides.
  const turn = Math.max(-.45, Math.min(.45, (xc-MX)/hw)), xp = x*PX, u = xc+xp*Math.sqrt(1-turn*turn)-Math.sqrt(Math.max(hw*hw-xp*xp,0))*turn;
  if (n > 0) { const nose = MX+1.2+(y-150)*.03;
    z += n*(.105*G(u-nose,11+Math.max(0,y-150)*.13)*(y < 185 ? Math.max(0,Math.min(1,(y-128)/56)) : Math.max(0,1-(y-185)/17))
          - .03*(G(u-185.75,17)+G(u-262.75,17))*G(y-158,10) + .018*(G(u-187,24)+G(u-262,24))*G(y-139,8)
          + .022*(G(u-176,20)+G(u-273,20))*G(y-196,18) + .018*G(u-228,26)*G(y-224,12) + .022*G(u-226,20)*G(y-268,10)); }
  let px = x; if (t < .8 && n < .25) { const h = (.25-n)*.8*.02*(1+.3*Math.sin(a*19+t*30)); px += c*h; z += n*h; }
  return {p:[px+c*lift, HY+(YB-y)/PX+lift*.35, z+HZ+n*lift], u, v:y}; };
const headGeo = () => { const rows = 120, seg = 132, v = [], uv = [], tt = [], ix = [];
  for (let r = 0; r <= rows; r++) { const t = .5-.5*Math.cos(PI*r/rows); for (let s = 0; s < seg; s++) { const q = headPt(s/seg*PI*2, t); v.push(...q.p); uv.push(q.u,q.v); tt.push(t); } }
  for (let r = 0; r < rows; r++) for (let s = 0; s < seg; s++) { const a = r*seg+s, b = r*seg+(s+1)%seg; ix.push(a,b,a+seg,b,b+seg,a+seg); }
  const top = v.length/3; v.push(0,HY+(YB-YT)/PX+.004,HZ, 0,HY,HZ+.05); uv.push(MX,YT,MX,YB); tt.push(0,1); for (let s = 0; s < seg; s++) ix.push(top,(s+1)%seg,s, top+1,rows*seg+s,rows*seg+(s+1)%seg);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v,3)); g.setAttribute('puv', new T.Float32BufferAttribute(uv,2)); g.setAttribute('tt', new T.Float32BufferAttribute(tt,1)); g.setIndex(ix); g.computeVertexNormals(); return g; };
// Hair: thousands of strands combed back over the crown and down the sides and back, coloured from the hair in the photo
const hairGeo = (pal, pix) => { const v = [], nn = [], cc = [], tg = [], ix = [], K = 6, V3 = T.Vector3;
  for (let i = 0; i < 8000; i++) { const a = rnd()*PI*2, t0 = .02+Math.pow(rnd(),.85)*.86, n0 = Math.sin(a), root = headPt(a,t0), zr = root.p[2]-HZ;
    if (t0 > .08 && rnd() < smooth(.3,.8,n0)) continue;                                                              // the photo already shows the hair at the front
    if (!((zr < (t0 < .5 ? (.5-t0)*.75 : -Math.max(0,t0-.6)*.9) && t0 < .88) || t0+Math.max(0,zr)*.12 < .2)) continue;     // same hairline as the head shader
    if (root.p[1] > HAT_Y+.03 && rnd() < .65) continue;      /* under the hat, where little of it shows, the hair is thinner */
    if (Math.abs(root.v-178) < 27 && Math.abs(zr+.03) < .09) continue;                               // leave the ears clear
    const up = smooth(.62,.85,root.p[1]-HY), len = (.11+rnd()*.09)*(1+up*1.6), lift = (.004+rnd()*.008)*(1+up*3.5), wd = .0056+rnd()*.003;
    let c = pal[(rnd()*pal.length)|0]; if ((Math.abs(t0-.42) < .16 && zr > -.2 && rnd() < .4) || rnd() < .05) { const g = .6+rnd()*.12; c = [g+.02,g,g-.02]; }      // grey at the temples
    const sh = .9+rnd()*.2; c = c.map(x => x*sh);
    let q = root.p; const pts = [q];
    for (let k = 1; k <= K; k++) { const zz = q[2]-HZ, top = smooth(.62,.85,q[1]-HY), behind = smooth(0,-.25,zz);      // combed back over the crown and above the ears, falling straight down at the back
      const D = new V3(q[0]*.5*top, -(.35+.65*behind)*(1-top)-.25*top, -(1-.9*behind)*(1-top)-1.15*top).normalize().multiplyScalar(len/K), q2 = [q[0]+D.x, q[1]+D.y, q[2]+D.z];
      const tt = Math.min(.9, Math.max(.012, (YB-(q2[1]-HY)*PX-YT)/(YB-YT))); q = headPt(Math.atan2(q2[2]-HZ,q2[0]), tt, lift*Math.sin(PI*(.15+.75*k/K))).p; pts.push(q); }
    const b0 = v.length/3;
    for (let k = 0; k <= K; k++) { const u = k/K, p = pts[k], A = pts[Math.max(0,k-1)], B = pts[Math.min(K,k+1)], tan = new V3(B[0]-A[0],B[1]-A[1],B[2]-A[2]).normalize(), nor = new V3(p[0],.35,p[2]-HZ).normalize(), side = new V3().crossVectors(tan,nor).normalize().multiplyScalar(wd*(1-u*.8)), d = .72+.28*u;
      v.push(p[0]-side.x,p[1]-side.y,p[2]-side.z, p[0]+side.x,p[1]+side.y,p[2]+side.z); for (let j = 0; j < 2; j++) { nn.push(nor.x,nor.y,nor.z); tg.push(tan.x,tan.y,tan.z); cc.push(c[0]*d,c[1]*d,c[2]*d); }
      if (k < K) { const q4 = b0+k*2; ix.push(q4,q4+1,q4+2,q4+1,q4+3,q4+2); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v,3)); g.setAttribute('normal', new T.Float32BufferAttribute(nn,3)); g.setAttribute('col', new T.Float32BufferAttribute(cc,3)); g.setAttribute('tang', new T.Float32BufferAttribute(tg,3)); g.setIndex(ix); return g; };

const start = img => {
  // The photo turned upright: once large for the face itself, once small for measuring colours
  const big = document.createElement('canvas'); big.width = big.height = 1600; const bg = big.getContext('2d'); bg.imageSmoothingQuality = 'high';
  bg.setTransform(3.2,0,0,3.2,0,0); bg.translate(MX,MY); bg.rotate(TH); bg.translate(-MX,-MY); bg.drawImage(img,0,0); bg.setTransform(1,0,0,1,0,0);
  { const A = bg.getImageData(0,0,1600,1600), s = A.data, o = new Uint8ClampedArray(s), R = 3, W4 = 6400;                   // a light sharpen, since the photo is small
    for (let y = R; y < 1000; y++) for (let x = 360; x < 1100; x++) { const i = y*W4+x*4; for (let c = 0; c < 3; c++) { const m = (o[i+c-4*R]+o[i+c+4*R]+o[i+c-W4*R]+o[i+c+W4*R])/4; s[i+c] = o[i+c]+(o[i+c]-m)*.55; } } bg.putImageData(A,0,0); }
  const canvas = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')); return c; };
  const poly = (g, pts, k) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0]*k,p[1]*k) : g.moveTo(p[0]*k,p[1]*k)); g.closePath(); g.fillStyle = '#fff'; g.fill(); };
  const small = canvas(500, g => { g.translate(MX,MY); g.rotate(TH); g.translate(-MX,-MY); g.drawImage(img,0,0); }), sd = small.getContext('2d').getImageData(0,0,500,500).data;
  const pix = (x, y) => { const i = (Math.min(499,Math.max(0,y|0))*500+Math.min(499,Math.max(0,x|0)))*4; return [sd[i]/255, sd[i+1]/255, sd[i+2]/255]; };
  const od = canvas(500, g => g.drawImage(img,0,0)).getContext('2d').getImageData(0,0,500,500).data;
  // Skin tone map: the face blurred, so the sides of the head can continue the colour the photo has nearby
  const N = 100, tc = canvas(N, g => g.drawImage(small,0,0,N,N)), tg = tc.getContext('2d'), td = tg.getImageData(0,0,N,N), wd = canvas(N, g => poly(g, face, N/500)).getContext('2d').getImageData(0,0,N,N).data;
  const ch = [0,1,2,3].map(() => new Float32Array(N*N)); for (let i = 0; i < N*N; i++) { const w = wd[i*4+3]/255; ch[3][i] = w; for (let c = 0; c < 3; c++) ch[c][i] = td.data[i*4+c]*w; }
  const blur = a => { const R = 4, o = new Float32Array(N*N); for (let pass = 0; pass < 3; pass++) for (const [dx,dy] of [[1,0],[0,1]]) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -R; k <= R; k++) s += a[Math.min(N-1,Math.max(0,y+k*dy))*N+Math.min(N-1,Math.max(0,x+k*dx))]; o[y*N+x] = s/(2*R+1); } a.set(o); } };
  const sum = a => a.reduce((s, x) => s+x, 0), tot = sum(ch[3]), mean = [0,1,2].map(c => sum(ch[c])/tot); ch.forEach(blur);
  for (let i = 0; i < N*N; i++) for (let c = 0; c < 3; c++) td.data[i*4+c] = ch[3][i] > .04 ? ch[c][i]/ch[3][i] : mean[c]; tg.putImageData(td,0,0);
  SKIN.set(mean[0]/255, mean[1]/255, mean[2]/255);
  // Hair colours picked from the hair in the photo
  const pal = []; for (let i = 0; i < 500; i++) { const r = rnd(), o = r < .7 ? [170+rnd()*120, 22+rnd()*46] : r < .85 ? [138+rnd()*20, 95+rnd()*55] : [302+rnd()*14, 60+rnd()*60], c = pix(...straight(o[0],o[1])), l = (c[0]+c[1]+c[2])/3; if (l < .8 && l > .07 && c[1] < c[0]+.02) pal.push(c); }
  const hm = [0,1,2].map(c => pal.reduce((s, q) => s+q[c], 0)/pal.length); pal.forEach(c => { for (let k = 0; k < 3; k++) c[k] = c[k]*.55+hm[k]*.45; });      // keep the range, lose the glare
  // Jacket colour from the shoulder in the photo
  { let r = 0, g = 0, b = 0, n = 0; for (let y = 440; y < 495; y += 3) for (let x = 90; x < 200; x += 3) { const i = (y*500+x)*4; r += od[i]; g += od[i+1]; b += od[i+2]; n++; } const k = .52/255/n; M.jacket.color.setRGB(r*k,g*k,b*k).convertSRGBToLinear(); }

  const tex = t => { t.needsUpdate = true; t.minFilter = T.LinearFilter; t.generateMipmaps = false; return t; }, photo = tex(new T.Texture(big)); photo.anisotropy = 8;
  const centre = outline.reduce((s, p) => [s[0]+p[0]/outline.length, s[1]+p[1]/outline.length], [0,0]);
  const mask = tex(new T.Texture(canvas(125, g => poly(g, outline.map(p => [centre[0]+(p[0]-centre[0])*.985, centre[1]+(p[1]-centre[1])*.985]), .25))));
  const NK = [0,6.42,-.05], neck = new T.Group(), hg = parts.head = new T.Group(); neck.name = 'neck'; neck.position.set(NK[0],NK[1],NK[2]); hg.scale.setScalar(1.04); hg.position.set(-NK[0], HY*(1-1.04)-NK[1], -NK[2]); neck.add(hg); top.add(neck);      // the head nods about the top of the neck
  const head = new T.Mesh(headGeo(), new T.ShaderMaterial({uniforms:{photo:{value:photo}, mask:{value:mask}, tone:{value:tex(new T.Texture(tc))}, skin:{value:SKIN}, hairDark:{value:new T.Vector3(hm[0]*.5,hm[1]*.48,hm[2]*.46)}, hairLight:{value:new T.Vector3(hm[0]*1.05,hm[1]*1.02,hm[2])}}, vertexShader:GL('head-vs'), fragmentShader:GL('glsl-light')+GL('head-fs')}));
  head.castShadow = true; hg.add(head);
  hg.add(new T.Mesh(hairGeo(pal, pix), new T.ShaderMaterial({side:T.DoubleSide, vertexShader:GL('hair-vs'), fragmentShader:GL('glsl-light')+GL('hair-fs')})));
  // Ears, one each side at eye-to-nose height
  for (const s of [-1,1]) { const g = new T.SphereGeometry(1,44,32), q = g.attributes.position, ex = s*(rowAt(178).hw/PX-.006), ey = HY+(YB-178)/PX;
    for (let i = 0; i < q.count; i++) { const X = q.getX(i), Y = q.getY(i), Z = q.getZ(i), rho = Math.hypot(Y,Z), cup = s*X > 0 ? .022*Math.exp(-Math.pow((rho-.8)/.13,2))-.03*Math.exp(-Math.pow(rho/.42,2)) : 0;
      q.setXYZ(i, ex+s*cup+X*.022+s*Math.max(0,-Z)*.018, ey+Y*.108*(1-.12*Z), HZ-.03+Z*.07-Y*.015); } g.computeVertexNormals(); hg.add(new T.Mesh(g, M.ear)); }
  // Chest logo, taken from the photo
  const lt = new T.CanvasTexture(canvas(256, g => { g.drawImage(img,328,422,76,68,0,0,256,229); const d = g.getImageData(0,0,256,256); for (let i = 0; i < d.data.length; i += 4) d.data[i+3] = Math.max(0, Math.min(255, (Math.max(d.data[i],d.data[i+1],d.data[i+2])-120)*4)); g.putImageData(d,0,0); })); lt.encoding = T.sRGBEncoding;
  const lg = new T.PlaneGeometry(.25,.25,8,8), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) { const X = .34+lp.getX(i), Y = 5.42+lp.getY(i), k = at(TORSO,Y); lp.setXYZ(i, X, Y, k[2]+k[4]*Math.pow(1-Math.pow(X/k[3],2.6),1/2.6)+.022); }
  top.add(new T.Mesh(lg, new T.MeshBasicMaterial({map:lt, transparent:true})));
};

// ---------- hard hat ----------
// (This file is the end of the olaHD function in ola-hd.js: make-hd.js adds it as it stands. It is for the show only; the 3D model page has no hat.)
// A gold hard hat like the one the cartoon Olas wear. It sits across the forehead, a little wider than the head. The group named hat is what the show wobbles.
const HAT_Y = HY+(YB-102)/PX, HAT = {rx:.42, rz:.525, h:.5};
M.hat = std(0xbf8a12,.36,0);      // darker than it looks: under his lamps it comes out the gold of the cartoon hats
const hat = () => { const hold = new T.Group(), g = new T.Group(); g.name = 'hat'; hold.position.set(0,HAT_Y,HZ-.03); hold.rotation.x = -.05; hold.add(g); parts.head.add(hold);
  // The dome: a tube shaped ring by ring, so that the rings are evenly spaced over the curve, with three ribs running over the top from front to back
  loft([[0,0,0,1,1],[1,0,0,1,1]], M.hat, {rings:40, seg:132, pow:2.12, parent:g, bend:p => { const th = p[1]*PI/2, k = Math.pow(Math.max(0,Math.cos(th)),.8), x = p[0]*HAT.rx*k, y = HAT.h*Math.pow(Math.sin(th),.86), z = p[2]*HAT.rz*k;
      const n = new T.Vector3(x/(HAT.rx*HAT.rx), y/(HAT.h*HAT.h)+.15, z/(HAT.rz*HAT.rz)).normalize(), rib = (.02*G(x,.034) + .012*(G(x-.155,.026)+G(x+.155,.026)))*smooth(.04,.34,p[1]);
      return [x+n.x*rib, y+n.y*rib, z+n.z*rib]; }});
  // The brim: a rounded lip all round, drawn out into a peak at the front
  loft([[-.022,0,0,HAT.rx+.03,HAT.rz+.03],[-.014,0,0,HAT.rx+.05,HAT.rz+.05],[-.002,0,0,HAT.rx+.056,HAT.rz+.056],[.008,0,0,HAT.rx+.048,HAT.rz+.048],[.014,0,0,HAT.rx+.02,HAT.rz+.02]], M.hat,
    {rings:8, seg:132, pow:2.12, parent:g, bend:(p,a) => { const f = Math.pow(Math.max(0,Math.sin(a)),2.4); p[2] += .17*f; p[1] -= .03*f; return p; }});
};

// ---------- one scene, any number of figures ----------
const spot = new T.Group();      // what each figure stands on: a disc that catches his shadow, and a soft dark patch under his feet
{ const floor = new T.Mesh(new T.CircleGeometry(1.58,48), new T.ShadowMaterial({opacity:.2})); floor.rotation.x = -PI/2; floor.position.y = .004; floor.receiveShadow = true; spot.add(floor);
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = g.createRadialGradient(128,128,8,128,128,126); r.addColorStop(0,'rgba(20,22,30,.5)'); r.addColorStop(1,'rgba(20,22,30,0)'); g.fillStyle = r; g.fillRect(0,0,256,256);
  const s = new T.Mesh(new T.PlaneGeometry(2.9,2.5), new T.MeshBasicMaterial({map:new T.CanvasTexture(c), transparent:true, depthWrite:false})); s.rotation.x = -PI/2; s.position.y = .008; spot.add(s); }
start(img); hat();
const rigs = [];
// fit(): after the figures are placed, bring the lamps over them and stretch the key lamp's shadow map to cover them all
const fit = () => { if (!rigs.length) return;
  const xs = rigs.map(r => r.position.x), zs = rigs.map(r => r.position.z), cx = (Math.min(...xs)+Math.max(...xs))/2, cz = (Math.min(...zs)+Math.max(...zs))/2;
  lamps.position.set(cx,0,cz);
  const ax = new T.Vector3(), ay = new T.Vector3(), az = new T.Vector3(), p = new T.Vector3(), box = {l:1e9, r:-1e9, b:1e9, t:-1e9, n:1e9, f:-1e9};
  new T.Matrix4().lookAt(key.position, key.target.position, new T.Vector3(0,1,0)).extractBasis(ax,ay,az);
  for (const g of rigs) for (const dx of [-1.9,1.9]) for (const dz of [-1.9,1.9]) for (const y of [-.2,9.4]) { p.set(g.position.x-cx+dx, y, g.position.z-cz+dz).sub(key.position);
    const X = p.dot(ax), Y = p.dot(ay), Z = -p.dot(az); box.l = Math.min(box.l,X); box.r = Math.max(box.r,X); box.b = Math.min(box.b,Y); box.t = Math.max(box.t,Y); box.n = Math.min(box.n,Z); box.f = Math.max(box.f,Z); }
  Object.assign(key.shadow.camera, {left:box.l, right:box.r, bottom:box.b, top:box.t, near:Math.max(.5,box.n-1), far:box.f+1}); key.shadow.camera.updateProjectionMatrix();
  const size = Math.max(box.r-box.l, box.t-box.b) > 13 ? 2048 : 1024;
  if (key.shadow.mapSize.x !== size) { key.shadow.mapSize.set(size,size); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } } };
// add(): one more figure, with its joints by name. The first is the figure itself; the rest are copies that share its shapes and materials.
const add = () => { const m = rigs.length ? man.clone() : man, rig = new T.Group(), part = n => m.getObjectByName(n); rig.add(m, spot.clone()); scene.add(rig); rigs.push(rig); fit();
  return {rig, man:m, rest:REST, body:part('body'), neck:part('neck'), hat:part('hat'),
    arms:[-1,1].map(s => ({s, upper:part('shoulder'+s), lower:part('elbow'+s)})),
    legs:[-1,1].map(s => ({s, hip:part('hip'+s), knee:part('knee'+s), ankle:part('ankle'+s), foot:part('foot'+s)}))}; };
return {scene, add, fit};
};
