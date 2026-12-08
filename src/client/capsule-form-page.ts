// 편지 쓰기 화면.

export function initCapsuleForm() {
  const form = document.querySelector<HTMLFormElement>('[data-capsule-form]');
  const error = form?.querySelector<HTMLElement>('[data-capsule-error]');
  const button = form?.querySelector<HTMLButtonElement>('button[type=submit]');
  if (form && error && button) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      error.hidden = true;

      // 오류가 나면 브라우저 입력만 유지하고 서버는 편지 본문을 돌려보내지 않는다.
      const body = new URLSearchParams();
      for (const [key, value] of new FormData(form)) {
        if (typeof value === 'string') body.append(key, value);
      }
      let message = '편지를 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
      try {
        const response = await fetch(form.action, {
          method: 'POST', headers: { Accept: 'application/json' }, body, redirect: 'manual',
        });
        if (response.status === 201) {
          window.location.assign('/capsules?sent=1');
          return;
        }
        if (response.type === 'opaqueredirect') {
          message = '로그인이 만료됐어요. 새 탭에서 로그인하고 다시 보내 주세요.';
        } else if (response.headers.get('Content-Type')?.startsWith('application/json')) {
          const data: { error?: string } = await response.json();
          if (data.error) message = data.error;
        }
      } catch {
        message = '연결을 확인한 뒤 편지를 다시 보내 주세요.';
      } finally {
        button.disabled = false;
      }
      error.textContent = message;
      error.hidden = false;
    });
  }
}
