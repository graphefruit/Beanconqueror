/** A grinder in a list to choose from, with its burrs where it has a choice of them. */
export function millKeyOf(mill: string, burr = ''): string {
  return `${mill}|${burr}`;
}

export function millOfKey(key: string): {
  readonly mill: string;
  readonly mill_burr?: string;
} {
  const [mill, mill_burr] = key.split('|');
  return { mill, ...(mill_burr && { mill_burr }) };
}
