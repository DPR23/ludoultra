export function cx(...parts: (string | number | bigint | boolean | null | undefined | object)[]): string {
  return parts.filter((p) => typeof p === 'string' && p !== '').join(' ');
}
