import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// 관리자 패스코드와 세션 서명 키를 만든다. 열람자(가족)는 로그인 없이 주소만으로 읽는다.
// 사용법: node scripts/generate-auth.mjs <시크릿 파일 경로> [관리자 패스코드]
// 패스코드를 주지 않으면 무작위로 만든다 (6~64자의 영문·숫자·_·-).
const [output, chosen] = process.argv.slice(2);
if (!output) {
  console.error('사용법: node scripts/generate-auth.mjs <시크릿 파일 경로> [관리자 패스코드]');
  process.exit(1);
}
if (chosen !== undefined && !/^[A-Za-z0-9_-]{6,64}$/.test(chosen)) {
  console.error('관리자 패스코드는 6~64자의 영문, 숫자, _, -만 쓸 수 있어요.');
  process.exit(1);
}

const admin = chosen ?? randomBytes(12).toString('base64url');
const hash = (code) => createHash('sha256').update(code).digest('hex');

writeFileSync(output, [
  `# 관리자 패스코드: ${admin}`,
  `ADMIN_PASSCODE_HASH=${hash(admin)}`,
  `SESSION_SIGNING_KEY=${randomBytes(32).toString('hex')}`,
  '',
].join('\n'), { flag: 'wx', mode: 0o600 });
