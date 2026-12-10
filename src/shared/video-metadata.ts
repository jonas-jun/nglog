import { TIME_ZONE } from './age';
import { parseTakenAt } from './upload-protocol';

// MOV·MP4(ISO BMFF) 상자 구조에서 영상 촬영 시각을 읽는다.
// 1순위: 아이폰이 moov/meta에 쓰는 `com.apple.quicktime.creationdate` (촬영 위치의 시간대 포함)
// 2순위: moov/mvhd의 creation_time (1904-01-01 UTC 기준 초)
// 파일 전체를 읽지 않도록 맨 위 상자 머리만 훑고 moov만 읽는다.

/** 파일의 `offset`부터 `length` 바이트를 읽는다. 끝을 넘으면 짧게 돌려줘도 된다. */
export type ReadBytes = (offset: number, length: number) => Promise<Uint8Array>;

const MAX_MOOV_BYTES = 64 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 1024;
const MP4_EPOCH_MS = Date.UTC(1904, 0, 1);
const APPLE_CREATION_DATE = 'com.apple.quicktime.creationdate';

interface Box {
  type: string;
  /** 형식 4바이트를 숫자로 읽은 값 (ilst 항목은 keys의 번호) */
  code: number;
  /** 머리를 뺀 내용의 시작 위치 */
  start: number;
  end: number;
}

function boxType(bytes: Uint8Array, at: number) {
  return String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
}

/** 상자 머리를 읽는다. `available`은 이 상자가 차지할 수 있는 마지막 위치. */
function readHeader(view: DataView, at: number, available: number): Box | null {
  if (at + 8 > view.byteLength) return null;
  let size = view.getUint32(at);
  let headerSize = 8;
  if (size === 1) {
    if (at + 16 > view.byteLength) return null;
    size = Number(view.getBigUint64(at + 8));
    headerSize = 16;
  } else if (size === 0) {
    size = available - at;
  }
  if (size < headerSize || at + size > available) return null;
  const type = boxType(new Uint8Array(view.buffer, view.byteOffset, view.byteLength), at + 4);
  return { type, code: view.getUint32(at + 4), start: at + headerSize, end: at + size };
}

function* children(view: DataView, start: number, end: number): Generator<Box> {
  let at = start;
  while (at + 8 <= end) {
    const box = readHeader(view, at, end);
    if (!box) return;
    yield box;
    at = box.end;
  }
}

function child(view: DataView, parent: Box, type: string) {
  for (const box of children(view, parent.start, parent.end)) if (box.type === type) return box;
  return undefined;
}

/** 순간(ms)을 서울 시각 `YYYY-MM-DDThh:mm:ss+09:00`으로 바꾼다. */
export function seoulTakenAt(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return parseTakenAt(`${part('year')}:${part('month')}:${part('day')} ${part('hour')}:${part('minute')}:${part('second')}`);
}

/** `2026-12-08T14:23:11+0900` 같은 ISO 8601 시각을 서울 시각으로 바꾼다. 시간대가 없으면 버린다. */
export function parseIsoTakenAt(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:(Z)|([+-])(\d{2}):?(\d{2}))$/.exec(value.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s, zulu, sign, oh, om] = match;
  const offsetMinutes = zulu ? 0 : (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om));
  const local = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  // 존재하지 않는 날짜(13월, 2월 30일 등)를 Date.UTC가 다음 달로 넘겨 버리지 않도록 확인한다.
  const parsed = new Date(local);
  if (parsed.getUTCMonth() !== Number(mo) - 1 || parsed.getUTCDate() !== Number(d) ||
      Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
  return seoulTakenAt(local - offsetMinutes * 60_000);
}

function mvhdTakenAt(view: DataView, mvhd: Box): string | null {
  if (mvhd.end - mvhd.start < 12) return null;
  const version = view.getUint8(mvhd.start);
  const seconds = version === 1 ? Number(view.getBigUint64(mvhd.start + 4)) : view.getUint32(mvhd.start + 4);
  // 0은 "기록 안 됨"이다.
  return seconds > 0 ? seoulTakenAt(MP4_EPOCH_MS + seconds * 1000) : null;
}

/** QuickTime `meta`(keys + ilst)에서 Apple 촬영 시각 문자열을 찾는다. */
function appleCreationDate(view: DataView, meta: Box): string | null {
  // ISO meta는 version/flags 4바이트가 있고 QuickTime meta는 없다. 첫 4바이트가 0이면 ISO로 본다.
  const start = meta.end - meta.start >= 4 && view.getUint32(meta.start) === 0 ? meta.start + 4 : meta.start;
  const inner = { ...meta, start };
  const keys = child(view, inner, 'keys');
  const ilst = child(view, inner, 'ilst');
  if (!keys || !ilst || keys.end - keys.start < 8) return null;

  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const decoder = new TextDecoder();
  let index = 0;
  let at = keys.start + 8;
  const count = view.getUint32(keys.start + 4);
  for (let i = 1; i <= count && at + 8 <= keys.end; i++) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > keys.end) return null;
    if (decoder.decode(bytes.subarray(at + 8, at + size)) === APPLE_CREATION_DATE) index = i;
    at += size;
  }
  if (!index) return null;

  for (const item of children(view, ilst.start, ilst.end)) {
    if (item.code !== index) continue;
    const data = child(view, item, 'data');
    // data: 형식(1 = UTF-8) 4바이트 + 언어 4바이트 + 값
    if (!data || data.end - data.start < 8 || view.getUint32(data.start) !== 1) return null;
    return decoder.decode(bytes.subarray(data.start + 8, data.end));
  }
  return null;
}

/** moov 상자 내용에서 촬영 시각을 찾는다. */
export function takenAtFromMoov(moov: Uint8Array): string | null {
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const root: Box = { type: 'moov', code: 0, start: 0, end: moov.byteLength };
  const metas = [child(view, root, 'meta')];
  const udta = child(view, root, 'udta');
  if (udta) metas.push(child(view, udta, 'meta'));
  for (const meta of metas) {
    const value = meta && appleCreationDate(view, meta);
    const takenAt = value ? parseIsoTakenAt(value) : null;
    if (takenAt) return takenAt;
  }
  const mvhd = child(view, root, 'mvhd');
  return mvhd ? mvhdTakenAt(view, mvhd) : null;
}

/** 영상 파일에서 촬영 시각(서울)을 읽는다. 찾지 못하면 null. */
export async function readVideoTakenAt(read: ReadBytes, fileSize: number): Promise<string | null> {
  let at = 0;
  for (let i = 0; i < MAX_TOP_LEVEL_BOXES && at + 8 <= fileSize; i++) {
    const head = await read(at, 16);
    const box = readHeader(new DataView(head.buffer, head.byteOffset, head.byteLength), 0, fileSize - at);
    if (!box) return null;
    if (box.type === 'moov') {
      const length = box.end - box.start;
      if (length > MAX_MOOV_BYTES) return null;
      const moov = await read(at + box.start, length);
      return moov.byteLength === length ? takenAtFromMoov(moov) : null;
    }
    at += box.end;
  }
  return null;
}
