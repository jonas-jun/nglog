import { createHash, webcrypto } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// 백업 entries.json(v2)의 잠긴 편지 본문을 복호화해 복원용 JSON을 만든다.
// 암호 형식은 src/server/capsule-crypto.ts와 같다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
//
// 사용법: node scripts/decrypt-capsules.mjs <entries.json> <키 파일 또는 hex 키> <출력 파일>

export async function decryptBackup(backup, keyHex) {
  if (backup.format_version === 1) return backup;
  if (backup.format_version !== 2) throw new Error(`지원하지 않는 백업 형식입니다: ${backup.format_version}`);
  if (!/^[0-9a-f]{64}$/.test(keyHex)) throw new Error('키는 64자리 16진수여야 합니다.');
  const raw = Buffer.from(keyHex, 'hex');
  const keyId = createHash('sha256').update(raw).digest('hex').slice(0, 16);
  const key = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);

  const timeCapsules = [];
  for (const { content_encrypted: encrypted, ...capsule } of backup.time_capsules) {
    if (!encrypted) {
      timeCapsules.push(capsule);
      continue;
    }
    if (encrypted.alg !== 'AES-256-GCM') throw new Error(`지원하지 않는 암호 방식입니다: ${encrypted.alg}`);
    if (encrypted.key_id !== keyId) throw new Error(`편지 ${capsule.id}는 다른 키(${encrypted.key_id})로 잠겨 있습니다.`);
    const plain = await webcrypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: Buffer.from(encrypted.iv, 'base64'),
        additionalData: new TextEncoder().encode(`nglog-capsule:v1:${capsule.id}:${capsule.unlock_date}`),
      },
      key,
      Buffer.from(encrypted.ciphertext, 'base64'),
    );
    timeCapsules.push({ ...capsule, content: new TextDecoder().decode(plain) });
  }
  return { ...backup, time_capsules: timeCapsules };
}

function readKey(value) {
  try {
    const text = readFileSync(value, 'utf8');
    return /CAPSULE_BACKUP_KEY=([0-9a-f]{64})/.exec(text)?.[1] ?? text.trim();
  } catch {
    return value.trim();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [input, key, output] = process.argv.slice(2);
  if (!input || !key || !output) {
    console.error('사용법: node scripts/decrypt-capsules.mjs <entries.json> <키 파일 또는 hex 키> <출력 파일>');
    process.exit(1);
  }
  const backup = JSON.parse(readFileSync(input, 'utf8'));
  const restored = await decryptBackup(backup, readKey(key));
  writeFileSync(output, JSON.stringify(restored, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(`복호화한 백업을 ${output}에 저장했습니다.`);
}
