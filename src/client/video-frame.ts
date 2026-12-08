const preparationError = '영상의 대표 사진을 만들지 못했어요. 사진 앱에서 영상이 재생되는지 확인한 뒤 파일 앱에서 다시 선택해 주세요.';

export function loadVideoFrame(video: HTMLVideoElement, url: string) {
  return new Promise<void>((resolve, reject) => {
    const listeners = new AbortController();
    let presented = false;
    let playbackBlocked = false;
    let frameRequest: number | undefined;

    const hasFrame = () => video.videoWidth > 0 && video.videoHeight > 0 &&
      (presented || video.readyState >= video.HAVE_CURRENT_DATA);
    const finish = (error?: Error) => {
      clearTimeout(timer);
      listeners.abort();
      if (frameRequest !== undefined) video.cancelVideoFrameCallback(frameRequest);
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => finish(hasFrame() ? undefined : new Error(preparationError)), 20_000);
    const checkFrame = () => {
      if (hasFrame() && (presented || video.currentTime > 0 || !video.requestVideoFrameCallback || playbackBlocked)) finish();
    };
    for (const event of ['loadedmetadata', 'loadeddata', 'canplay', 'timeupdate']) {
      video.addEventListener(event, checkFrame, { signal: listeners.signal });
    }
    video.addEventListener('error', () => finish(new Error(preparationError)), { signal: listeners.signal });

    // Safari는 Blob 영상의 탐색 이벤트가 늦거나 생략될 수 있다. 로드 전에 첫 프레임을 요청한다.
    frameRequest = video.requestVideoFrameCallback?.(() => {
      frameRequest = undefined;
      presented = true;
      checkFrame();
    });
    video.src = url;
    // iOS는 로컬 영상의 메타데이터만 읽고 실제 재생을 시작할 때까지 디코딩을 미룰 수 있다.
    void video.play().catch(() => {
      if (listeners.signal.aborted) return;
      playbackBlocked = true;
      checkFrame();
    });
  });
}
