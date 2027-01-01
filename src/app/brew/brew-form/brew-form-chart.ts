import { computed, inject, Injectable, signal } from '@angular/core';

import { keptView } from '../../../classes/angular/kept-view';
import { storedNumber } from '../../../classes/storedFields';
import { FlowSeriesBuffer } from '../../../components/brews/graph/flow-series-buffer';
import type { GraphCurve } from '../../../components/brews/graph/graph-curves';
import {
  liveMarks,
  withLineSwitched,
  type SwitchedLines,
} from '../../../components/brews/live/live-chart/live-chart-rules';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { brewTarget } from '../../../stores/brews/live-view-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormView } from './brew-form-view';

/** What the curves of the brew show, in the live view and in the card after the shot. */
@Injectable()
export class BrewFormChart {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly view = inject(BrewFormView);
  private readonly text = appText();
  private readonly language = appLanguage();

  /** What the session records into. */
  public readonly buffer = inject(FlowSeriesBuffer);
  /** The curve to brew against; its file is read once somebody has chosen it. */
  public readonly reference = computed<FlowSeriesBuffer | null>(() => null);

  /** The lines that somebody has switched on or off: all graphs of the brew show the same. */
  public readonly switched = signal<SwitchedLines>(new Map());
  /** The lines of the live view, as that tells them. */
  public readonly curves = signal<readonly GraphCurve[]>([]);

  public readonly marks = keptView(() =>
    liveMarks(
      this.session.sources(),
      { ...this.brew.moments(), stopsAt: this.session.stopsAt() },
      this.brew.style(),
      this.text,
      this.language(),
    ),
  );

  public readonly target = keptView(() =>
    brewTarget(this.session.sources(), {
      stopsAt: this.session.stopsAt(),
      // What is wanted, not what was poured by now.
      water: storedNumber(this.brew.entry().draft.values.brew_quantity) || 0,
    }),
  );

  /** Grams; undefined for a brew without a dose, which has no ratio. */
  public readonly dose = computed(() =>
    this.brew.fields().includes('grind_weight')
      ? storedNumber(this.brew.entry().draft.values.grind_weight)
      : undefined,
  );

  /** What stands over the live view: the program of the machine, else the method. */
  public readonly title = computed(
    () => this.view.machineNow().title ?? this.facts.method()?.name ?? '',
  );

  /** Shows the line `key` of `curves`, or hides it. */
  public toggleCurve(key: string): void {
    const curve = this.curves().find((one) => one.key === key);
    if (curve) {
      this.switched.update((lines) => withLineSwitched(lines, curve));
    }
  }
}
