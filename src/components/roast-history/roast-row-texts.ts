import moment from 'moment';

import { AppText } from '../../interfaces/i18n/appText';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { dayText } from '../../stores/core/value-text';
import { DateFormats } from '../../stores/preparations/preparation-card-rules';
import {
  roastAmountText,
  RoastRow,
} from '../../stores/roasts/roast-history-rules';

/** Where a roast history is shown: at a green bean or at a machine. */
export type RoastHistoryAt = 'green' | 'machine';

/** A row of the roast history as shown and said. */
export interface RoastRowText {
  readonly key: string;
  /** At a machine, the green bean on a line of its own. */
  readonly title: string;
  /** The parts of the line, which wrap as a whole. */
  readonly parts: readonly string[];
  /** The first part that is quieter: the portions and the machine after the weights. */
  readonly quietFrom: number;
  readonly said: string;
}

/** What the texts of a row depend on besides the row. */
export interface RoastRowWords {
  readonly t: AppText;
  readonly language: string;
  readonly formats: DateFormats;
  readonly now: moment.Moment;
  readonly greenBeanName: (uuid: string) => string;
  readonly machineName: (uuid: string) => string;
}

/**
 * "12. Dez. · 250 g → 212 g · 15,2 % · Kaffelogic Nano 7": the date, the
 * weights, the loss, the portions of a frozen bag and, at a green bean, the
 * machine; at a machine the green bean stands above them. A screen reader
 * hears the weights and the loss in words.
 */
export function roastRowText(
  row: RoastRow,
  at: RoastHistoryAt,
  words: RoastRowWords,
): RoastRowText {
  const { t, language } = words;
  const day = dayText(moment(row.date).unix(), words.formats, words.now);
  const grams = (value: number) => numberText(value, language, { max: 0 });
  const loss =
    row.loss === null ? '' : numberText(row.loss, language, { min: 1, max: 1 });
  const portions = row.portions > 1 ? row.portions : 0;
  const portionsKey = (prefix: string) =>
    t(pluralKey(prefix, portions, language), { count: grams(portions) });
  const machine = at === 'green' ? words.machineName(row.machine) : '';
  // A green bean no longer stored leaves no title, never an empty one.
  const title = at === 'machine' ? words.greenBeanName(row.greenBean) : '';
  const lead = [
    day.shown,
    roastAmountText(row, language),
    loss ? `${loss}\u00a0%` : '',
  ].filter((part) => part !== '');
  const parts = [
    ...lead,
    ...[portions ? portionsKey('ROAST_ROW_PORTIONS') : '', machine].filter(
      (part) => part !== '',
    ),
  ];
  const said = [
    title,
    day.spoken,
    row.green === null
      ? t('ROAST_ROW_SAY_NO_GREEN')
      : t('ROAST_ROW_SAY_GREEN', { grams: grams(row.green) }),
    row.roasted === null
      ? t('ROAST_ROW_SAY_NO_ROASTED')
      : t('ROAST_ROW_SAY_ROASTED', { grams: grams(row.roasted) }),
    loss ? t('ROAST_ROW_SAY_LOSS', { percent: loss }) : '',
    machine,
    portions ? portionsKey('ROAST_ROW_SAY_PORTIONS') : '',
  ].filter((part) => part !== '');
  return {
    key: row.bean.config?.uuid ?? `${row.date}-${row.greenBean}`,
    title,
    parts,
    quietFrom: lead.length,
    said: said.join(', '),
  };
}
