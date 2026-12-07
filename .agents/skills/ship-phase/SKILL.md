---
name: ship-phase
description: Finish a roadmap phase (or a feature branch) in the nglog repo and open a pull request — verify test/check/build, run the review-pr skill and fix must-fix findings, run ui-check if UI changed, update plan.md progress, push, and create the PR with the standard Korean description. Use when a phase from plan.md section 7 is done or when asked to open a PR.
---

# 단계 마무리와 PR 올리기

## 1. 브랜치 확인

- `git status`, `git branch --show-current`
- `main`이면 멈추고 브랜치를 만든다 (`phase-N-<짧은-이름>` 또는 `fix-<이름>`).
- 커밋 안 된 변경이 있으면 이번 작업에 속하는지 확인 후 커밋한다.

## 2. 검증 (모두 통과해야 다음 단계)

```bash
npm test
npm run check
npm run build
```

실패하면 고치고 다시 실행한다. 고칠 수 없으면 멈추고 사용자에게 보고한다.

## 3. 리뷰

1. 화면이 바뀌었으면 `ui-check` skill 수행.
2. `review-pr` skill 수행.
3. **꼭 고칠 것**은 모두 고치고 커밋한 뒤, 고친 관점만 다시 리뷰한다.
4. 고치지 않은 "고치면 좋은 것"은 이유를 메모해 둔다 (PR 설명에 넣음).

## 4. plan.md 진행 상황

`plan.md` 7장 로드맵에서 끝낸 항목 앞에 `✅`를 붙인다. 이번 단계에서 계획과 달라진 결정이 있으면 해당 기능 절도 고친다. 별도 커밋으로 남긴다.

## 5. Push와 PR

```bash
git push -u origin HEAD
gh pr create --base main --title "<Phase N: 요약>" --body-file <임시파일>
```

PR 설명 형식 (한국어):

```markdown
## 요약
- 무엇을 했는지 2–4줄

## 변경 내용
- 주요 변경 목록

## 확인 방법
- `npm run dev` 후 확인할 화면·동작

## 검증
- [x] npm test
- [x] npm run check
- [x] npm run build
- [x] review-pr (꼭 고칠 것 0건)
- [ ] ui-check 사람 확인 (실기기·카톡 인앱 브라우저)

## 리뷰 메모
- 남겨둔 지적과 이유 (없으면 "없음")

## 새 의존성
- 패키지 이름과 이유 (없으면 "없음")
```

사용하는 도구가 PR 본문에 서명(attribution)을 요구하면 그 지침을 따른다.

## 6. 보고

PR URL, 검증 결과, 남은 리뷰 메모, 사람이 직접 확인해야 할 것을 짧게 보고한다. **PR을 머지하지 않는다.**
