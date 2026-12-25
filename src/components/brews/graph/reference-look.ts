import { isDefaultColor } from '../../../data/defaultGraphColors';
import type { IGraphColors } from '../../../interfaces/settings/iGraphColors';
import { isCustomId, type SeriesDef, type SeriesId } from './series-def';

/** Strokes and gaps in CSS px, so that lines which run together are told apart by them, too. */
const DASHES: Readonly<Partial<Record<SeriesId, readonly number[]>>> = {
  weight: [7, 4],
  flowPerSecond: [3, 3],
  pressure: [12, 4],
  temperature: [12, 3, 2, 3],
  waterDispensed: [5, 2],
  waterDispensedFlowSecond: [3, 2],
};
const OTHER_DASH: readonly number[] = [6, 4];

/**
 * The lines of a reference, each to be seen as belonging to one of the brew: in the colour of
 * that line, as long as the user has chosen none for the reference, and with a dash of its
 * own. The default colours of a reference are made for a white card and too pale on a page.
 */
export function matchedToLines(
  references: readonly SeriesDef[],
  live: readonly SeriesDef[],
  colors: IGraphColors,
): SeriesDef[] {
  return references.map((def) => {
    const setting = isCustomId(def.id) ? 'customTrace' : def.id;
    const line =
      live.find(({ id }) => id === def.id)?.colour ?? colors[setting].active;
    const colourIn = (mode: 'light' | 'dark'): string =>
      (isDefaultColor(colors, setting, 'reference', mode) ? line : def.colour)[
        mode
      ];
    return {
      ...def,
      colour: { light: colourIn('light'), dark: colourIn('dark') },
      dash: DASHES[def.id] ?? OTHER_DASH,
    };
  });
}
