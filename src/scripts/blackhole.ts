/**
 * The purple black hole at the top of the home page (its own small WebGL canvas, no libraries).
 *  - It glows brighter and bends toward the pointer as the pointer gets near.
 *  - Very close to it, the cursor is pulled in on a spiral, swallowed, and thrown back out at a random spot near the
 *    middle of the screen. Input is locked for that moment (about 2 seconds), then the pointer is free again.
 * A website can't move the real mouse, so during the pull a stand-in cursor is drawn and the real one is hidden;
 * afterwards the real cursor reappears where the hand actually is. Skipped for touch and reduced-motion users
 * (they just get the quiet glow).
 */
const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';
const FRAG = /* glsl */ `
precision mediump float;
uniform vec2 uRes; uniform vec2 uHC; uniform vec2 uMouse; uniform float uR0; uniform float uTime; uniform float uHover; uniform float uFlash;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, v = 0.0; for (int i = 0; i < 4; i++) { v += a * n2(p); p *= 2.1; a *= 0.5; } return v; }
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);          // y down, like the page
  vec2 q = (frag - uHC) / uR0;
  vec2 m = (uMouse - uHC) / uR0;
  vec2 d = q - m; float dist = length(d) + 1e-4;
  // the light is pulled toward the pointer, with a soft ripple travelling outward from it
  q -= (d / dist) * uHover * 0.34 * exp(-dist * dist * 0.28);
  q += (d / dist) * sin(dist * 11.0 - uTime * 4.0) * 0.014 * uHover * exp(-dist * 0.7);
  float r = length(q);
  float ang = atan(q.y, q.x);
  float down = smoothstep(-0.35, 1.0, -q.y / max(r, 1e-3));            // brighter along the lower rim, like the reference
  float sw = fbm(vec2(ang * 2.2 + uTime * 0.22 + r * 1.6, r * 3.0 - uTime * 0.14));
  float core = exp(-pow((r - 1.0) / (0.032 + 0.012 * uHover), 2.0));
  float inner = exp((min(r, 1.0) - 1.0) * 9.0) * step(r, 1.0);
  float outer = exp(-(max(r, 1.0) - 1.0) * (2.4 - 0.6 * uHover)) * step(1.0, r);
  float halo = exp(-(max(r, 1.0) - 1.0) * 0.95) * step(1.0, r);
  float lens = exp(-pow((r - 1.18 - 0.05 * sw) / 0.1, 2.0)) * (0.35 + 0.65 * down);
  vec3 white = vec3(1.0, 0.9, 1.0), mag = vec3(0.78, 0.3, 1.0), ind = vec3(0.3, 0.12, 0.85);
  vec3 col = white * core * (1.15 + 0.5 * down);
  col += mag * (outer * (0.5 + 0.75 * down) * (0.7 + 0.6 * sw) + inner * 0.55 + lens * 0.55);
  col += ind * halo * (0.22 + 0.5 * down) * (0.7 + 0.5 * sw);
  col += vec3(0.42, 0.12, 0.95) * exp(-pow(length(q - vec2(0.0, 0.55)) * 1.5, 2.0)) * step(r, 1.0) * 0.5;   // the violet "eye" inside
  float dark = smoothstep(0.72, 0.96, r);                              // the middle stays almost black
  col *= mix(0.12, 1.0, dark);
  col *= 1.0 + 0.9 * uHover + 1.6 * uFlash;
  col += white * uFlash * exp(-r * r * 2.0) * 0.9;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x) * smoothstep(0.0, 0.42, uv.y);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(a)), a);
}`;

const ease = { inCubic: (t: number) => t * t * t, outCubic: (t: number) => 1 - Math.pow(1 - t, 3), inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) };

export function mountBlackHole(canvas: HTMLCanvasElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) { canvas.classList.add('is-fallback'); return; }
  const compile = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.classList.add('is-fallback'); return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = U('uRes'), uHC = U('uHC'), uMouse = U('uMouse'), uR0 = U('uR0'), uTime = U('uTime'), uHover = U('uHover'), uFlash = U('uFlash');

  const R0 = () => (innerWidth < 760 ? 70 : 124);          // css px
  const HCY = () => -R0() * 0.3;                          // the hole sits just above the top edge: we see its lower rim
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  let cw = 0, ch = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect(); cw = Math.max(1, r.width); ch = Math.max(1, r.height);
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  size(); addEventListener('resize', size, { passive: true });

  // the hole's centre in viewport coordinates
  const centre = () => { const r = canvas.getBoundingClientRect(); return { x: r.left + cw / 2, y: r.top + HCY() }; };

  let mx = -9999, my = -9999, hover = 0, flash = 0;
  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { mx = e.clientX; my = e.clientY; } }, { passive: true });
  document.addEventListener('pointerleave', () => { mx = my = -9999; });

  /* ── the capture ── */
  let busy = false, cool = 0;
  const lock = () => {
    const shield = document.createElement('div'); shield.className = 'bh-shield'; shield.setAttribute('aria-hidden', 'true');
    const cur = document.createElement('div'); cur.className = 'bh-cursor'; cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M3 2.5 21 10.2l-7.6 2.4L10.8 21z"/></svg>';
    document.body.append(shield, cur);
    document.documentElement.classList.add('bh-lock');
    return { shield, cur };
  };
  const capture = (sx: number, sy: number) => {
    busy = true;
    const { shield, cur } = lock();
    const c = centre();
    const dx = sx - c.x, dy = sy - c.y;
    const r0 = Math.hypot(dx, dy), a0 = Math.atan2(dy, dx);
    // where it lands: somewhere random near the middle of the screen
    const tx = innerWidth * (0.32 + Math.random() * 0.36), ty = innerHeight * (0.4 + Math.random() * 0.26);
    const T_IN = 950, T_HOLD = 280, T_OUT = 950, T_END = T_IN + T_HOLD + T_OUT;
    const t0 = performance.now();
    const put = (x: number, y: number, s: number, rot: number, o: number) => { cur.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${s})`; cur.style.opacity = String(o); };
    const step = (now: number) => {
      const t = now - t0;
      if (t < T_IN) {                                         // spiral in
        const k = ease.inCubic(t / T_IN);
        const rr = r0 * (1 - k), aa = a0 + k * Math.PI * 3.2;
        put(c.x + Math.cos(aa) * rr, c.y + Math.sin(aa) * rr * 0.8, 1 - 0.85 * k, k * 900, 1);
        flash = Math.max(flash, k * 0.45);
      } else if (t < T_IN + T_HOLD) {                         // swallowed: a bright pulse
        const k = (t - T_IN) / T_HOLD;
        put(c.x, c.y, 0.1, 0, 0); flash = 0.45 + 0.55 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.5);
      } else if (t < T_END) {                                 // thrown out
        const k = ease.outCubic((t - T_IN - T_HOLD) / T_OUT);
        const x = c.x + (tx - c.x) * k, y = c.y + (ty - c.y) * k - Math.sin(k * Math.PI) * 70;
        put(x, y, 0.15 + 0.85 * k, (1 - k) * -540, 1); flash *= 0.9;
      } else {
        const ring = document.createElement('div'); ring.className = 'bh-landing'; ring.style.left = `${tx}px`; ring.style.top = `${ty}px`;
        document.body.append(ring); setTimeout(() => ring.remove(), 900);
        cur.style.transition = 'opacity .3s'; cur.style.opacity = '0';
        shield.remove(); document.documentElement.classList.remove('bh-lock');
        setTimeout(() => cur.remove(), 350);
        flash = 0; busy = false; cool = performance.now() + 5000;
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  /* ── render loop (only while the hole is on screen) ── */
  let raf = 0; const start = performance.now();
  const frame = (now: number) => {
    raf = 0;
    const r = canvas.getBoundingClientRect();
    if (r.bottom < 0 || document.hidden) return;                // off screen: stop; the scroll listener restarts it
    const c = centre(); const R = R0();
    const dist = Math.hypot(mx - c.x, my - c.y);
    const want = busy ? 1 : Math.max(0, 1 - dist / (R * 4.2)) ** 1.5;
    hover += (want - hover) * 0.1;
    if (!busy && fine && !reduced && now > cool && dist < R * 0.92 && my >= 0) capture(mx, my);
    flash *= busy ? 1 : 0.9;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uHC, (cw / 2) * dpr, HCY() * dpr);
    gl.uniform2f(uMouse, (mx - r.left) * dpr, (my - r.top) * dpr);
    gl.uniform1f(uR0, R * dpr); gl.uniform1f(uTime, reduced ? 0 : (now - start) / 1000);
    gl.uniform1f(uHover, reduced ? 0 : hover); gl.uniform1f(uFlash, flash);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!reduced) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', kick);
  kick();
}
