// 사진 확대 뷰어의 계산. DOM 없이 숫자만 다룬다. (화면 동작은 image-viewer.ts)

export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
export interface ZoomState { scale: number; offset: Point }

export const MIN_SCALE = 1;
const MAX_SCALE_LIMIT = 4;
const MIN_MAX_SCALE = 2;

/**
 * 사진의 실제 크기. `<img>`의 `width`/`height` 속성(화면용 사본의 실제 크기)을 먼저 쓰고,
 * 없으면 받아진 이미지의 natural 크기를 쓴다. 화면에 그려진 박스 크기(`img.width`)는
 * 그리드 칸 모양을 따르므로 쓰지 않는다. (#27)
 */
export function imageSize(attrWidth: string | null, attrHeight: string | null, naturalWidth: number, naturalHeight: number): Size {
  const width = Number(attrWidth);
  const height = Number(attrHeight);
  if (width > 0 && height > 0) return { width, height };
  if (naturalWidth > 0 && naturalHeight > 0) return { width: naturalWidth, height: naturalHeight };
  return { width: 1, height: 1 };
}

/** 컨테이너 안에 비율을 유지해 꽉 차게 맞춘 크기. */
export function fitSize(container: Size, image: Size): Size {
  const ratio = Math.min(container.width / image.width, container.height / image.height);
  return { width: image.width * ratio, height: image.height * ratio };
}

/**
 * 흐려지기 전까지만 확대한다. 사본의 실제 픽셀이 화면 물리 픽셀의 몇 배인지로 정하고,
 * 그 2배까지 허용한다. 최소 2배, 최대 4배.
 */
export function maxScale(imagePixelWidth: number, fittedCssWidth: number, devicePixelRatio: number) {
  const sharp = imagePixelWidth / (fittedCssWidth * devicePixelRatio);
  return Math.min(MAX_SCALE_LIMIT, Math.max(MIN_MAX_SCALE, sharp * 2));
}

export function clampScale(scale: number, max: number) {
  return Math.min(max, Math.max(MIN_SCALE, scale));
}

/** 확대한 사진이 화면 밖으로 완전히 나가지 않게 이동 범위를 제한한다. 1배일 때는 항상 0. */
export function clampOffset(offset: Point, scale: number, container: Size, fitted: Size): Point {
  const limitX = Math.max(0, (fitted.width * scale - container.width) / 2);
  const limitY = Math.max(0, (fitted.height * scale - container.height) / 2);
  return {
    x: Math.min(limitX, Math.max(-limitX, offset.x)) || 0,
    y: Math.min(limitY, Math.max(-limitY, offset.y)) || 0,
  };
}

/**
 * `point`(컨테이너 중심 기준 좌표)에 보이던 사진 위치가 확대 후에도 같은 자리에 있도록 한다.
 */
export function zoomAround(point: Point, nextScale: number, state: ZoomState, max: number, container: Size, fitted: Size): ZoomState {
  const scale = clampScale(nextScale, max);
  const ratio = scale / state.scale;
  const offset = clampOffset(
    { x: point.x - (point.x - state.offset.x) * ratio, y: point.y - (point.y - state.offset.y) * ratio },
    scale, container, fitted,
  );
  return { scale, offset };
}

export function pinchScale(startDistance: number, distance: number, startScale: number) {
  return startDistance > 0 ? startScale * (distance / startDistance) : startScale;
}

/** 더블탭·더블클릭: 확대돼 있으면 원래 크기로, 아니면 2배(또는 최대)로. */
export function toggleScale(current: number, max: number) {
  return current > MIN_SCALE ? MIN_SCALE : Math.min(2, max);
}
