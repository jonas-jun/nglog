// 올린 파일 정리 화면.

/** 하나 이상 골랐고, 모두 업로드가 끝난 파일일 때만 새 기록을 만들 수 있다. */
export function canCreateEntry(pickedComplete: boolean[]) {
  return pickedComplete.length > 0 && pickedComplete.every(Boolean);
}

export function initUnattachedPage() {
  // 업로드가 끝나지 않은 파일이 섞이면 새 기록 만들기를 막는다. 스크립트가 없어도 서버가 빼고 연다.
  const create = document.querySelector<HTMLButtonElement>('[data-create]');
  const boxes = [...document.querySelectorAll<HTMLInputElement>('input[name=media]')];
  function update() {
    if (!create) return;
    create.disabled = !canCreateEntry(boxes.filter((box) => box.checked).map((box) => box.dataset.complete === 'yes'));
  }
  boxes.forEach((box) => box.addEventListener('change', update));
  update();
}
