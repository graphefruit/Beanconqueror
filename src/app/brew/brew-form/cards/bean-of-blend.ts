import type { BeanLine } from '../../../../stores/brews/bean-line-rules';
import type { FieldView } from '../../../../stores/brews/field-view';

/** One of several beans of a brew, with what is weighed of it. */
export interface BeanOfBlend extends BeanLine {
  /** Each is left out where the brew has no such field. */
  readonly dose?: FieldView;
  /** Before grinding. */
  readonly weight?: FieldView;
}
