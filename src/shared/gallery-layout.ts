export function galleryLayout(count: number): 'none' | 'single' | 'slider' {
  if (count === 0) return 'none';
  if (count === 1) return 'single';
  return 'slider';
}
