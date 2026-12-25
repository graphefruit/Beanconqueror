import type { FieldView } from '../../../../stores/brews/field-view';

/** What the plate shows of the grind size of a brew, as plain data. */
export interface GrindView {
  readonly size: FieldView;
  /** "Niche Zero · Mazzer 64"; '' without a grinder. */
  readonly grinder: string;
  /** What a step leads to, "13.5"; left out where there is none. */
  readonly finer?: string;
  readonly coarser?: string;
  /** Those of the last brews with this bean, the newest first. */
  readonly last: readonly LastGrind[];
  /** They are those of another bean, as nobody has brewed this one yet. */
  readonly isOfOtherBean: boolean;
}

export interface LastGrind {
  readonly text: string;
  /** As it is stored, for `Told`. */
  readonly stored: string;
}
