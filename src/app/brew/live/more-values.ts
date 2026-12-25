import type { BrewReading } from '../../../brew-session/brew-session';
import type { MeasureSources } from '../../../brew-session/rules/measure-sources';
import type { AppText } from '../../../interfaces/i18n/appText';
import {
  liveValueName,
  liveValueText,
  type LivePlateValue,
  type LiveValueFacts,
} from '../../../stores/brews/live-view-rules';
import { NO_VALUE } from '../../../stores/core/number-text';
import type { MoreValue } from '../brew-flow/live-view-sheet.component';

/** The values that the plate of a brew leaves out, `LivePlate.more`, as text for this moment. */
export function moreValues(
  values: readonly LivePlateValue[],
  reading: BrewReading,
  {
    sources,
    text,
    ...facts
  }: LiveValueFacts & {
    readonly sources: MeasureSources;
    readonly text: AppText;
  },
): MoreValue[] {
  return values.map((value) => {
    const { label, unit } = liveValueName(value, sources);
    const shown = liveValueText(value, reading, facts);
    return {
      name: text(label),
      text: shown,
      unit: shown === NO_VALUE ? '' : unit,
    };
  });
}
