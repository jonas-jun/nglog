import { describe, expect, it, vi } from 'vitest';
import { loadVideoFrame } from './video-frame';

class TestVideo extends EventTarget {
  src = '';
  readonly HAVE_CURRENT_DATA = 2;
  readyState = 0;
  currentTime = 0;
  videoWidth = 0;
  videoHeight = 0;
  play = vi.fn(async () => {});
  onFrame?: () => void;
  requestVideoFrameCallback?: (callback: () => void) => number;
  cancelVideoFrameCallback = vi.fn();

  enableFrameCallback() {
    this.requestVideoFrameCallback = (callback) => {
      this.onFrame = callback;
      return 1;
    };
  }

  setDimensions() {
    this.videoWidth = 1920;
    this.videoHeight = 1080;
  }

  loadData() {
    this.setDimensions();
    this.readyState = this.HAVE_CURRENT_DATA;
    this.dispatchEvent(new Event('loadeddata'));
  }

  load() {
    return loadVideoFrame(this as unknown as HTMLVideoElement, 'blob:video');
  }
}

describe('영상의 대표 프레임', () => {
  it('탐색 이벤트 없이 재생을 시작하고 첫 프레임이 준비되면 완료한다', async () => {
    const video = new TestVideo();
    video.enableFrameCallback();
    const ready = video.load();
    const finished = vi.fn();
    void ready.then(finished);
    expect(video.play).toHaveBeenCalledOnce();
    video.loadData();
    await Promise.resolve();
    expect(finished).not.toHaveBeenCalled();
    video.onFrame?.();
    await expect(ready).resolves.toBeUndefined();
  });

  it('프레임 콜백이 없는 브라우저는 화면 데이터가 준비되면 완료한다', async () => {
    const video = new TestVideo();
    const ready = video.load();
    video.loadData();
    await expect(ready).resolves.toBeUndefined();
  });

  it('재생이 차단돼도 이미 읽어 둔 프레임을 사용한다', async () => {
    const video = new TestVideo();
    video.enableFrameCallback();
    video.play.mockRejectedValueOnce(new Error('NotAllowedError'));
    const ready = video.load();
    video.loadData();
    await expect(ready).resolves.toBeUndefined();
    expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
  });

  it('메타데이터만 읽고 프레임이 오지 않으면 오류를 표시한다', async () => {
    vi.useFakeTimers();
    try {
      const video = new TestVideo();
      video.enableFrameCallback();
      const outcome = expect(video.load()).rejects.toThrow('영상의 대표 사진을 만들지 못했어요.');
      video.setDimensions();
      video.readyState = 1;
      video.dispatchEvent(new Event('loadedmetadata'));
      await vi.advanceTimersByTimeAsync(20_000);
      await outcome;
      expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
