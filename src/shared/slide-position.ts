export function slidePosition(offsets: readonly number[], scrollLeft: number, maxScroll: number): number {
  if (offsets.length === 0) return 0;
  if (scrollLeft <= 0 || maxScroll <= 0) return 1;
  // 마지막 슬라이드의 시작점까지 스크롤할 수 없어도 끝에서는 마지막 장을 표시한다.
  if (scrollLeft >= maxScroll - 1) return offsets.length;

  let closest = 0;
  let closestDistance = Infinity;
  offsets.forEach((offset, index) => {
    const distance = Math.abs(scrollLeft - Math.min(offset, maxScroll));
    if (distance < closestDistance) {
      closest = index;
      closestDistance = distance;
    }
  });
  return closest + 1;
}

export function slideLabel(offsets: readonly number[], scrollLeft: number, maxScroll: number): string {
  const count = offsets.length;
  if (maxScroll <= 0) return `${count}장`;
  return `${slidePosition(offsets, scrollLeft, maxScroll)} / ${count}`;
}
