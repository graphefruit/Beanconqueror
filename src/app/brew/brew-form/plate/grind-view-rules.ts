import type { FieldView } from '../../../../stores/brews/field-view';
import type { ChosenView } from './chosen-view';
import type { GrindView } from './grind-view';

/** What the grind size on the plate follows from. */
export interface GrindFacts {
  readonly size: FieldView;
  readonly mill?: ChosenView;
  /** What a step leads to, as it is stored. */
  readonly steps: { readonly finer?: string; readonly coarser?: string };
}

export function grindView({ size, mill, steps }: GrindFacts): GrindView {
  return {
    size,
    grinder: [mill?.name, mill?.detail].filter(Boolean).join(' · '),
    ...(steps.finer && { finer: steps.finer }),
    ...(steps.coarser && { coarser: steps.coarser }),
    last: [],
    isOfOtherBean: false,
  };
}
