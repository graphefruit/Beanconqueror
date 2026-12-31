/** Bytes as "AA 02 31". */
export const hex = (bytes: ArrayLike<number>): string =>
  Array.from(bytes, (byte) =>
    byte.toString(16).toUpperCase().padStart(2, '0'),
  ).join(' ');
