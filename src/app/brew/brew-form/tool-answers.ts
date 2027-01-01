import type { DraftField } from '../../../stores/brews/brew-draft';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';

/** What has come of a tap on the tool of a field. */
export interface ToolAnswer {
  readonly field: DraftField;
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

export type Remarks = Readonly<Partial<Record<BrewFieldKey, Remark>>>;

export interface ToolAnswers {
  readonly last?: ToolAnswer;
  readonly remarks: Remarks;
  /** The refractometer was asked and has not answered yet. */
  readonly isReading: boolean;
}

const NO_ANSWER: Omit<ToolAnswer, 'field'> = {};
const NO_REMARK: Omit<Remark, 'number'> = {};

/** A field with what its tools have to say there now. */
export function withAnswers(
  view: FieldView,
  { last, remarks, isReading }: ToolAnswers,
): FieldView {
  const { taken, shows } = last?.field === view.key ? last : NO_ANSWER;
  const remark = remarks[view.key];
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
