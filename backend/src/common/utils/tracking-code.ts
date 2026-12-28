import { randomInt } from 'node:crypto';

/**
 * Generates a random 6-digit numeric tracking code (100000 - 999999).
 */
export function generateSixDigitCode(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * Generates a unique 6-digit tracking code checked against the provided existsFn.
 */
export async function generateUniqueTrackingCode(
  existsFn: (code: string) => Promise<boolean>,
  maxAttempts = 12,
): Promise<string> {
  for (let i = 0; i < maxAttempts; i++) {
    const code = generateSixDigitCode();
    if (!(await existsFn(code))) {
      return code;
    }
  }
  throw new Error('Unable to generate a unique 6-digit tracking code');
}
