// @ts-nocheck
// Âm thanh tổng hợp bằng Web Audio, không cần file.
export function createAudio() {
  let ac, master, noise, muted = false;
  function burst(freq, vol, dur, loop) {
    if (!ac) return;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = !!loop; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f).connect(g).connect(master); s.start();
    if (!loop) { g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + dur); s.stop(ac.currentTime + dur); }
  }
  function unlock() {
    if (ac) { ac.resume(); return; }
    try {
      ac = new AudioContext(); master = ac.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      burst(1200, .07, 0, true); // mưa nền
    } catch (e) { /* trình duyệt không cho phát âm thanh: chơi tiếp không tiếng */ }
  }
  function toggle() { muted = !muted; unlock(); if (master) master.gain.value = muted ? 0 : 1; return muted; }
  return {burst, unlock, toggle};
}
