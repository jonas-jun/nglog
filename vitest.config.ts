import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // 라우트를 테스트할 수 있도록 Workers 런타임 모듈을 테스트용 대역으로 바꾼다.
      'cloudflare:workers': fileURLToPath(new URL('./src/test/cloudflare-workers.ts', import.meta.url)),
    },
  },
});
