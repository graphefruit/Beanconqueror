import type { PlateNumber } from './recipe-view';

/** As long as it is missing there is a box in its place. */
export function isMissing({ text }: Pick<PlateNumber, 'text'>): boolean {
  return text === '';
}
