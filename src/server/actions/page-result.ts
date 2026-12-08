// 페이지 처리 함수가 돌려주는 결과. 페이지는 render일 때만 화면을 그리고, 나머지는 toResponse로 바로 응답한다.

export type PageResult<State> =
  | { kind: 'redirect'; location: string }
  | { kind: 'empty'; status: number }
  | { kind: 'render'; status: number; state: State };

export const redirect = (location: string) => ({ kind: 'redirect', location }) as const;
export const empty = (status: number) => ({ kind: 'empty', status }) as const;
export const render = <State>(state: State, status = 200) => ({ kind: 'render', status, state }) as const;

export function toResponse(result: Exclude<PageResult<unknown>, { kind: 'render' }>) {
  return result.kind === 'redirect'
    ? new Response(null, { status: 303, headers: { Location: result.location } })
    : new Response(null, { status: result.status });
}
