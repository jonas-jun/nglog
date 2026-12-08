import { createHash, webcrypto } from 'node:crypto';

// 잠긴 타임캡슐 본문을 백업에 넣기 위한 암호화 (plan.md F-06, F-08).
// 서버만 키를 알고, 브라우저와 백업 파일에는 암호문만 남는다.
// 복호화는 scripts/decrypt-capsules.mjs가 같은 형식으로 한다. 형식을 바꾸면 두 곳을 함께 바꾼다.

export const CAPSULE_KEY_PATTERN = /^[0-9a-f]{64}$/;

export interface EncryptedContent {
  alg: 'AES-256-GCM';
  /** 어떤 키로 잠갔는지 구분하는 값 (키 SHA-256의 앞 16자). 키 자체는 아니다. */
  key_id: string;
  iv: string; // base64
  ciphertext: string; // base64 (GCM 태그 포함)
}

export function parseCapsuleKey(value: string | undefined): Buffer | null {
  return value && CAPSULE_KEY_PATTERN.test(value) ? Buffer.from(value, 'hex') : null;
}

/** 개발 서버 전용 고정 키. 로컬 백업을 복원 스크립트로 시험할 수 있게 고정값을 쓴다. */
export const DEVELOPMENT_CAPSULE_KEY = createHash('sha256').update('nglog-development-capsule-key').digest('hex');

export function getCapsuleKey(env: { CAPSULE_BACKUP_KEY?: string }, dev = import.meta.env.DEV) {
  return parseCapsuleKey(env.CAPSULE_BACKUP_KEY) ?? (dev ? parseCapsuleKey(DEVELOPMENT_CAPSULE_KEY) : null);
}

export function capsuleKeyId(key: Buffer) {
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

/** 암호문을 다른 편지나 다른 개봉일로 옮겨 붙이지 못하도록 함께 인증한다. */
export function capsuleAad(capsule: { id: string; unlock_date: string }) {
  return new TextEncoder().encode(`nglog-capsule:v1:${capsule.id}:${capsule.unlock_date}`);
}

async function importKey(key: Buffer, usage: 'encrypt' | 'decrypt') {
  return webcrypto.subtle.importKey('raw', new Uint8Array(key), 'AES-GCM', false, [usage]);
}

export async function encryptCapsule(
  key: Buffer,
  capsule: { id: string; unlock_date: string },
  content: string,
): Promise<EncryptedContent> {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: capsuleAad(capsule) },
    await importKey(key, 'encrypt'),
    new TextEncoder().encode(content),
  );
  return {
    alg: 'AES-256-GCM',
    key_id: capsuleKeyId(key),
    iv: Buffer.from(iv).toString('base64'),
    ciphertext: Buffer.from(ciphertext).toString('base64'),
  };
}

export async function decryptCapsule(
  key: Buffer,
  capsule: { id: string; unlock_date: string },
  encrypted: EncryptedContent,
): Promise<string> {
  const plain = await webcrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(encrypted.iv, 'base64'), additionalData: capsuleAad(capsule) },
    await importKey(key, 'decrypt'),
    Buffer.from(encrypted.ciphertext, 'base64'),
  );
  return new TextDecoder().decode(plain);
}
