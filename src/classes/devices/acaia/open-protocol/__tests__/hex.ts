/** Hex helpers for the tests: bytes are written as space-separated pairs. */
export function hex(text: string): Uint8Array {
  return Uint8Array.from(
    text
      .split(' ')
      .filter((part) => part.length > 0)
      .map((part) => parseInt(part, 16)),
  );
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) =>
    byte.toString(16).toUpperCase().padStart(2, '0'),
  ).join(' ');
}
