// 폼 요소의 공통 클래스. 같은 모양을 여러 화면에서 맞추기 위해 한곳에 둔다.

export const labelClass = 'block text-sm font-medium';
export const fieldClass = 'mt-2 block min-h-12 w-full min-w-0 rounded-md border border-line bg-surface px-3 py-2 text-base';
/** 화면의 주 동작 (저장, 보내기) */
export const primaryButtonClass = 'min-h-12 w-full rounded-md bg-blush px-4 text-sm font-semibold hover:bg-sand disabled:opacity-60';
/** 보조 동작 (복구, 지우기, 휴지통으로 보내기) */
export const secondaryButtonClass = 'min-h-11 rounded-md bg-sand px-4 text-sm disabled:opacity-60';
