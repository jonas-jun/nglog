import { slidePosition } from '../shared/slide-position';

export function initMediaSliders() {
  if (typeof ResizeObserver === 'undefined') return;

  const measures = new WeakMap<Element, () => void>();
  const resize = new ResizeObserver((entries) => {
    entries.forEach(({ target }) => measures.get(target)?.());
  });

  document.querySelectorAll<HTMLElement>('[data-media-slider]').forEach((slider) => {
    const track = slider.querySelector<HTMLElement>('[data-gallery]');
    const indicator = slider.querySelector<HTMLElement>('[data-slide-position]');
    if (!track || !indicator) return;

    const slides = [...track.querySelectorAll<HTMLElement>('[data-slide]')];
    const first = slides[0];
    if (!first) return;

    let offsets: number[] = [];
    let maxScroll = 0;
    const update = () => {
      if (offsets.length === 0) return;
      const label = `${slidePosition(offsets, track.scrollLeft, maxScroll)} / ${slides.length}`;
      if (indicator.textContent !== label) indicator.textContent = label;
    };
    const measure = () => {
      if (track.clientWidth === 0) return;
      const start = first.offsetLeft;
      offsets = slides.map((slide) => slide.offsetLeft - start);
      maxScroll = track.scrollWidth - track.clientWidth;
      update();
    };

    track.addEventListener('scroll', update, { passive: true });
    measures.set(track, measure);
    resize.observe(track);
  });
}
