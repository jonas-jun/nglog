// 사진을 전체 화면에서 확대하고 같은 기록의 사진을 넘겨 본다.
// 열람자에게는 EXIF가 제거된 화면용 사본만 보여 준다.
import {
  clampOffset, fitSize, imageSize, maxScale, pinchScale, toggleScale, zoomAround,
  type Point, type Size, type ZoomState,
} from './image-zoom';
import { edgeResistance, lockAxis, neighbors, swipeTarget } from './image-swipe';

const TAP_MOVE = 8;
const DOUBLE_TAP_MS = 300;
const FLICK_WINDOW_MS = 100;
const SLIDE_MS = 200;

interface Viewer {
  dialog: HTMLDialogElement;
  stage: HTMLDivElement;
  close: HTMLButtonElement;
  previous: HTMLButtonElement;
  next: HTMLButtonElement;
  position: HTMLSpanElement;
}

interface Photo {
  button: HTMLButtonElement;
  thumb: HTMLImageElement;
  full: string;
}

interface Gesture {
  start: Point;
  moved: boolean;
  onImage: boolean;
  axis: ReturnType<typeof lockAxis>;
  samples: { x: number; time: number }[];
}

function createViewer(): Viewer {
  const dialog = document.createElement('dialog');
  dialog.className = 'm-0 h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-viewer p-0 text-viewer-ink';
  dialog.setAttribute('aria-label', '사진 크게 보기');
  const buttonClass = 'absolute flex size-11 items-center justify-center rounded-full bg-viewer/60 text-2xl leading-none text-viewer-ink';
  const arrowClass = `${buttonClass} top-1/2 -translate-y-1/2 hidden [@media(pointer:fine)]:flex aria-disabled:opacity-50`;
  dialog.innerHTML = `
    <div data-stage class="flex h-full w-full items-center justify-center touch-none"></div>
    <span data-position aria-live="polite" aria-atomic="true"
      class="pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full bg-viewer/60 px-3 py-1 text-sm tabular-nums"
      style="top:max(env(safe-area-inset-top),0.5rem)" hidden></span>
    <button type="button" data-close aria-label="닫기" class="${buttonClass} right-2"
      style="top:max(env(safe-area-inset-top),0.5rem)">×</button>
    <button type="button" data-previous aria-label="이전 사진" class="${arrowClass} left-2" hidden>‹</button>
    <button type="button" data-next aria-label="다음 사진" class="${arrowClass} right-2" hidden>›</button>`;
  document.body.appendChild(dialog);
  return {
    dialog,
    stage: dialog.querySelector<HTMLDivElement>('[data-stage]')!,
    close: dialog.querySelector<HTMLButtonElement>('[data-close]')!,
    previous: dialog.querySelector<HTMLButtonElement>('[data-previous]')!,
    next: dialog.querySelector<HTMLButtonElement>('[data-next]')!,
    position: dialog.querySelector<HTMLSpanElement>('[data-position]')!,
  };
}

export function initImageViewer() {
  let viewer: Viewer | null = null;
  let gallery: Photo[] = [];
  let index = 0;
  let image: HTMLImageElement;
  const fullImages = new Map<number, HTMLImageElement>();
  let session = 0;
  let natural: Size = { width: 1, height: 1 };
  let container: Size = { width: 1, height: 1 };
  let fitted: Size = { width: 1, height: 1 };
  let max = 2;
  let state: ZoomState = { scale: 1, offset: { x: 0, y: 0 } };
  const pointers = new Map<number, Point>();
  let pinch: { distance: number; scale: number; mid: Point } | null = null;
  let gesture: Gesture | null = null;
  let lastTap: { x: number; y: number; time: number } | null = null;
  let swipeOffset = 0;
  let slide: Animation | null = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const isOpen = () => !!viewer?.dialog.open;

  function apply() {
    image.style.transform = `translate(${state.offset.x + swipeOffset}px, ${state.offset.y}px) scale(${state.scale})`;
  }

  function animateFrom(offset: number) {
    slide?.cancel();
    slide = offset && !reducedMotion.matches
      ? image.animate([{ transform: `translateX(${offset}px)` }, { transform: image.style.transform }], { duration: SLIDE_MS, easing: 'ease-out' })
      : null;
  }

  function layout() {
    const { stage } = viewer!;
    container = { width: stage.clientWidth, height: stage.clientHeight };
    fitted = fitSize(container, natural);
    image.style.width = `${fitted.width}px`;
    image.style.height = `${fitted.height}px`;
    max = maxScale(natural.width, fitted.width, window.devicePixelRatio || 1);
    state = { scale: 1, offset: { x: 0, y: 0 } };
    apply();
  }

  /** 컨테이너 중심 기준 좌표 */
  function toCenter(clientX: number, clientY: number): Point {
    const rect = viewer!.stage.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  }

  function loadFull(photoIndex: number) {
    let full = fullImages.get(photoIndex);
    if (!full) {
      full = new Image();
      full.src = gallery[photoIndex].full;
      fullImages.set(photoIndex, full);
    }
    return full;
  }

  function show(photoIndex: number) {
    slide?.cancel();
    slide = null;
    swipeOffset = 0;
    lastTap = null;
    index = photoIndex;
    const mySession = ++session;
    const { stage, previous, next, position } = viewer!;
    const { thumb } = gallery[index];
    natural = imageSize(thumb.getAttribute('width'), thumb.getAttribute('height'), thumb.naturalWidth, thumb.naturalHeight);

    const full = loadFull(index);
    image = full;
    // 큰 사본이 아직 도착하지 않았으면 이미 받은 작은 사본으로 빈 화면을 줄인다.
    if (!full.naturalWidth && thumb.complete && thumb.naturalWidth > 0 && thumb.currentSrc !== full.src) {
      const preview = new Image();
      preview.src = thumb.currentSrc;
      image = preview;
      full.addEventListener('load', () => {
        if (mySession === session && isOpen()) preview.src = full.src;
      }, { once: true });
    }

    image.width = natural.width;
    image.height = natural.height;
    image.alt = '확대한 사진';
    image.draggable = false;
    image.className = 'block max-w-none select-none object-contain';
    stage.replaceChildren(image);
    layout();

    const multiple = gallery.length > 1;
    previous.hidden = next.hidden = position.hidden = !multiple;
    previous.setAttribute('aria-disabled', String(index === 0));
    next.setAttribute('aria-disabled', String(index === gallery.length - 1));
    position.textContent = multiple ? `${index + 1} / ${gallery.length}` : '';

    for (const loadedIndex of fullImages.keys()) {
      if (Math.abs(loadedIndex - index) > 1) fullImages.delete(loadedIndex);
    }
    for (const neighbor of neighbors(index, gallery.length)) loadFull(neighbor);
  }

  function open(photos: Photo[], startIndex: number) {
    if (isOpen() || startIndex < 0) return;
    viewer ??= setup(createViewer());
    fullImages.clear();
    gallery = photos;
    history.pushState({ imageViewer: true }, '');
    document.documentElement.style.overflow = 'hidden';
    viewer.dialog.showModal();
    show(startIndex);
    viewer.close.focus();
  }

  function changePhoto(target: number, drag = 0) {
    if (target < 0 || target >= gallery.length || target === index) return;
    const direction = Math.sign(target - index);
    pointers.clear();
    pinch = null;
    gesture = null;
    show(target);
    animateFrom(direction * Math.max(0, container.width - Math.abs(drag)));
  }

  function closeViewer() {
    if (!isOpen()) return;
    viewer!.dialog.close();
  }

  /** 닫기 버튼·Esc: 쌓아 둔 history 항목을 되돌리면 popstate가 뷰어를 닫는다. */
  function requestClose() {
    if (history.state?.imageViewer) history.back();
    else closeViewer();
  }

  function setup(v: Viewer) {
    const { dialog, stage, close, previous, next } = v;
    close.addEventListener('click', requestClose);
    previous.addEventListener('click', () => changePhoto(index - 1));
    next.addEventListener('click', () => changePhoto(index + 1));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); requestClose(); });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      document.documentElement.style.overflow = '';
      pointers.clear();
      pinch = null;
      gesture = null;
      slide?.cancel();
      slide = null;
      session++;
      stage.replaceChildren();
      image.removeAttribute('src');
      gallery[index]?.button.focus();
      gallery = [];
      fullImages.clear();
    });
    window.addEventListener('popstate', closeViewer);
    window.addEventListener('resize', () => {
      if (!isOpen()) return;
      slide?.cancel();
      gesture = pinch = null;
      swipeOffset = 0;
      layout();
    });

    stage.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      slide?.cancel();
      stage.setPointerCapture(event.pointerId);
      const start = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, start);
      if (pointers.size === 1) {
        gesture = { start, moved: false, onImage: event.target === image, axis: null, samples: [{ x: start.x, time: event.timeStamp }] };
        return;
      }
      gesture = lastTap = null;
      swipeOffset = 0;
      apply();
      pinch = null;
      if (pointers.size !== 2) return;
      const [a, b] = [...pointers.values()];
      pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: state.scale, mid: toCenter((a.x + b.x) / 2, (a.y + b.y) / 2) };
    });

    stage.addEventListener('pointermove', (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const current = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, current);
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const mid = toCenter((a.x + b.x) / 2, (a.y + b.y) / 2);
        const zoomed = zoomAround(mid, pinchScale(pinch.distance, Math.hypot(a.x - b.x, a.y - b.y), pinch.scale), state, max, container, fitted);
        state = {
          scale: zoomed.scale,
          offset: clampOffset({ x: zoomed.offset.x + mid.x - pinch.mid.x, y: zoomed.offset.y + mid.y - pinch.mid.y }, zoomed.scale, container, fitted),
        };
        pinch.mid = mid;
        apply();
      } else if (pointers.size === 1) {
        if (gesture && Math.hypot(current.x - gesture.start.x, current.y - gesture.start.y) > TAP_MOVE) gesture.moved = true;
        if (state.scale > 1) {
          state = {
            scale: state.scale,
            offset: clampOffset({ x: state.offset.x + current.x - previous.x, y: state.offset.y + current.y - previous.y }, state.scale, container, fitted),
          };
          apply();
        } else if (gesture && gallery.length > 1) {
          const dx = current.x - gesture.start.x;
          gesture.axis ??= lockAxis(dx, current.y - gesture.start.y, TAP_MOVE);
          if (gesture.axis === 'y') return;
          const time = event.timeStamp;
          gesture.samples = gesture.samples.filter((sample) => time - sample.time <= FLICK_WINDOW_MS);
          gesture.samples.push({ x: current.x, time });
          if (gesture.axis === 'x') {
            swipeOffset = edgeResistance(dx, index, gallery.length);
            apply();
          }
        }
      }
    });

    const end = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (pointers.size > 0) return;
      const released = gesture;
      gesture = null;
      if (!released) return;
      const dx = event.clientX - released.start.x;
      const dy = event.clientY - released.start.y;
      if (released.axis === 'x') {
        const offset = swipeOffset;
        swipeOffset = 0;
        lastTap = null;
        const sample = released.samples.find(({ time }) => event.timeStamp - time <= FLICK_WINDOW_MS && time < event.timeStamp);
        const velocity = sample ? (event.clientX - sample.x) / (event.timeStamp - sample.time) : 0;
        const target = event.type === 'pointerup' ? swipeTarget(index, gallery.length, dx, container.width, velocity) : index;
        if (target === index) {
          apply();
          animateFrom(offset);
        } else {
          changePhoto(target, offset);
        }
        return;
      }
      if (event.type !== 'pointerup' || released.moved || Math.hypot(dx, dy) > TAP_MOVE) {
        lastTap = null;
        return;
      }
      const now = Date.now();
      const doubleTap = lastTap && now - lastTap.time < DOUBLE_TAP_MS
        && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30;
      if (doubleTap) {
        lastTap = null;
        state = zoomAround(toCenter(event.clientX, event.clientY), toggleScale(state.scale, max), state, max, container, fitted);
        apply();
      } else {
        lastTap = { x: event.clientX, y: event.clientY, time: now };
        // 1배일 때 사진 바깥(배경)을 탭하면 닫는다. (포인터 캡처 때문에 up의 target은 항상 stage라서 down의 target으로 본다)
        if (state.scale === 1 && !released.onImage) requestClose();
      }
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('lostpointercapture', end);

    stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      slide?.cancel();
      gesture = null;
      swipeOffset = 0;
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
      state = zoomAround(toCenter(event.clientX, event.clientY), state.scale * factor, state, max, container, fitted);
      apply();
    }, { passive: false });

    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        changePhoto(index + (event.key === 'ArrowLeft' ? -1 : 1));
        return;
      }
      const step = event.key === '+' || event.key === '=' ? 1.25 : event.key === '-' ? 0.8 : 0;
      if (!step) return;
      slide?.cancel();
      gesture = null;
      swipeOffset = 0;
      state = zoomAround({ x: 0, y: 0 }, state.scale * step, state, max, container, fitted);
      apply();
    });
    return v;
  }

  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-zoomable]');
    if (!button) return;
    const buttons = button.closest('[data-gallery]')?.querySelectorAll<HTMLButtonElement>('[data-zoomable]') ?? [button];
    const photos = Array.from(buttons).flatMap((candidate) => {
      const thumb = candidate.querySelector('img');
      if (!thumb) return [];
      const full = new URL(candidate.dataset.src || thumb.currentSrc || thumb.src, location.href).href;
      return [{ button: candidate, thumb, full }];
    });
    open(photos, photos.findIndex((photo) => photo.button === button));
  });
}
