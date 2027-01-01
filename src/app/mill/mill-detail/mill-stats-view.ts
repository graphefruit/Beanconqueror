import { Injectable, signal } from '@angular/core';

/**
 * What was chosen and folded in the grind statistics, per grinder. A page that shows the form
 * in place of the detail provides it, so all is as it was once the form has closed; else it
 * goes with the statistics.
 */
@Injectable()
export class MillStatsView {
  /** The chosen preparation by the uuid of the grinder. */
  public readonly preparations = signal<ReadonlyMap<string, string>>(new Map());
  /** What was folded or opened by hand. */
  public readonly folds = signal<ReadonlyMap<string, boolean>>(new Map());
}
