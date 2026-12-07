@AGENTS.md

## Claude Code 전용

- PR 리뷰는 저장소 skill `review-pr`(`.claude/skills/review-pr`)을 기본으로 쓴다. 관점별로 병렬 검토가 필요하면 `/pr-review-toolkit:review-pr`의 서브에이전트를 써도 된다. 어느 쪽이든 결과는 `review-pr` skill의 정리 형식을 따른다.
- 화면 확인이 필요하면 Orca 내장 브라우저로 375px 폭과 데스크톱을 스크린샷한다 (`ui-check` skill).
