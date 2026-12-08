# nglog — 민나경의 첫 순간들

딸 나경이(2026-04-27생)의 성장 기록을 가족이 주소로 보는 사진 일기 사이트. **20년 이상 유지**가 최우선 목표다.
기능·데이터 모델·로드맵의 기준 문서는 [`plan.md`](plan.md). 작업 전에 해당 부분을 읽는다.

## 명령어

| 명령 | 용도 |
|---|---|
| `npm run dev` | 개발 서버 (http://localhost:4321). 에이전트는 `npx astro dev --background`로 띄우고 `npx astro dev stop`으로 끈다 |
| `npm test` | 단위 테스트 (vitest) |
| `npm run check` | 타입 검사 (astro check) |
| `npm run build` | 프로덕션 빌드 (Cloudflare Workers용) |

PR 전에는 `test`, `check`, `build` 세 개가 모두 통과해야 한다.

## 스택과 구조

Astro 7 (서버 렌더링) + `@astrojs/cloudflare` · Tailwind v4 · Cloudflare Workers / D1 / R2 · TypeScript strict

```
src/
├── config.ts          사이트 제목, 생년월일(BIRTH_DATE 검증)
├── middleware.ts      모든 요청의 로그인·관리자·출처 검사 (server/access-policy.ts)
├── shared/            서버·브라우저 공용 순수 코드
│                      age(월령), timeline, types, entry-form, capsule-form, ids(isUuid),
│                      media-types, media-keys(R2 키 구조), upload-protocol, backup-format
├── server/            D1·R2·인증 (브라우저로 보내지 않는 코드)
│   ├── actions/       페이지 처리 함수 (entry-page, trash-page, capsule-new-page, login-page, unattached-page)
│   └── …              entries, capsules, media, uploads, r2, backup-data, capsule-crypto, auth, request-body
├── client/            브라우저 전용 (업로더, 사본 만들기, 백업 다운로드, *-page.ts 화면 스크립트)
├── components/        Astro 컴포넌트 (PageShell, Notice, ui.ts 폼 클래스 등)
├── layouts/           공통 HTML 껍데기 (noindex 메타 포함)
├── pages/             라우트. 처리는 server/actions, 스크립트는 client로 넘기고 화면만 그린다
├── styles/global.css  디자인 토큰 (라이트/다크)
└── test/              테스트 도구(fake-d1, fake-r2, cloudflare-workers)와 여러 영역에 걸친 테스트
```

- **폴더 경계:** `shared`는 `server`·`client`·`cloudflare:`·`node:`를 import하지 않는다. `client`와 페이지의 `<script>`는 `server`를 import하지 않는다. (`src/test/import-boundaries.test.ts`가 검사)
- 로직은 `shared`(순수) 또는 `server/actions`(요청 처리)에 두고 테스트한다. 페이지·컴포넌트에 계산이나 SQL을 넣지 않는다.
- **권한·출처 검사는 미들웨어에서만 한다.** 새 관리자 전용 경로를 만들면 `server/access-policy.ts`의 `ADMIN_PATHS`에 추가하고 테스트 표에 한 줄 넣는다. 페이지에서 따로 검사하지 않는다.
- 요청 본문은 `server/request-body.ts`의 `readForm` / `readJsonObject`로 읽는다(크기 제한 포함).
- 클라이언트 JS는 꼭 필요한 곳만 `src/client/*`에 두고 페이지 `<script>`에서 init 함수를 호출한다. UI 프레임워크(React 등)는 정말 필요할 때만 도입한다.
- 테스트 파일을 `src/pages` 안에 두지 않는다 (Astro가 라우트로 만든다).
- Astro 문서: https://docs.astro.build

## 반드시 지킬 규칙

1. **날짜:** 모든 날짜 계산은 `Asia/Seoul` 기준이다. 날짜는 `YYYY-MM-DD` 문자열로 다루고, `src/shared/age.ts`의 함수(`todayInSeoul`, `ageOn`, `formatAge`)를 쓴다. `new Date()`의 UTC 날짜나 `toISOString().slice(0, 10)`을 쓰지 않는다.
2. **월령:** 태어난 날이 D+0, 달수도 0부터 센다 (매달 생일 날짜 = `N개월 0일`). 그 달에 생일 날짜가 없으면 말일이 경계다.
3. **디자인:** 색은 `global.css`의 토큰 유틸리티(`bg-paper`, `text-ink`, `text-stone`, `text-apricot`, `border-line`, `bg-sand`, `bg-blush`, `bg-surface`, 사진 뷰어용 `bg-viewer`·`text-viewer-ink`)만 쓴다. 컴포넌트에 hex 색을 직접 쓰지 않는다. 라이트와 다크 모두에서 확인한다. 과한 그림자·원색·카드 테두리를 피한다.
4. **모바일 우선:** 375px 폭과 카카오톡 인앱 브라우저가 기본 환경이다. 화면 문구는 한국어.
5. **미디어:** 원본 사진·영상은 절대 변형하지 않는다. 화면용 사본에는 EXIF(GPS)를 남기지 않는다. 이미지는 실제 `width`/`height`로 비율을 지정해 레이아웃 밀림(CLS)을 막는다.
6. **프라이버시:** 열람자는 로그인 없이 주소만으로 읽는다(2026-12-08 결정). 대신 관리자 경로(`ADMIN_PATHS`)와 관리자 API는 관리자 세션을 확인하고, 기록에서 뺀 첨부·휴지통 기록·기록에 연결되기 전 업로드는 열람자에게 내보내지 않는다. 미디어는 비공개 R2에서 Worker 경로로만 내보낸다. 잠긴 타임캡슐 본문은 응답에 넣지 않는다. 모든 페이지는 noindex.
7. **데이터 보존:** 삭제는 소프트 삭제(`deleted_at`). DB 구조를 바꾸면 백업 내보내기 형식(plan.md F-06)도 함께 바꾼다.
8. **의존성:** 새 패키지는 꼭 필요할 때만 추가하고, PR 설명에 이유를 적는다.

## 작업 방식

- `main`에 직접 커밋하지 않는다. 작업마다 브랜치(`phase-N-...`, `fix-...`)를 만들고 PR로 반영한다.
- **PR을 만들기 전에 `review-pr` skill로 검토하고, "꼭 고칠 것"을 모두 해결한 뒤 PR을 만든다.** 남은 지적은 PR 설명에 적는다.
- 단계(Phase) 마무리는 `ship-phase` skill, 화면을 바꿨으면 `ui-check` skill을 따른다.
- 실제 아기 사진, `.dev.vars`, 시크릿은 커밋하지 않는다.
- 커밋 메시지는 영어 명령형 제목 한 줄 + 필요하면 본문. PR 설명은 한국어.

## Skills

공용 skill은 `.agents/skills/`에 있다 (`.claude/skills`는 이 폴더로의 심볼릭 링크).

| skill | 언제 |
|---|---|
| `review-pr` | PR을 만들기 전, 또는 리뷰를 요청받았을 때 |
| `ship-phase` | plan.md 로드맵의 한 단계를 마무리하고 PR을 올릴 때 |
| `ui-check` | 화면(컴포넌트·스타일)을 바꿨을 때 |
