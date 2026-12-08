---
name: review-pr
description: Review the current branch's changes (or a given PR) before opening or merging a pull request in the nglog repo. Checks project rules (Seoul dates, design tokens, media privacy, backup format), bugs, silent failures, tests, comments, types, and simplification, then reports only high-confidence findings grouped as must-fix / should-fix / suggestions. Use before creating a PR, when asked to review a PR, or after addressing review feedback.
---

# PR 리뷰 (nglog)

여러 관점으로 변경 사항을 차례로 검토하고, **확신도 80 이상인 문제만** 보고한다. 지적이 많은 것보다 정확한 것이 낫다.

## 1. 범위 정하기

- 인자로 PR 번호가 있으면: `gh pr diff <번호>`, `gh pr view <번호>`
- 없으면 현재 브랜치 전체: `git diff main...HEAD` 와 `git diff` (커밋 안 된 변경 포함)
- 변경 파일 목록: `git diff --name-only main...HEAD`
- `AGENTS.md`의 "반드시 지킬 규칙"과 `plan.md`의 관련 기능 절을 먼저 읽는다.
- 인자로 관점이 주어지면(예: `tests errors`) 그 관점만 본다.

## 2. 관점별 검토

각 관점의 자세한 기준은 `references/`에 있다. 해당하는 것만 연다.

| 관점 | 파일 | 언제 |
|---|---|---|
| 프로젝트 규칙 + 버그 | `references/code.md` | **항상** |
| 조용한 실패 | `references/errors.md` | try/catch, fallback, `?.`, 네트워크·업로드·DB 코드가 바뀌었을 때 |
| 테스트 | `references/tests.md` | `src/shared`·`src/server` 로직이나 테스트가 바뀌었을 때 |
| 주석 | `references/comments.md` | 주석·문서가 추가되거나 바뀌었을 때 |
| 타입 | `references/types.md` | 타입·인터페이스·DB 스키마가 바뀌었을 때 |
| 다듬기 | `references/simplify.md` | 위 검토를 통과한 뒤 마지막에 |

검토할 때:
- **이번 변경이 만든 문제**를 우선한다. 원래 있던 문제는 "기존 문제"로 따로 표시한다.
- 추측이면 보고하지 않는다. 코드를 직접 읽고 실패 상황을 구체적으로 설명할 수 있을 때만 보고한다.
- 화면이 바뀌었으면 `ui-check` skill도 함께 수행한다.

## 3. 확신도

- 91–100: 확실한 버그, 데이터 손실·프라이버시 문제, AGENTS.md 규칙 위반 → **꼭 고칠 것**
- 80–90: 실제로 문제가 될 가능성이 높음 → **고치면 좋은 것**
- 80 미만: 보고하지 않는다 (단순 취향, 사소한 스타일)

## 4. 결과 형식

```markdown
# PR 리뷰 요약

검토 범위: <브랜치 또는 PR>, 파일 N개 · 수행한 관점: code, errors, ...

## 꼭 고칠 것 (N)
- [code] 설명 — `파일:줄` (확신도 95)
  실패 상황: ...  →  수정 제안: ...

## 고치면 좋은 것 (N)
- [tests] ...

## 제안 (N)
- [simplify] ...

## 잘된 점
- ...

## 다음 행동
1. 꼭 고칠 것 수정
2. 수정한 관점만 다시 리뷰
```

## 5. 리뷰 후

- PR을 만들기 전이라면: **꼭 고칠 것**을 모두 고치고, 고친 관점만 다시 검토한 뒤 PR을 만든다.
- 고치지 않고 남긴 지적은 이유와 함께 PR 설명의 "리뷰 메모"에 적는다.
- 리뷰만 요청받았다면 고치지 말고 결과만 보고한다.
