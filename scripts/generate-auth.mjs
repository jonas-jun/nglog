import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const output = process.argv[2];
if (!output) {
  console.error('사용법: node scripts/generate-auth.mjs <시크릿 파일 경로>');
  process.exit(1);
}

const family = randomBytes(12).toString('base64url');
const admin = randomBytes(12).toString('base64url');
const hash = (code) => createHash('sha256').update(code).digest('hex');

writeFileSync(output, [
  `# 가족 패스코드: ${family}`,
  `# 관리자 패스코드: ${admin}`,
  `FAMILY_PASSCODE_HASH=${hash(family)}`,
  `ADMIN_PASSCODE_HASH=${hash(admin)}`,
  `SESSION_SIGNING_KEY=${randomBytes(32).toString('hex')}`,
  '',
].join('\n'), { flag: 'wx', mode: 0o600 });
