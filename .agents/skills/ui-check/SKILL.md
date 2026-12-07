---
name: ui-check
description: Check UI changes in the nglog repo against the design system — 375px mobile and desktop widths, light and dark mode, design-token-only colors, Korean typography, layout shift, and accessibility basics. Use after changing components, pages, or styles, and as part of review-pr / ship-phase.
---

# 화면 확인

## 1. 정적 검사 (항상)

```bash
# 컴포넌트·페이지에 직접 쓴 색 (global.css 제외)
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(' src/components src/pages src/layouts
# Tailwind 기본 팔레트 사용
grep -rnE '\b(text|bg|border)-(white|black|gray|slate|zinc|neutral|stone-[0-9]|red|orange|amber|yellow)' src
```

- 결과마다 예외인지 판단한다. 예외: 목업 색 블록(`MediaBox`), 메타 `theme-color`, 사진 위 반투명 검정 오버레이(`bg-black/40`)와 그 위 흰 글자, 모달 배경(`backdrop:bg-black/40`), `bg-apricot` 버튼의 흰 글자.
- 예외가 아니면 토큰(`bg-paper`, `bg-surface`, `text-ink`, `text-stone`, `text-apricot`, `border-line`, `bg-sand`, `bg-blush`)으로 바꾼다.

## 2. 화면 확인 (브라우저 도구가 있을 때)

`npx astro dev --background`로 서버를 띄운 뒤 다음 네 화면을 확인한다. 끝나면 `npx astro dev stop`.

| 폭 | 모드 |
|---|---|
| 375px | 라이트 |
| 375px | 다크 |
| 1280px | 라이트 |
| 1280px | 다크 |

확인 항목:
- [ ] 가로 스크롤이 생기지 않는다 (의도된 가로 스트립 제외)
- [ ] 다크 모드에서 글자·배지·버튼이 모두 읽힌다. 흰 배경 덩어리가 없다
- [ ] 사진이 로드되며 레이아웃이 밀리지 않는다
- [ ] 한글 줄바꿈이 단어 중간에서 끊기지 않는다 (`word-break: keep-all`)
- [ ] 제목·본문은 세리프(고운바탕), 날짜·배지·버튼은 Pretendard
- [ ] 버튼·링크 터치 영역이 충분하다 (약 40px 이상)
- [ ] 키보드 포커스 표시가 보인다
- [ ] 새 페이지에 noindex가 있다

브라우저 도구가 없으면 2번을 건너뛰고, PR 설명의 "ui-check 사람 확인" 항목에 확인할 화면 목록을 적는다.

## 3. 사람이 해야 하는 확인

에이전트가 대신할 수 없으므로 PR에 항목으로 남긴다:
- 실제 아이폰 Safari, 안드로이드 Chrome
- 카카오톡 인앱 브라우저 (링크를 카톡으로 보내 열기)
