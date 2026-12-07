// plan.md 6장 데이터 모델과 같은 모양. Phase 4에서 D1 행과 그대로 매핑한다.

export interface Media {
  id: string;
  position: number;
  kind: 'photo' | 'video';
  width: number;
  height: number;
  /** 목업 전용: 사진 대신 칠할 색조 (0-360). 실제 데이터에는 없음. */
  mockHue?: number;
}

export interface Entry {
  id: string;
  recordedDate: string; // YYYY-MM-DD (서울)
  title: string;
  content: string;
  milestoneLabel: string | null;
  author: string;
  media: Media[];
}
