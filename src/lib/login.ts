import { readUrlEncoded } from './form-body';

export async function readPasscode(request: Request): Promise<string | null> {
  return (await readUrlEncoded(request, 1024))?.get('passcode') ?? null;
}
