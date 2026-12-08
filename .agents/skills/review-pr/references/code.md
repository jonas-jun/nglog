# 프로젝트 규칙 + 버그 (항상 수행)

## nglog 전용 체크리스트

각 항목은 위반이면 확신도 91 이상(꼭 고칠 것)이다.

**날짜·월령**
- [ ] 날짜를 `new Date()`의 UTC 값, `toISOString().slice(0, 10)`, `getDate()`(실행 환경 시간대 의존)로 구하지 않는가? → `todayInSeoul()` / `YYYY-MM-DD` 문자열 사용
- [ ] 월령은 `ageOn` + `formatAge`로만 계산하는가? (D+0, 0부터 세는 달수, 말일 경계)
- [ ] EXIF 촬영 시각을 서울 현지 시각으로 다루는가? (UTC로 변환해 날짜가 밀리지 않는가)

**디자인**
- [ ] 컴포넌트에 hex/rgb 색, Tailwind 기본 팔레트(`text-gray-500`, `bg-white` 등)를 직접 쓰지 않았는가? (`global.css`, 메타 `theme-color`, 목업 색 블록은 예외)
- [ ] 다크 모드에서도 읽히는가? (흰 배경·검은 글자를 고정하지 않았는가)
- [ ] 새 이미지에 `width`/`height` 또는 `aspect-ratio`가 있는가? (CLS)

**미디어·프라이버시**
- [ ] 원본 파일을 재인코딩·리사이즈·메타데이터 제거하지 않는가?
- [ ] 화면용 사본에서 EXIF/GPS가 제거되는가?
- [ ] R2 객체가 공개 URL로 나가지 않고, 세션 확인을 거치는가?
- [ ] 개봉일 전 타임캡슐 본문이 HTML·JSON 응답 어디에도 포함되지 않는가?
- [ ] 새 페이지가 `Layout`(noindex)을 거치는가?
- [ ] 시크릿·패스코드·실제 사진이 커밋에 포함되지 않았는가?

**데이터**
- [ ] 삭제가 `deleted_at` 소프트 삭제인가? 조회 쿼리가 삭제된 행을 제외하는가?
- [ ] 스키마를 바꿨다면 마이그레이션 파일, `src/shared/types.ts`, 백업 내보내기 형식(`src/shared/backup-format.ts`)이 함께 바뀌었는가?

**구조·권한**
- [ ] 새 관리자 전용 경로가 `src/server/access-policy.ts`의 `ADMIN_PATHS`와 테스트 표에 추가됐는가? 페이지에서 따로 권한·출처를 검사하지 않는가?
- [ ] 요청 본문을 `readForm` / `readJsonObject`로 읽는가? (크기 제한 없는 `request.text()`/`formData()` 금지)
- [ ] 페이지 frontmatter에 SQL·처리 로직이 있지 않고 `src/server/actions`에 있는가? 그 함수에 테스트가 있는가?
- [ ] `shared`·`client`·페이지 `<script>`가 `server`를 import하지 않는가? (`npm test`의 import-boundaries가 잡는다)

**의존성**
- [ ] 새 패키지가 꼭 필요한가? 기존 코드나 웹 표준으로 대체할 수 없는가?

## 일반 버그

- 논리 오류, 경계값(빈 배열, 0, 생일 이전 날짜), `undefined` 접근
- 클라이언트 `<script>`: 요소가 없을 때 `!` 단언으로 터지지 않는가, 이벤트가 중복 등록되지 않는가
- 보안: 사용자 입력이 HTML로 그대로 출력되는가(`set:html`), SQL을 문자열로 이어 붙이는가 (D1은 `bind()` 사용)
- 성능: 목록에서 N+1 쿼리, 큰 이미지를 lazy loading 없이 로드
- 접근성: 버튼이 아닌 요소에 클릭 핸들러, 아이콘 버튼에 `aria-label` 없음, 폼 입력에 label 없음

## 보고

규칙 위반이면 어느 규칙(AGENTS.md 번호)인지 적고, 구체적인 수정 방법을 제안한다.
