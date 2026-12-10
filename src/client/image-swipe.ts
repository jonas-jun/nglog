const SWIPE_DISTANCE_RATIO = 0.2;
const FLICK_MIN_DISTANCE = 24;
const FLICK_MIN_VELOCITY = 0.5; // px/ms
const EDGE_RESISTANCE = 0.25;

export function lockAxis(dx: number, dy: number, threshold: number) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) <= threshold) return null;
  return x > y ? 'x' : 'y';
}

export function swipeTarget(index: number, count: number, dx: number, width: number, velocity: number) {
  if (count < 2 || dx === 0 || width <= 0) return index;
  const distance = Math.abs(dx);
  const flick = distance >= FLICK_MIN_DISTANCE && velocity * Math.sign(dx) >= FLICK_MIN_VELOCITY;
  if (distance < width * SWIPE_DISTANCE_RATIO && !flick) return index;
  return Math.min(count - 1, Math.max(0, index - Math.sign(dx)));
}

export function edgeResistance(dx: number, index: number, count: number) {
  const beyondEdge = (dx > 0 && index === 0) || (dx < 0 && index === count - 1);
  return beyondEdge ? dx * EDGE_RESISTANCE : dx;
}

export function neighbors(index: number, count: number) {
  return [index - 1, index + 1].filter((candidate) => candidate >= 0 && candidate < count);
}
