import { isCalendarDate } from './age';
import { isUuid } from './ids';
import { mediaKey } from './media-keys';
import { type UploadTarget } from './media-types';
import type { EntryRow, MediaRow, SettingRow, TimeCapsuleRow } from './types';

export const BACKUP_BYTES_HEADER = 'X-Nglog-Backup-Bytes';

/** 잠긴 타임캡슐 본문의 암호문 (server/capsule-crypto.ts가 만든다). */
export interface EncryptedContent {
  alg: 'AES-256-GCM';
  /** 어떤 키로 잠갔는지 구분하는 값 (키 SHA-256의 앞 16자). 키 자체는 아니다. */
  key_id: string;
  iv: string; // base64
  ciphertext: string; // base64 (GCM 태그 포함)
}

/** 잠긴 편지는 content가 null이고 content_encrypted에 암호문이 있다. 열린 편지는 그 반대. */
export type BackupCapsule = Omit<TimeCapsuleRow, 'content'> &
  ({ content: string; content_encrypted: null } | { content: null; content_encrypted: EncryptedContent });

export interface BackupData {
  format_version: 2;
  entries: EntryRow[];
  media: MediaRow[];
  time_capsules: BackupCapsule[];
  settings: SettingRow[];
}

export function backupMediaTargets(kind: MediaRow['kind']): UploadTarget[] {
  return kind === 'photo' ? ['original', '1600', '800'] : ['original', 'poster'];
}

export function backupMediaKey(media: Pick<MediaRow, 'id' | 'original_key'>, target: UploadTarget) {
  return target === 'original' ? media.original_key : mediaKey(media.id, target);
}

function inlineText(value: string) {
  return value.replace(/[\r\n]+/g, ' ').replace(/[\\`*_\[\]<>#|]/g, '\\$&');
}

export function* backupDocuments(data: BackupData) {
  yield { name: 'entries.json', input: JSON.stringify(data, null, 2) + '\n' };

  const attachments = new Map<string, MediaRow[]>();
  for (const media of data.media) {
    const group = attachments.get(media.entry_id);
    if (group) group.push(media);
    else attachments.set(media.entry_id, [media]);
  }

  for (const entry of data.entries) {
    const lines = [
      `# ${inlineText(entry.title)}`, '',
      `${entry.recorded_date} · ${inlineText(entry.author)}`, '',
    ];
    if (entry.milestone_label) lines.push(`첫 순간 · ${inlineText(entry.milestone_label)}`, '');
    if (entry.deleted_at) lines.push('휴지통에 있는 기록', '');
    const media = attachments.get(entry.id);
    if (media?.length) {
      lines.push('첨부', '');
      for (const [index, file] of media.entries()) {
        const path = '../media/' + file.original_key.split('/').map(encodeURIComponent).join('/');
        const label = file.kind === 'photo' ? '사진' : '영상';
        lines.push(`- [${label} ${index + 1}](${path})${file.deleted_at ? ' (삭제한 첨부)' : ''}`);
      }
      lines.push('', '---', '');
    }
    lines.push(entry.content);
    yield { name: `entries/${entry.recorded_date}-${entry.id}.md`, input: lines.join('\n') + '\n' };
  }

  for (const capsule of data.time_capsules) {
    const lines = [
      `# ${inlineText(capsule.title)}`, '',
      `${capsule.unlock_date} 개봉 · ${inlineText(capsule.sender_name)}`, '',
    ];
    if (capsule.deleted_at) lines.push('삭제한 편지', '');
    lines.push(capsule.content ?? '🔒 아직 열리지 않은 편지예요. 본문은 암호화되어 entries.json에 들어 있어요.');
    yield { name: `entries/time-capsules/${capsule.unlock_date}-${capsule.id}.md`, input: lines.join('\n') + '\n' };
  }
}

export function validateBackupPaths(data: BackupData) {
  const safeSegment = /^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/;
  for (const row of [...data.entries, ...data.time_capsules, ...data.media]) {
    if (!isUuid(row.id)) throw new Error('백업에 사용할 수 없는 기록 번호가 있어요.');
  }
  for (const date of [...data.entries.map((entry) => entry.recorded_date), ...data.time_capsules.map((capsule) => capsule.unlock_date)]) {
    if (!isCalendarDate(date)) throw new Error('백업에 사용할 수 없는 날짜가 있어요.');
  }
  for (const media of data.media) {
    if (!media.original_key.startsWith('originals/') || !media.original_key.split('/').every((part) => safeSegment.test(part))) {
      throw new Error('백업에 사용할 수 없는 원본 경로가 있어요.');
    }
  }
}
