// 화면에 필요한 필드만 담는다.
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

// D1 행과 백업 entries.json의 필드 (plan.md 6장).
export interface EntryRow {
  id: string;
  recorded_date: string;
  title: string;
  content: string;
  milestone_label: string | null;
  author: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface MediaRow {
  id: string;
  entry_id: string;
  position: number;
  kind: Media['kind'];
  original_key: string;
  mime_type: string;
  bytes: number;
  width: number;
  height: number;
  duration_sec: number | null;
  taken_at: string | null;
  created_at: string;
}

export interface TimeCapsuleRow {
  id: string;
  sender_name: string;
  title: string;
  content: string;
  unlock_date: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SettingRow {
  key: string;
  value: string;
}
