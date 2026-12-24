/** What the rendered brew form shows of its devices: the tiles above its graph, and a chip for each curve. */

const graph = () => document.querySelector<HTMLElement>('brew-brewing-graph');

export const valueTiles = (): HTMLIonColElement[] =>
  [...graph().querySelectorAll('ion-col')].filter((tile) =>
    tile.querySelector('ion-card'),
  );

export const tileNames = (): string[] =>
  valueTiles().map(
    (tile) => tile.querySelector('.visually-hidden').textContent,
  );

/** The width of each tile, in twelfths of the form. */
export const tileWidths = (): Set<string> =>
  new Set(valueTiles().map(({ size }) => size));

export const curveChips = (): HTMLIonChipElement[] => [
  ...graph().querySelectorAll('ion-chip'),
];

export const curveNames = (chips = curveChips()): string[] =>
  chips.map(({ textContent }) => textContent);
