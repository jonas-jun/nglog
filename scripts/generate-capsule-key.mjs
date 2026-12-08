import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// 잠긴 타임캡슐 본문을 백업에 암호화해 넣는 키를 만든다.
// 패스코드와 달리 이 키는 교체하지 않는다. 키를 잃으면 그동안의 백업 파일에서 잠긴 편지를 복원할 수 없다.
const output = process.argv[2];
if (!output) {
  console.error('사용법: node scripts/generate-capsule-key.mjs <시크릿 파일 경로>');
  process.exit(1);
}

writeFileSync(output, [
  '# 타임캡슐 백업 키. 비밀번호 관리자 등 사이트와 다른 곳에 따로 보관하고 교체하지 마세요.',
  `CAPSULE_BACKUP_KEY=${randomBytes(32).toString('hex')}`,
  '',
].join('\n'), { flag: 'wx', mode: 0o600 });
