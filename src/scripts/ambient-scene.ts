import { isQuiet, onWake, idleFor, poke } from './clock';
import { onPerfChange, perfLevel, watchContext } from './perf';
import { mountCharacterLayers } from './character-layers';
import { quality } from './quality';

type ThreeModule = typeof import('three');

/** A restrained procedural atmosphere. It intentionally contains no model. */
export async function mountAmbientScene(root: HTMLElement): Promise<() => void> {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-ambient-canvas]');
  mountCharacterLayers(root);
  const disposeRuntime = () => {};
  if (!canvas || !('WebGLRenderingContext' in window)) return disposeRuntime;
  let renderer: import('three').WebGLRenderer | undefined;
  let raf = 0;
  let rafTimer = 0;   // between frames the loop sleeps on a timer instead of waking the browser at every screen refresh
  const cancelLoop = () => { window.cancelAnimationFrame(raf); raf = 0; window.clearTimeout(rafTimer); rafTimer = 0; };
  let disposed = false;
  const lowPower = window.matchMedia('(max-width: 720px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);

  try {
    const THREE: ThreeModule = await import('three');
    if (disposed || !canvas.isConnected) {
      disposeRuntime();
      return () => {};
    }

    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !lowPower, powerPreference: 'low-power' });
    const baseDpr = Math.min(window.devicePixelRatio || 1, lowPower ? .85 : 1, quality().dpr);
    renderer.setPixelRatio(baseDpr);
    watchContext(canvas);
    const stopPerf = onPerfChange((level) => { renderer?.setPixelRatio(Math.min(baseDpr, level >= 2 ? .6 : .75)); window.dispatchEvent(new Event('resize')); });
    const initialBounds = root.getBoundingClientRect();
    const initialWidth = Math.max(1, initialBounds.width);
    const initialHeight = Math.max(1, initialBounds.height);
    renderer.setSize(initialWidth, initialHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, initialWidth / initialHeight, 0.1, 60);
    camera.name = 'characterCamera';
    camera.position.set(0, 0, 8);
    scene.add(new THREE.HemisphereLight('#e2d2e5', '#17121b', 1.25));
    const keyLight = new THREE.DirectionalLight('#eadfea', 2.3);
    keyLight.position.set(1.5, 3, 4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight('#b895c5', 18, 16);
    rimLight.position.set(-2.6, 1.4, -1.8);
    scene.add(rimLight);

    const characterScene = new THREE.Group();
    characterScene.name = 'characterScene';
    scene.add(characterScene);

    const anchorData = root.querySelector<HTMLElement>('[data-character-anchor]')?.dataset;
    const anchorX = Number(anchorData?.anchorX ?? 0.72);
    const anchorY = Number(anchorData?.anchorY ?? 0.5);
    const characterAnchor = new THREE.Group();
    characterAnchor.name = 'characterAnchor';
    characterAnchor.position.set((anchorX - 0.5) * 3.5, (0.5 - anchorY) * 1.25, 0);
    characterScene.add(characterAnchor);

    const pearlMaterial = new THREE.LineBasicMaterial({ color: '#d9cfdf', transparent: true, opacity: 0.17 });
    const violetMaterial = new THREE.LineBasicMaterial({ color: '#bd9bc4', transparent: true, opacity: 0.29 });
    const orbits: import('three').Line[] = [];
    for (let index = 0; index < (lowPower ? 2 : 3); index += 1) {
      const points: import('three').Vector3[] = [];
      for (let step = 0; step <= 180; step += 1) {
        const angle = (step / 180) * Math.PI * 2;
        const radius = 1.55 + index * 0.35;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.38, Math.sin(angle) * radius * 0.18));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geometry, index === 1 ? violetMaterial : pearlMaterial);
      line.name = `characterOrbit${index + 1}`;
      line.rotation.set(0.2 + index * 0.27, 0.1, index * 0.34);
      characterAnchor.add(line);
      orbits.push(line);
    }

    const particleCount = Math.round((lowPower ? 52 : 126) * quality().particles);
    const positions = new Float32Array(particleCount * 3);
    const seeds: Array<{ angle: number; radius: number; height: number; speed: number }> = [];
    for (let index = 0; index < particleCount; index += 1) {
      const angle = (index / particleCount) * Math.PI * 2;
      const radius = 2.05 + ((index * 23) % 31) / 31 * 2.6;
      const height = Math.sin(index * 12.89) * 1.9;
      seeds.push({ angle, radius, height, speed: 0.12 + (index % 7) * 0.015 });
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = height;
      positions[index * 3 + 2] = Math.sin(angle) * radius * 0.34;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({
      color: '#d9d3dc', size: lowPower ? 0.021 : 0.025, transparent: true, opacity: 0.57, sizeAttenuation: true,
    }));
    scene.add(particles);

    let targetX = 0;
    let targetY = 0;
    let targetScroll = 0;
    const onPointer = (event: PointerEvent) => {
      targetX = THREE.MathUtils.clamp((event.clientX / window.innerWidth - 0.5) * 2, -1, 1);
      targetY = THREE.MathUtils.clamp((event.clientY / window.innerHeight - 0.5) * 2, -1, 1);
    };
    const onScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      targetScroll = THREE.MathUtils.clamp(window.scrollY / maxScroll, 0, 1);
    };
    const resize = () => {
      if (!renderer) return;
      const bounds = root.getBoundingClientRect();
      const width = Math.max(1, bounds.width);
      const height = Math.max(1, bounds.height);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      poke(700);   // a resize while still: draw one fresh frame
    };
    const stageResizeObserver = new ResizeObserver(resize);
    stageResizeObserver.observe(root);
    const hdMode = document.documentElement.dataset.quality === 'hd';
    let inView = true;
    let render = (_now: number) => {};
    const onVisibility = () => {
      if (document.hidden) cancelLoop();
      else raf = window.requestAnimationFrame(render);
    };
    const onChapter = () => {
      cancelLoop();
      if (!root.isConnected || document.hidden) return;
      resize();
      raf = window.requestAnimationFrame(render);
    };

    // the editor's 3D stage hides the whole page: nothing drawn under it can be seen
    const covered = () => document.documentElement.classList.contains('ed-stage-open');
    let wasCovered = covered();
    const coverWatch = new MutationObserver(() => {
      if (covered() === wasCovered) return;
      wasCovered = !wasCovered;
      if (!wasCovered && inView && !document.hidden) { cancelLoop(); raf = window.requestAnimationFrame(render); }
    });
    coverWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    let smoothX = 0;
    let smoothY = 0;
    let smoothScroll = 0;
    let previousTime = 0;
    const gapNow = () => (lowPower || hdMode ? (idleFor() > 6000 ? 96 : 66) : perfLevel() >= 2 ? 56 : idleFor() > 8000 ? 40 : 32) * (document.hasFocus() ? 1 : 3);
    render = (now: number) => {
      if (!renderer || document.hidden || !root.isConnected || !inView || covered()) return;   // off screen: stop drawing until it is seen again
      if (now - previousTime < gapNow() - 4) {
        raf = window.requestAnimationFrame(render);
        return;
      }
      previousTime = now;
      smoothX += (targetX - smoothX) * 0.035;
      smoothY += (targetY - smoothY) * 0.035;
      smoothScroll += (targetScroll - smoothScroll) * 0.04;
      const wave = smoothScroll * Math.PI * 2.35;
      characterScene.position.x = smoothX * 0.16 + Math.sin(wave) * 0.2;
      characterScene.position.y = -smoothY * 0.1 + Math.sin(wave * 0.8) * 0.14;
      characterScene.rotation.y = smoothX * 0.045 + Math.sin(wave) * 0.07;
      characterScene.rotation.x = smoothY * 0.032 + Math.cos(wave * 0.7) * 0.032;
      orbits.forEach((orbit, index) => {
        orbit.rotation.z += (index === 1 ? -1 : 1) * 0.00038;
        orbit.rotation.x = 0.2 + index * 0.27 + smoothY * 0.035 + Math.sin(wave + index) * 0.035;
      });
      const positionAttribute = particleGeometry.getAttribute('position') as import('three').BufferAttribute;
      for (let index = 0; index < particleCount; index += 1) {
        const seed = seeds[index];
        const angle = seed.angle + now * 0.000025 * seed.speed + wave * 0.04;
        positionAttribute.setXYZ(
          index,
          Math.cos(angle) * seed.radius,
          seed.height + Math.sin(now * 0.00045 + seed.angle * 2 + wave) * 0.08,
          Math.sin(angle) * seed.radius * 0.34,
        );
      }
      positionAttribute.needsUpdate = true;
      particles.rotation.y = -smoothX * 0.025;
      renderer.render(scene, camera);
      raf = 0;
      if (isQuiet()) return;                                  // Effects off and nothing happening: stop until the page is touched
      const gap = gapNow();
      if (gap > 26) rafTimer = window.setTimeout(() => { rafTimer = 0; raf = window.requestAnimationFrame(render); }, gap - 14);
      else raf = window.requestAnimationFrame(render);
    };

    const viewObserver = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView && !document.hidden) { cancelLoop(); raf = window.requestAnimationFrame(render); }
    }) : null;
    viewObserver?.observe(root);
    const unWake = onWake(() => { if (!raf && !rafTimer && inView && !document.hidden && root.isConnected) raf = window.requestAnimationFrame(render); });
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('portfolio:chapter', onChapter);
    onScroll();
    render(performance.now());

    return () => {
      disposed = true;
      stopPerf();
      cancelLoop();
      coverWatch.disconnect();
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      viewObserver?.disconnect(); unWake();
      window.removeEventListener('portfolio:chapter', onChapter);
      stageResizeObserver.disconnect();
      disposeRuntime();
      particleGeometry.dispose();
      particles.material.dispose();
      orbits.forEach((orbit) => {
        orbit.geometry.dispose();
        (Array.isArray(orbit.material) ? orbit.material : [orbit.material]).forEach((material) => material.dispose());
      });
      pearlMaterial.dispose();
      violetMaterial.dispose();
      renderer?.dispose();
    };
  } catch {
    root.classList.add('character-stage--fallback');
    return disposeRuntime;
  }
}
