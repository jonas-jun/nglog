declare namespace App {
  interface Locals {
    role: import('./server/auth').Role | null;
  }
}

declare namespace Cloudflare {
  interface Env {
    R2_ACCOUNT_ID?: string;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
    /** 잠긴 타임캡슐 본문을 백업에 암호화해 넣는 키 (hex 64자). 교체하지 않는다. */
    CAPSULE_BACKUP_KEY?: string;
  }
}
