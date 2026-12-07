declare namespace App {
  interface Locals {
    role: import('./lib/auth').Role | null;
  }
}

declare namespace Cloudflare {
  interface Env {
    R2_ACCOUNT_ID?: string;
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
  }
}
