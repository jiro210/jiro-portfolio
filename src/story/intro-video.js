// @ts-nocheck
// Video loading của Jiro: chạy một lần lúc tải trang, hết video (và tải xong) là vào game luôn.

/** Màn hình dọc dùng video dọc nếu có; thiếu bản nào thì dùng bản còn lại. */
export const pickVideo = (story, portrait) => (portrait ? story.loadingVideoPhone || story.loadingVideo : story.loadingVideo || story.loadingVideoPhone) || '';

/** Phát video. Trả về true khi chạy tới hết, false khi không phát được (lúc đó dùng màn loading thường).
 *  Đứng hình quá `patience` mili giây (mạng đứt) thì coi như xong, không giữ người chơi lại mãi. */
export function playIntro(video, url, muted, patience = 8000) {
  return new Promise(resolve => {
    let started = false, alive = performance.now(), done = false;
    const finish = ok => {
      if (done) return;
      done = true; clearInterval(timer); document.removeEventListener('visibilitychange', back); resolve(ok);
    };
    const start = () => video.play().catch(() => { video.muted = true; return video.play(); }).catch(() => finish(false));
    const back = () => { alive = performance.now(); if (!document.hidden && !video.ended && !done) start(); };
    const timer = setInterval(() => {
      if (document.hidden) alive = performance.now();
      else if (performance.now() - alive > patience) finish(started);
    }, 500);
    video.addEventListener('timeupdate', () => { started = true; alive = performance.now(); });
    video.addEventListener('ended', () => finish(true), {once: true});
    video.addEventListener('error', () => finish(false), {once: true});
    document.addEventListener('visibilitychange', back);
    video.muted = muted; video.src = url; video.hidden = false; start();
  });
}
