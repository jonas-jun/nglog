// 사진을 누르면 전체 화면으로 크게 보여 주고 핀치·휠·더블탭으로 더 확대한다.
// 계산은 image-zoom.ts. 열람자에게는 화면용 사본(1600)만 쓴다 (원본·EXIF는 내보내지 않는다).
import {
  clampOffset, fitSize, imageSize, maxScale, pinchScale, toggleScale, zoomAround,
  type Point, type Size, type ZoomState,
} from './image-zoom';

const TAP_MOVE = 8;
const DOUBLE_TAP_MS = 300;

interface Viewer {
  dialog: HTMLDialogElement;
  stage: HTMLDivElement;
  image: HTMLImageElement;
  close: HTMLButtonElement;
}

function createViewer(): Viewer {
  const dialog = document.createElement('dialog');
  dialog.className = 'm-0 h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-viewer p-0 text-viewer-ink';
  dialog.setAttribute('aria-label', '사진 크게 보기');
  dialog.innerHTML = `
    <div data-stage class="flex h-full w-full items-center justify-center" style="touch-action:none">
      <img data-image alt="확대한 사진" draggable="false" class="block max-w-none select-none object-contain" style="transform-origin:center;will-change:transform">
    </div>
    <button type="button" data-close aria-label="닫기"
      class="absolute right-2 flex size-11 items-center justify-center rounded-full bg-viewer/60 text-2xl leading-none text-viewer-ink"
      style="top:max(env(safe-area-inset-top),0.5rem)">×</button>`;
  document.body.appendChild(dialog);
  return {
    dialog,
    stage: dialog.querySelector<HTMLDivElement>('[data-stage]')!,
    image: dialog.querySelector<HTMLImageElement>('[data-image]')!,
    close: dialog.querySelector<HTMLButtonElement>('[data-close]')!,
  };
}

export function initImageViewer() {
  let viewer: Viewer | null = null;
  let trigger: HTMLElement | null = null;
  let session = 0;
  let natural: Size = { width: 1, height: 1 };
  let container: Size = { width: 1, height: 1 };
  let fitted: Size = { width: 1, height: 1 };
  let max = 2;
  let state: ZoomState = { scale: 1, offset: { x: 0, y: 0 } };
  const pointers = new Map<number, Point>();
  let pinch: { distance: number; scale: number; mid: Point } | null = null;
  let tap: { x: number; y: number; time: number; moved: boolean; onImage: boolean } | null = null;
  let lastTap: { x: number; y: number; time: number } | null = null;

  const isOpen = () => !!viewer?.dialog.open;

  function apply() {
    const { image } = viewer!;
    image.style.transform = `translate(${state.offset.x}px, ${state.offset.y}px) scale(${state.scale})`;
  }

  function layout() {
    const { stage, image } = viewer!;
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

  function open(button: HTMLElement) {
    const thumb = button.querySelector('img');
    if (!thumb) return;
    viewer ??= setup(createViewer());
    trigger = button;
    const mySession = ++session;
    natural = imageSize(thumb.getAttribute('width'), thumb.getAttribute('height'), thumb.naturalWidth, thumb.naturalHeight);
    // 이미 받은 사본을 먼저 보이고, 큰 사본이 받아지면 바꾼다.
    const full = new URL(button.dataset.src ?? thumb.currentSrc, location.href).href;
    viewer.image.src = thumb.currentSrc || full;
    if (viewer.image.src !== full) {
      const loader = new Image();
      loader.onload = () => { if (mySession === session && isOpen()) viewer!.image.src = full; };
      loader.src = full;
    }
    history.pushState({ imageViewer: true }, '');
    document.documentElement.style.overflow = 'hidden';
    viewer.dialog.showModal();
    layout();
    viewer.close.focus();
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
    const { dialog, stage, image, close } = v;
    close.addEventListener('click', requestClose);
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); requestClose(); });
    dialog.addEventListener('close', () => {
      document.documentElement.style.overflow = '';
      pointers.clear();
      pinch = null;
      session++;
      image.removeAttribute('src');
      trigger?.focus();
    });
    window.addEventListener('popstate', closeViewer);
    window.addEventListener('resize', () => { if (isOpen()) layout(); });

    stage.addEventListener('pointerdown', (event) => {
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        tap = { x: event.clientX, y: event.clientY, time: Date.now(), moved: false, onImage: event.target === image };
      } else if (pointers.size === 2) {
        tap = null;
        const [a, b] = [...pointers.values()];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: state.scale, mid: toCenter((a.x + b.x) / 2, (a.y + b.y) / 2) };
      }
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
        if (tap && Math.hypot(current.x - tap.x, current.y - tap.y) > TAP_MOVE) tap.moved = true;
        if (state.scale > 1) {
          state = {
            scale: state.scale,
            offset: clampOffset({ x: state.offset.x + current.x - previous.x, y: state.offset.y + current.y - previous.y }, state.scale, container, fitted),
          };
          apply();
        }
      }
    });

    const end = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (pointers.size > 0) return;
      if (event.type === 'pointercancel' || !tap || tap.moved) { tap = null; return; }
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
        if (state.scale === 1 && !tap.onImage) requestClose();
      }
      tap = null;
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);

    stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
      state = zoomAround(toCenter(event.clientX, event.clientY), state.scale * factor, state, max, container, fitted);
      apply();
    }, { passive: false });

    dialog.addEventListener('keydown', (event) => {
      const step = event.key === '+' || event.key === '=' ? 1.25 : event.key === '-' ? 0.8 : 0;
      if (!step) return;
      state = zoomAround({ x: 0, y: 0 }, state.scale * step, state, max, container, fitted);
      apply();
    });
    return v;
  }

  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-zoomable]');
    if (button) open(button);
  });
}
