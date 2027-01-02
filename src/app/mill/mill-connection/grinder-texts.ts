import { GrinderReading } from '../../../classes/devices/grinderBluetoothDevice';
import { AppText } from '../../../interfaces/i18n/appText';
import { IMill } from '../../../interfaces/mill/iMill';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import {
  noteTarget,
  SyncNotes,
} from '../../../stores/mills/grinder-view-rules';
import {
  scaleSummary,
  speedSummary,
  takenModel,
} from '../../../stores/mills/mill-form-rules';
import { modelPreset } from '../../../stores/mills/mill-models';
import { hasAdjustableFeed } from '../../../stores/mills/mill-rules';
import type { NearbyTexts } from '../../equipment/nearby-devices.component';
import type { ReportRow } from '../../equipment/reported-values.component';
import { figureOf } from '../../preparation/machine/machine-texts';

type Mill = DeepReadonly<IMill>;

/** The words for the search for a grinder over Bluetooth. */
export const GRINDER_NEARBY_TEXTS: NearbyTexts = {
  searchHint: 'GRINDER.SEARCH_HINT',
  severalHint: 'GRINDER.SEVERAL_HINT',
  nothingTitle: 'GRINDER.NOTHING_TITLE',
  nothingItems: [
    'GRINDER.NOTHING_ON',
    'PREPARATION_MACHINE_ERROR_NOTHING_NEAR',
    'PREPARATION_MACHINE_ERROR_NOTHING_OTHER_APP',
  ],
  connecting: 'GRINDER.CONNECTING_TO',
  failed: { title: 'GRINDER.SILENT_TITLE', text: 'GRINDER.SILENT_TEXT' },
  silent: { title: 'GRINDER.SILENT_TITLE', text: 'GRINDER.SILENT_TEXT' },
  found: (count, language) => pluralKey('GRINDER.FOUND', count, language),
};

/**
 * What a grinder reports, a dash for what it does not. `notes` are the keys of
 * the lines below; some of them lead to where it can be changed.
 */
export function reportedRows(
  reading: GrinderReading,
  t: AppText,
  language: string,
  notes?: SyncNotes,
): ReportRow[] {
  const said = (
    value: number | undefined,
    heard: (text: string) => string,
  ): string =>
    value === undefined
      ? t('GRINDER.REPORTED_NOTHING_SCREEN_READER')
      : heard(numberText(value, language, { max: 0 }));
  const below = (field: keyof SyncNotes): Pick<ReportRow, 'hint' | 'target'> =>
    notes
      ? { hint: notes[field], target: noteTarget(field, notes[field]) }
      : {};
  return [
    {
      key: 'BREW_DATA_GRIND_SIZE',
      value: figureOf(reading.grind, 'µm', language),
      said: said(reading.grind, (grindSizeInMicrons) =>
        t('GRINDER.REPORTED_GRIND_SIZE_SCREEN_READER', { grindSizeInMicrons }),
      ),
      ...below('grind'),
    },
    {
      key: 'MILL_SPEED',
      value: figureOf(reading.speed, t('MILL_SPEED_UNIT'), language),
      said: said(reading.speed, (revolutionsPerMinute) =>
        t('GRINDER.REPORTED_SPEED_SCREEN_READER', { revolutionsPerMinute }),
      ),
      ...below('speed'),
    },
    {
      key: 'MILL_FEED',
      value: figureOf(reading.feed, '', language),
      said: said(reading.feed, (feed) => feed),
      ...below('feed'),
    },
  ];
}

/** A value of a grinder that its model changes. */
export interface ModelChange {
  readonly label: string;
  readonly before: string;
  readonly after: string;
  readonly said: string;
}

/** What changes at `mill` with model `id`, and nothing that stays as it is. */
export function modelChanges(
  mill: Mill,
  id: string,
  t: AppText,
  language: string,
): ModelChange[] {
  const taken = takenModel(mill, id);
  const scaleText = (one: Pick<Mill, 'grind_scale'>) => {
    // The speed stands below it, so its thousands are to read the same.
    const { key, params } = scaleSummary(grindScaleOf(one), language, true);
    return t(
      key === 'MILL_SCALE_SUMMARY_MICRON' ? 'GRINDER.MODEL_SCALE' : key,
      params,
    );
  };
  const onOff = (isOn: boolean) =>
    t(isOn ? 'MILL_DETAIL_ON' : 'MILL_DETAIL_OFF');
  const speeds = [mill, taken].map((one) => speedSummary(one, language));
  const change = (
    label: string,
    [before, after]: readonly string[],
    [previousValue, newValue]: readonly string[] = [before, after],
  ): ModelChange => ({
    label,
    before,
    after,
    said: t('GRINDER.MODEL_CHANGE_SCREEN_READER', { previousValue, newValue }),
  });
  return [
    change('MILL_MODEL', [
      modelPreset(mill.model)?.name ?? t('GRINDER.MODEL_NONE'),
      modelPreset(id)?.name ?? '',
    ]),
    change('MILL_SCALE', [scaleText(mill), scaleText(taken)]),
    change(
      'MILL_SPEED',
      speeds.map(({ key, params }) => t(key, params)),
      speeds.map(({ said, params }) => t(said, params)),
    ),
    // It has a place to be broken at in a narrow column.
    change('BREW_FIELD.MILL_FEED', [
      onOff(hasAdjustableFeed(mill)),
      onOff(hasAdjustableFeed(taken)),
    ]),
  ].filter(({ before, after }) => before !== after);
}
