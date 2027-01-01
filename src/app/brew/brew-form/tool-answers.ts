import type { DraftField } from '../../../stores/brews/brew-draft';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';

/** What has come of a tap on the tool of a field. */
export interface ToolAnswer {
  readonly field: DraftField;
  /** Which of several beans, from 0 on. */
  readonly bean?: number;
  /** How many values this form has got from tools by now, so that the same one is another answer. */
  readonly taken?: number;
  /** What the scale shows in the place of a weight, "0 g", or "–" while it sends none. */
  readonly shows?: string;
}

/** Something to say of a field, for as long as that has the number of which it was said. */
export interface Remark {
  /** Undefined for a field with nothing in it. */
  readonly number: number | undefined;
  /** "Vessel 238 g subtracted". */
  readonly note?: string;
  /** What is wrong, in amber. */
  readonly hint?: string;
}

/** A field of the brew, or a weight of one of its beans. */
export type Remarked = BrewFieldKey | `${BrewFieldKey} ${number}`;

export type Remarks = Readonly<Partial<Record<Remarked, Remark>>>;

export function remarkedField(field: BrewFieldKey, bean?: number): Remarked {
  return bean === undefined ? field : `${field} ${bean}`;
}

export interface ToolAnswers {
  readonly last?: ToolAnswer;
  readonly remarks: Remarks;
  /** The refractometer was asked and has not answered yet. */
  readonly isReading: boolean;
}

const NO_ANSWER: Omit<ToolAnswer, 'field'> = {};
const NO_REMARK: Omit<Remark, 'number'> = {};

/** A field, or that of one of several beans, with what its tools have to say there now. */
export function withAnswers(
  view: FieldView,
  { last, remarks, isReading }: ToolAnswers,
  bean?: number,
): FieldView {
  const isIts = last?.field === view.key && last.bean === bean;
  const { taken, shows } = isIts ? last : NO_ANSWER;
  const remark = remarks[remarkedField(view.key, bean)];
  const isStillSo = remark !== undefined && remark.number === view.number;
  const { note, hint } = isStillSo ? remark : NO_REMARK;
  return {
    ...view,
    ...(taken && { taken }),
    ...(shows && { scaleShows: shows }),
    ...(note && { note }),
    ...(hint && { hint }),
    ...(isReading && view.tools.includes('refractometer') && { isReading }),
  };
}
