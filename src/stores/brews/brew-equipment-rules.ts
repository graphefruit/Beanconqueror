import type { DeepReadonly } from '../core/read-only';
import { amountText } from '../core/value-text';
import { burrLabel, shownBurrName } from '../mills/burr-rules';
import { grindScaleOf } from '../mills/grind-scale';
import { vesselLabel } from '../vessels/vessel-rules';
import { openOne, storedOne, type ChoiceSources } from './brew-choice-rules';
import type { BrewDraft, DraftValues } from './brew-draft';
import { otherGrinder } from './brew-draft-mill-rules';
import { whenText, type SourceWords } from './brew-entry-source-rules';
import type { BrewFieldKey } from './brew-fields';
import { hasChoosableWater } from './brew-visibility-rules';
import type { FieldViewFacts } from './field-view';

/** What a brew is made with, as pure functions: its names, and what there is to choose from. */

interface Listed {
  readonly name: string;
  readonly config: { readonly uuid: string };
}

export interface EquipmentSources extends Pick<
  ChoiceSources,
  'methods' | 'mills'
> {
  /** All of them, also those in the archive. */
  readonly waters: readonly (Listed & { readonly finished: boolean })[];
  readonly vessels: readonly (Listed & { readonly weight: number })[];
  readonly words: SourceWords;
}

type Names = FieldViewFacts['chosen'];
type Tool = DeepReadonly<ChoiceSources['methods'][number]['tools']>[number];

function toolsOf(
  { method_of_preparation }: DraftValues,
  { methods }: EquipmentSources,
): readonly Tool[] {
  return storedOne(methods, method_of_preparation)?.tools ?? [];
}

/** With its burrs where it has a choice of them. */
function millName(
  { mill, mill_burr }: Pick<DraftValues, 'mill' | 'mill_burr'>,
  { mills }: Pick<EquipmentSources, 'mills'>,
): string | undefined {
  const stored = storedOne(mills, mill);
  const burrs = shownBurrName(stored, { mill_burr });
  return stored && burrs ? burrLabel(stored.name, burrs) : stored?.name;
}

function vesselName(
  uuid: string,
  { vessels, words }: EquipmentSources,
): string | undefined {
  const vessel = vessels.find(({ config }) => config.uuid === uuid);
  const grams = (weight: number) => amountText(weight, 'g', words.language, 1);
  return vessel && vesselLabel(vessel, grams).name;
}

function toolNames(
  values: DraftValues,
  sources: EquipmentSources,
): string | undefined {
  const names = toolsOf(values, sources)
    .filter(({ config }) =>
      values.method_of_preparation_tools.includes(config.uuid),
    )
    .map(({ name }) => name);
  return names.length > 0 ? names.join(', ') : undefined;
}

/**
 * The names of what is chosen in the fields of a brew, without that of what was deleted; the
 * beans have lines of their own, see brewBeanLines(). `at` is the time that somebody has set.
 */
export function equipmentNames(
  values: DraftValues,
  at: number | undefined,
  sources: EquipmentSources,
): Names {
  const { methods, waters, words } = sources;
  const names: Names = {
    method_of_preparation: storedOne(methods, values.method_of_preparation)
      ?.name,
    mill: millName(values, sources),
    water: waters.find(({ config }) => config.uuid === values.water)?.name,
    vessel: vesselName(values.vessel, sources),
    method_of_preparation_tool: toolNames(values, sources),
    set_custom_brew_time: at === undefined ? undefined : whenText(at, words),
  };
  return Object.fromEntries(
    Object.entries(names).filter(([, name]) => name !== undefined),
  );
}

/**
 * The fields for whose choice nobody has set anything up. What is in the archive counts for a
 * brew that is stored, as it can have been made with that.
 */
export function fieldsWithoutChoice(
  values: DraftValues,
  isStored: boolean,
  sources: EquipmentSources,
): ReadonlySet<BrewFieldKey> {
  const hasWater = hasChoosableWater([...sources.waters], isStored);
  const hasTools = toolsOf(values, sources).some(
    ({ archived }) => isStored || !archived,
  );
  return new Set<BrewFieldKey>([
    ...(hasWater ? [] : (['water'] as const)),
    ...(hasTools ? [] : (['method_of_preparation_tool'] as const)),
  ]);
}

/** The grinder that the grind size of a brew was set for, where the brew has another one. */
export function grinderOfGrind(
  draft: BrewDraft,
  { index, mills }: Pick<ChoiceSources, 'index' | 'mills'>,
): FieldViewFacts['grindFor'] {
  const openMill = (uuid: string) => openOne(mills, uuid);
  const other = otherGrinder(draft, { index, openMill });
  if (!other) {
    return undefined;
  }
  const name = millName(other, { mills });
  return {
    ...(name && { name }),
    scale: grindScaleOf(storedOne(mills, other.mill)),
  };
}
