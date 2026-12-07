import type { Entry, Media } from './types';

// Phase 1 목업 데이터. 실제 사진 대신 색 블록으로 표시한다.

let seq = 0;
const photo = (width: number, height: number, mockHue: number): Media => ({
  id: `m${++seq}`,
  position: 0,
  kind: 'photo',
  width,
  height,
  mockHue,
});

const withPositions = (media: Media[]) => media.map((m, i) => ({ ...m, position: i }));

export const mockEntries: Entry[] = [
  {
    id: 'e1',
    recordedDate: '2026-05-10',
    title: '안녕, 나경아',
    content: '오후 2시 17분, 3.2kg. 작은 손으로 엄마 손가락을 꼭 쥐었다.\n세상에 온 걸 환영해.',
    milestoneLabel: '첫 만남',
    author: '아빠',
    media: withPositions([photo(1600, 1200, 28)]),
  },
  {
    id: 'e2',
    recordedDate: '2026-05-24',
    title: '집에 온 첫날 밤',
    content: '조리원에서 집으로. 낯선 천장을 한참 바라보다 잠들었다. 우리는 밤새 숨소리를 확인했다.',
    milestoneLabel: null,
    author: '엄마',
    media: withPositions([photo(1200, 1600, 18), photo(1200, 1600, 38)]),
  },
  {
    id: 'e3',
    recordedDate: '2026-06-28',
    title: '눈을 맞추고 웃었다',
    content: '기저귀를 갈다가 눈이 마주쳤는데, 처음으로 소리 없이 활짝 웃었다.',
    milestoneLabel: '첫 미소',
    author: '엄마',
    media: withPositions([photo(1600, 1600, 12)]),
  },
  {
    id: 'e4',
    recordedDate: '2026-08-15',
    title: '백일',
    content: '양가 할머니 할아버지와 함께한 백일상. 한복이 조금 컸다.',
    milestoneLabel: null,
    author: '아빠',
    media: withPositions([
      photo(1600, 1200, 32),
      photo(1200, 1600, 22),
      photo(1600, 1200, 42),
      photo(1600, 1600, 8),
    ]),
  },
  {
    id: 'e5',
    recordedDate: '2026-09-21',
    title: '드디어 뒤집기',
    content: '며칠째 끙끙대더니 오늘 아침 혼자 휙 뒤집었다. 본인도 놀란 표정.',
    milestoneLabel: '첫 뒤집기',
    author: '아빠',
    media: withPositions([photo(1200, 1600, 25)]),
  },
  {
    id: 'e6',
    recordedDate: '2026-11-12',
    title: '쌀미음 한 숟가락',
    content: '첫 이유식. 반은 먹고 반은 턱으로 흘렸다. 표정은 진지했다.',
    milestoneLabel: '첫 이유식',
    author: '엄마',
    media: withPositions([
      photo(1600, 1200, 35),
      photo(1200, 1200, 15),
      photo(1600, 1200, 45),
      photo(1200, 1600, 20),
      photo(1600, 1200, 30),
    ]),
  },
  {
    id: 'e7',
    recordedDate: '2026-12-05',
    title: '혼자 앉아서 놀기',
    content: '쿠션 없이 혼자 앉아 장난감을 만지작거렸다. 오래는 못 버텼지만.',
    milestoneLabel: '첫 혼자 앉기',
    author: '아빠',
    media: withPositions([photo(1600, 1200, 16)]),
  },
];
