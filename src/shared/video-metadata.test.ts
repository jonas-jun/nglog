import { describe, expect, it } from 'vitest';
import { parseIsoTakenAt, readVideoTakenAt, seoulTakenAt, takenAtFromMoov } from './video-metadata';

const text = (value: string) => new TextEncoder().encode(value);

function u32(value: number) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function box(type: string | number, ...content: Uint8Array[]) {
  const body = concat(...content);
  return concat(u32(body.length + 8), typeof type === 'number' ? u32(type) : text(type), body);
}

/** creation_time(1904 기준 초)을 담은 version 0 mvhd */
function mvhd(seconds: number) {
  return box('mvhd', u32(0), u32(seconds), u32(seconds), new Uint8Array(88));
}

/** 아이폰처럼 keys + ilst로 creationdate를 담은 QuickTime meta */
function appleMeta(creationDate: string, { isoFullBox = false } = {}) {
  const key = (name: string) => concat(u32(name.length + 8), text('mdta'), text(name));
  return box('meta',
    isoFullBox ? u32(0) : new Uint8Array(),
    box('hdlr', u32(0), u32(0), text('mdta'), new Uint8Array(12), new Uint8Array(1)),
    box('keys', u32(0), u32(2), key('com.apple.quicktime.make'), key('com.apple.quicktime.creationdate')),
    box('ilst',
      box(1, box('data', u32(1), u32(0), text('Apple'))),
      box(2, box('data', u32(1), u32(0), text(creationDate)))));
}

// 2026-12-08 05:23:11 UTC = 서울 14:23:11
const MP4_SECONDS = (Date.UTC(2026, 11, 8, 5, 23, 11) - Date.UTC(1904, 0, 1)) / 1000;

function file(...boxes: Uint8Array[]) {
  const bytes = concat(...boxes);
  const reads: [number, number][] = [];
  const read = async (offset: number, length: number) => {
    reads.push([offset, length]);
    return bytes.slice(offset, offset + length);
  };
  return { bytes, read, reads };
}

describe('seoulTakenAt / parseIsoTakenAt', () => {
  it('순간과 시간대가 있는 시각을 서울 시각으로 바꾼다', () => {
    // UTC 14:59:59까지는 같은 날, 15:00부터 서울은 다음 날이다.
    expect(seoulTakenAt(Date.UTC(2026, 11, 7, 14, 59, 59))).toBe('2026-12-07T23:59:59+09:00');
    expect(seoulTakenAt(Date.UTC(2026, 11, 7, 15, 0, 0))).toBe('2026-12-08T00:00:00+09:00');
    expect(parseIsoTakenAt('2026-12-08T14:23:11+0900')).toBe('2026-12-08T14:23:11+09:00');
    // 해외(뉴욕)에서 찍은 영상도 서울 날짜로 맞춘다.
    expect(parseIsoTakenAt('2026-12-07T23:00:00-0500')).toBe('2026-12-08T13:00:00+09:00');
    expect(parseIsoTakenAt('2026-12-07T15:00:00Z')).toBe('2026-12-08T00:00:00+09:00');
    expect(parseIsoTakenAt('2026-12-08T14:23:11.123+09:00')).toBe('2026-12-08T14:23:11+09:00');
  });

  it('시간대가 없거나 존재하지 않는 시각은 버린다', () => {
    expect(parseIsoTakenAt('2026-12-08T14:23:11')).toBeNull();
    expect(parseIsoTakenAt('2026-02-30T10:00:00+0900')).toBeNull();
    expect(parseIsoTakenAt('2026-13-08T10:00:00+0900')).toBeNull();
    expect(parseIsoTakenAt('2026-12-08T24:00:00+0900')).toBeNull();
    expect(parseIsoTakenAt('어제')).toBeNull();
  });
});

describe('takenAtFromMoov', () => {
  it('mvhd보다 아이폰 촬영 시각을 먼저 쓴다', () => {
    const moov = concat(mvhd(MP4_SECONDS + 86_400), appleMeta('2026-12-08T14:23:11+0900'));
    expect(takenAtFromMoov(moov)).toBe('2026-12-08T14:23:11+09:00');
  });

  it('udta 안의 ISO 형식 meta도 읽는다', () => {
    const moov = concat(mvhd(0), box('udta', appleMeta('2026-11-30T09:00:00+0900', { isoFullBox: true })));
    expect(takenAtFromMoov(moov)).toBe('2026-11-30T09:00:00+09:00');
  });

  it('아이폰 촬영 시각이 없거나 깨졌으면 mvhd 생성 시각(UTC)을 쓴다', () => {
    expect(takenAtFromMoov(mvhd(MP4_SECONDS))).toBe('2026-12-08T14:23:11+09:00');
    expect(takenAtFromMoov(concat(mvhd(MP4_SECONDS), appleMeta('알 수 없음')))).toBe('2026-12-08T14:23:11+09:00');
  });

  it('기록이 없거나 상자가 깨졌으면 null', () => {
    expect(takenAtFromMoov(mvhd(0))).toBeNull();
    expect(takenAtFromMoov(new Uint8Array())).toBeNull();
    expect(takenAtFromMoov(concat(u32(9999), text('mvhd')))).toBeNull();
  });
});

describe('readVideoTakenAt', () => {
  it('mdat은 읽지 않고 건너뛰어 moov만 읽는다', async () => {
    const mdat = box('mdat', new Uint8Array(1000));
    const { bytes, read, reads } = file(box('ftyp', text('qt  ')), mdat, box('moov', mvhd(MP4_SECONDS)));
    expect(await readVideoTakenAt(read, bytes.length)).toBe('2026-12-08T14:23:11+09:00');
    expect(reads.every(([, length]) => length < 1000)).toBe(true);
  });

  it('64비트 상자 크기를 처리한다', async () => {
    const payload = new Uint8Array(100);
    const large = concat(u32(1), text('mdat'), u32(0), u32(payload.length + 16), payload);
    const { bytes, read } = file(box('ftyp', text('isom')), large, box('moov', appleMeta('2026-12-08T14:23:11+0900')));
    expect(await readVideoTakenAt(read, bytes.length)).toBe('2026-12-08T14:23:11+09:00');
  });

  it('moov가 없거나 파일이 잘렸으면 null', async () => {
    const noMoov = file(box('ftyp', text('isom')), box('mdat', new Uint8Array(10)));
    expect(await readVideoTakenAt(noMoov.read, noMoov.bytes.length)).toBeNull();
    const moov = box('moov', mvhd(MP4_SECONDS));
    const truncated = file(box('ftyp', text('isom')), moov.slice(0, moov.length - 10));
    expect(await readVideoTakenAt(truncated.read, truncated.bytes.length)).toBeNull();
  });
});
