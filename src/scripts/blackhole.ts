import { onPerfChange, perfLevel, watchContext } from './perf';
/** Accretion disk and a continuous pool of infalling light particles. */
import { flareGravityWell, gravityFlare, setGravityWell } from './gravity-well';
import { isCosmicMotionReduced, onCosmicMotionChange } from './cosmic-motion';
import { quality } from './quality';
import { subscribe, idleFor } from './clock';
import { warpLevel } from './warp-state';

const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';
const FRAG = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes; uniform vec2 uHC; uniform vec2 uMouse; uniform float uR0; uniform float uTime; uniform float uHover; uniform float uPulse; uniform float uIris; uniform float uWarp;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 4093.472); }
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
  float down = smoothstep(-0.35, 1.0, q.y / max(r, 1e-3));
  float sw = fbm(vec2(ang * 2.2 + uTime * 0.22 + r * 1.6, r * 3.0 - uTime * 0.14));
  float wake = exp(-abs(r - 1.0) * 1.35);
  float warpedR = r + 0.035 * wake * sin(ang * 5.0 - uTime * 1.3 + r * 5.0) * (0.48 + uHover);
  float core = exp(-pow(abs(warpedR - 1.0) / (0.032 + 0.012 * uHover), 2.0));
  float inner = exp((min(r, 1.0) - 1.0) * 9.0) * step(r, 1.0);
  float outer = exp(-(max(r, 1.0) - 1.0) * (2.4 - 0.6 * uHover)) * step(1.0, r);
  float halo = exp(-(max(r, 1.0) - 1.0) * 0.95) * step(1.0, r);
  float lens = exp(-pow(abs(r - 1.18 - 0.05 * sw) / 0.1, 2.0)) * (0.35 + 0.65 * down);
  vec3 white = vec3(1.0, 0.9, 1.0), mag = vec3(0.78, 0.3, 1.0), ind = vec3(0.3, 0.12, 0.85);
  // Rim light: the photon ring and inner disk glow hotter on the side facing the pointer, like Doppler-beamed light.
  float ml = length(m) + 1e-3;
  float facing = clamp(dot(q / max(r, 1e-3), m / ml), -1.0, 1.0);
  float rimLight = pow(0.5 + 0.5 * facing, 3.0) * (0.25 + 0.75 * uHover) * smoothstep(0.0, 1.4, ml);
  vec3 col = white * core * (1.15 + 0.5 * down + 1.1 * rimLight);
  col += mix(mag, white, 0.6) * exp(-pow(abs(r - 1.05) / 0.07, 2.0)) * rimLight * 0.55;
  col += mag * (outer * (0.5 + 0.75 * down) * (0.7 + 0.6 * sw) + inner * 0.55 + lens * 0.55);
  col += ind * halo * (0.22 + 0.5 * down) * (0.7 + 0.5 * sw);
  col += vec3(0.42, 0.12, 0.95) * exp(-pow(length(q - vec2(0.0, 0.55)) * 1.5, 2.0)) * step(r, 1.0) * 0.5;   // the violet "eye" inside
  float dark = smoothstep(0.72, 0.96, r);                              // the middle stays almost black
  col *= mix(0.12, 1.0, dark);
  if (uIris > 0.5) {
    // Prototype (?stage=1): the hole becomes an eye. A champagne iris with radial fibres, a pupil that follows the pointer.
    vec2 pc = q - clamp(m, vec2(-1.0), vec2(1.0)) * 0.12 * uHover;
    float pr = length(pc), pa = atan(pc.y, pc.x);
    float fibre = 0.35 + 0.65 * smoothstep(0.2, 0.9, fbm(vec2(pa * 7.0, pr * 5.0)) + 0.35 * sin(pa * 30.0 + fbm(vec2(pa * 2.0, pr * 3.0)) * 6.0));
    fibre *= 0.55 + 0.45 * smoothstep(0.62, 0.30, pr);
    float ring = smoothstep(0.62, 0.55, pr) * smoothstep(0.16, 0.30, pr);
    vec3 champ = vec3(0.71, 0.60, 0.51);
    col = col * 0.55 + champ * ring * fibre * 0.55 * step(r, 1.0);
    col *= 1.0 - 0.9 * smoothstep(0.2, 0.12, pr) * step(r, 1.0);
  }
  // A narrow disk curves down into the lower rim, with glow spread along the horizon.
  float plane = q.y - (0.26 + 0.85 * exp(-q.x * q.x * 1.65) + 0.06 * wake * sin(q.x * 3.6 - uTime * 0.95));
  float sweep = exp(-abs(q.x) * 0.30);
  float disc = exp(-pow(abs(plane) / 0.047, 2.0)) * sweep;
  col += mag * exp(-abs(plane) * 7.0) * sweep * 0.35;
  col += mix(mag, white, 0.58) * disc * 0.55;
  // Logarithmic wisps converge on the horizon as the disk turns.
  float spiral = ang * 5.0 - 14.0 * log(max(r, 0.5)) - uTime * 1.35;
  float strands = pow(0.5 + 0.5 * sin(spiral + sw * 2.6), 4.0);
  float veil = smoothstep(1.0, 1.18, r) * exp(-max(r - 1.15, 0.0) * 0.88);
  col += mix(ind, mag, 0.42) * veil * strands * (0.10 + 0.40 * sw);
  col *= 1.0 + 0.32 * uHover;
  // Hold to warp: a hotter horizon and thicker streams being dragged inward.
  float inflow = pow(0.5 + 0.5 * sin(ang * 9.0 - 22.0 * log(max(r, 0.5)) - uTime * 3.0 + sw * 3.0), 3.0);
  col += uWarp * (mix(ind, mag, 0.6) * veil * inflow * 0.75 + mix(mag, white, 0.55) * exp(-abs(r - 1.06) * 7.0) * 0.45);
  col *= 1.0 + 0.3 * uWarp;
  col += mix(mag, white, 0.45) * exp(-abs(r - 1.12) * 6.2) * uPulse * 0.58;
  vec2 uv = gl_FragCoord.xy / uRes;
  col *= smoothstep(0.0, 0.18, uv.x) * (1.0 - smoothstep(0.82, 1.0, uv.x)) * smoothstep(0.0, 0.30, uv.y);
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(a)), a);
}`;


export function mountBlackHole(canvas: HTMLCanvasElement) {
  const trails = document.createElement('canvas');
  trails.className = 'blackhole blackhole__particles';
  trails.setAttribute('aria-hidden', 'true');
  canvas.after(trails);
  dispatchEvent(new Event('portfolio:hole'));
  const ctx = trails.getContext('2d');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
  watchContext(canvas, true);
  let particlesOff = false;
  onPerfChange((level) => { if (level >= 2) { particlesOff = true; ctx?.clearRect(0, 0, trails.width, trails.height); } });
  const program = gl?.createProgram();
  let usable = false;
  if (gl && program) {
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type);
      if (!shader) continue;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    usable = gl.getProgramParameter(program, gl.LINK_STATUS);
    if (usable) {
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, 'a');
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    }
  }
  const uniform = (name: string) => gl && program && usable ? gl.getUniformLocation(program, name) : null;
  const resolution = uniform('uRes'), center = uniform('uHC'), pointer = uniform('uMouse');
  const irisUniform = uniform('uIris');
  const radiusUniform = uniform('uR0'), timeUniform = uniform('uTime'), hoverUniform = uniform('uHover'), pulseUniform = uniform('uPulse');
  const warpUniform = uniform('uWarp');
  let dpr = 1, width = 1, height = 1, radius = 100;
  let left = 0, top = 0;
  let mouseX = -1000, mouseY = -1000, hover = 0, overChrome = false;
  // The hole is on every page, but only the Home page has gravity (pull, ripple, cursor and lens).
  const onHome = () => location.pathname.replace(/^\/vi(?=\/|$)/, '').replace(/\/$/, '') === '';
  let home = onHome();
  const viewing = () => document.documentElement.classList.contains('wc-open');
  let touchUntil = 0;
  let visible = true, elapsed = 0, lastFrame = 0, warpK = 0;
  const colors = ['#b9eaff', '#ba96ff', '#f9c2ff', '#ffdaca'];
  const glows = colors.map((color) => {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 24;
    const ink = sprite.getContext('2d');
    if (ink) {
      const fade = ink.createRadialGradient(12, 12, 0, 12, 12, 12);
      fade.addColorStop(0, '#fff6ff');
      fade.addColorStop(.16, color);
      fade.addColorStop(.38, color + '64');
      fade.addColorStop(1, color + '00');
      ink.fillStyle = fade;
      ink.fillRect(0, 0, 24, 24);
    }
    return sprite;
  });
  const particles = Array.from({ length: innerWidth < 760 ? 56 : 122 }, (_, index) => ({
    phase: Math.random(), angle: index < 36 ? .35 + Math.random() * 2.4 : Math.random() * Math.PI * 2,
    start: 1.5 + Math.random() * 3.4, speed: .15 + Math.random() * .22,
    size: .42 + Math.pow(Math.random(), 2) * 1.68, brightness: .40 + Math.random() * .60,
    swirl: 1.75 + Math.random() * 1.25, flat: .64 + Math.random() * .27, tone: index % colors.length,
  }));
  const point = (p: typeof particles[number], life: number) => {
    const r = .60 + (p.start - .60) * (1 - Math.pow(life, 1.9));
    const angle = p.angle - Math.log(p.start / r) * p.swirl;
    return [width / 2 + Math.cos(angle) * r * radius * 1.28, -radius * .23 + Math.sin(angle) * r * radius * p.flat];
  };
  const drawParticles = (dt: number, pulse: number) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    if (isCosmicMotionReduced()) return;
    ctx.lineCap = 'round';
    for (const p of particles) {
      p.phase = (p.phase + dt * p.speed * (1 + hover * .8 + pulse * .65 + warpK * 4)) % 1;
      const life = p.phase;
      const fade = Math.min(1, life * 4.7, (1 - life) * 9);
      const opacity = fade * p.brightness;
      const [x, y] = point(p, life), [px, py] = point(p, Math.max(0, life - (.01 + life * .023) * (1 + warpK * 3)));
      if (y < -15 || x < -15 || x > width + 15 || y > height + 15) continue;
      ctx.strokeStyle = colors[p.tone];
      ctx.globalAlpha = opacity * .55;
      ctx.lineWidth = p.size * (2.8 - life) * (1 + warpK * .5);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
      ctx.globalAlpha = opacity * .88;
      const glow = 1.2 + p.size * (2.1 + life);
      ctx.drawImage(glows[p.tone], x - glow, y - glow, glow * 2, glow * 2);
    }
    ctx.globalAlpha = 1;
  };
  // The shared clock throttles us (50 ms when the device struggles, 30 ms otherwise); we sleep when hidden or off screen.
  const clock = subscribe((now) => {
    if (!visible || document.hidden) { clock.sleep(); return; }
    const reduced = isCosmicMotionReduced();
    const dt = lastFrame ? Math.min(.05, (now - lastFrame) / 1000) : 0;
    warpK = reduced ? 0 : warpLevel();
    if (!reduced) elapsed += dt * (1 + warpK * 3);   // the whole disk turns faster while warping; with Effects off it stands still
    lastFrame = now;
    if (touchUntil && now >= touchUntil) {
      mouseX = mouseY = -1000;
      touchUntil = 0;
    }
    const pulse = reduced ? 0 : gravityFlare(now);
    const distance = Math.hypot(mouseX - width / 2, mouseY + radius * .23);
    hover = reduced || !home || viewing() ? 0 : hover + ((overChrome ? 0 : Math.max(0, 1 - distance / (radius * 3))) - hover) * (overChrome ? .3 : .13);
    if (gl && usable) {
      gl.uniform2f(resolution, canvas.width, canvas.height);
      gl.uniform2f(center, width * dpr / 2, (window.location.search.includes('stage=1') ? radius * .55 : -radius * .23) * dpr);
      gl.uniform2f(pointer, mouseX * dpr, mouseY * dpr);
      gl.uniform1f(radiusUniform, radius * dpr);
      gl.uniform1f(timeUniform, reduced ? 0 : elapsed);
      gl.uniform1f(irisUniform, new URLSearchParams(window.location.search).get('stage') === '1' ? 1 : 0);
      gl.uniform1f(hoverUniform, hover);
      gl.uniform1f(pulseUniform, pulse);
      gl.uniform1f(warpUniform, warpK);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!particlesOff) drawParticles(dt, pulse);
    if (reduced) clock.sleep();   // one still frame is enough
  }, () => (perfLevel() >= 1 || quality().id === 'hd' ? (idleFor() > 6000 ? 100 : 66) : idleFor() > 8000 ? 40 : 30), false);
  const kick = () => { if (visible && !document.hidden) { lastFrame = 0; clock.wake(); } };
  const resize = () => {
    const bounds = canvas.getBoundingClientRect();
    left = bounds.left; top = bounds.top;
    width = Math.max(1, bounds.width);
    height = Math.max(1, bounds.height);
    radius = Math.min(134, Math.max(59, width * .113));
    setGravityWell(bounds, home && !viewing() ? radius : 0);
    canvas.style.setProperty('--horizon', radius + 'px');
    dpr = Math.min(devicePixelRatio || 1, innerWidth < 760 ? .7 : .85, quality().dpr);
    canvas.width = trails.width = Math.round(width * dpr);
    canvas.height = trails.height = Math.round(height * dpr);
    gl?.viewport(0, 0, canvas.width, canvas.height);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    kick();
  };
  canvas.classList.toggle('is-fallback', !usable);
  addEventListener('pointerdown', (event) => {
    if (!home || viewing() || event.pointerType !== 'touch' || isCosmicMotionReduced()) return;
    const x = event.clientX - left, y = event.clientY - top;
    if (Math.hypot(x - width / 2, y + radius * .23) > radius * 1.45) return;
    mouseX = x; mouseY = y;
    const now = performance.now();
    touchUntil = now + 850;
    flareGravityWell(now);
    kick();
  }, { passive: true });
  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    mouseX = event.clientX - left; mouseY = event.clientY - top;
    // Over the menu the hole stays calm: no pull, ripple or brightening while the visitor is aiming at a tab.
    overChrome = event.target instanceof Element && !!event.target.closest('.site-header, .nav, .nav-pill, .nav-tools, .page-dots, .chat');
  }, { passive: true });
  document.addEventListener('pointerleave', () => { mouseX = mouseY = -1000; overChrome = false; });
  addEventListener('portfolio:chapter', () => { home = onHome(); resize(); });
  addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', kick);
  onCosmicMotionChange(kick);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; kick(); }).observe(canvas);
  resize();
}
