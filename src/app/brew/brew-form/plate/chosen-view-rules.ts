import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import type { IMill } from '../../../../interfaces/mill/iMill';
import type { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import type {
  DraftChange,
  DraftField,
} from '../../../../stores/brews/brew-draft';
import { listPicture } from '../../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../../stores/core/read-only';
import { shownBurrName } from '../../../../stores/mills/burr-rules';
import { millIllustration } from '../../../../stores/mills/mill-card-rules';
import { MILL_MODELS } from '../../../../stores/mills/mill-models';
import { preparationPicture } from '../../../../stores/preparations/preparation-rules';
import type { ChosenView } from './chosen-view';

/** The method and the grinder of a brew as the plate shows them; undefined once deleted. */

/** The last choice was another one, and has brought this along. */
function isBroughtBy(
  field: DraftField,
  change: DraftChange | undefined,
): boolean {
  return (
    change !== undefined &&
    change.of !== field &&
    change.fields.some((changed) => changed.field === field)
  );
}

export function methodView(
  method: DeepReadonly<IPreparation> | undefined,
  change?: DraftChange,
): ChosenView {
  const type = method?.type ?? PREPARATION_TYPES.CUSTOM_PREPARATION;
  return {
    name: method?.name ?? '',
    picture: listPicture(preparationPicture(type), method ?? {}),
    fresh: isBroughtBy('method_of_preparation', change),
  };
}

export function millView(
  mill: DeepReadonly<IMill> | undefined,
  mill_burr: string | undefined,
  change?: DraftChange,
): ChosenView {
  const kind = MILL_MODELS.find((model) => model.id === mill?.model)?.kind;
  const detail = shownBurrName(mill, { mill_burr });
  return {
    name: mill?.name ?? '',
    ...(detail && { detail }),
    picture: listPicture({ icon: millIllustration(kind) }, mill ?? {}),
    fresh: isBroughtBy('mill', change),
  };
}
