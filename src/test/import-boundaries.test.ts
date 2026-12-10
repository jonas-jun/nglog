import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 폴더 경계 (#11):
// - shared: 서버·브라우저 어디서나 쓰는 순수 코드. server/client를 import하지 않는다.
// - client: 브라우저 전용. server를 import하지 않는다.
// - 페이지·컴포넌트의 <script>(브라우저에서 실행)는 server를 import하지 않는다.

// pathname은 한글 등 비ASCII 경로를 %인코딩한 채 돌려주므로 fileURLToPath로 바꾼다.
const src = fileURLToPath(new URL('..', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

function imports(code: string) {
  return [...code.matchAll(/(?:from\s*|import\s*\(?\s*)'([^']+)'/g)].map((match) => match[1]);
}

function violations(dir: string, forbidden: RegExp, pick = (code: string) => code) {
  return files(join(src, dir))
    .filter((path) => /\.(ts|astro)$/.test(path) && !path.endsWith('.test.ts'))
    .flatMap((path) => imports(pick(readFileSync(path, 'utf8')))
      .filter((spec) => forbidden.test(spec))
      .map((spec) => `${relative(src, path)} → ${spec}`));
}

const clientScripts = (code: string) =>
  [...code.matchAll(/<script(?![^>]*is:inline)[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]).join('\n');

describe('import 경계', () => {
  it('shared는 server·client·Workers 런타임을 쓰지 않는다', () => {
    expect(violations('shared', /\/(server|client)\/|^cloudflare:|^node:/)).toEqual([]);
  });

  it('client는 server·Workers 런타임을 쓰지 않는다', () => {
    expect(violations('client', /\/server\/|^cloudflare:|^node:/)).toEqual([]);
  });

  it('페이지와 컴포넌트의 브라우저 스크립트는 server를 쓰지 않는다', () => {
    expect([
      ...violations('pages', /\/server\//, clientScripts),
      ...violations('components', /\/server\//, clientScripts),
    ]).toEqual([]);
  });
});
