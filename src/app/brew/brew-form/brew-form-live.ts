import { computed, inject, Injectable } from '@angular/core';

import { keptView } from '../../../classes/angular/kept-view';
import {
  readingCells,
  sourceNames,
} from '../../../stores/brews/device-line-rules';
import { deviceWarnings } from '../../../stores/brews/device-warning-rules';
import {
  chartSuppliers,
  gramsOfShot,
} from '../../../stores/brews/live-view-rules';
import { livePartsOf } from '../live/live-parts';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormChart } from './brew-form-chart';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { LiveLayer } from './live-layer';

/**
 * What the live view of the form is given beside its chart. It follows the brew while the parts
 * of the form stand still below it, and stands still itself while it rests.
 */
@Injectable()
export class BrewFormLive {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly devices = inject(BrewFormDevices);
  private readonly chart = inject(BrewFormChart);
  private readonly layer = inject(LiveLayer);
  private readonly settings = inject(BrewFormSources).settings;

  /** Says which lines the chart begins with, and where its axes do. */
  public readonly method = this.facts.method;

  public readonly names = this.shown(() =>
    sourceNames(readingCells(this.devices.facts(), this.devices.words())),
  );
  public readonly warnings = this.shown(() =>
    deviceWarnings(this.devices.facts(), this.devices.words()),
  );
  public readonly result = this.shown(() =>
    this.session.state().phase === 'done'
      ? gramsOfShot(this.brew.shown(), this.session.sources().kind)
      : undefined,
  );
  /** Somebody has put the numbers away, for this brew and those to come. */
  public readonly graphOnly = computed(
    () => this.settings().maximize_hide_value_cards_on_maximize_screen === true,
  );
  public readonly parts = this.shown(() =>
    livePartsOf({
      suppliers: chartSuppliers(
        this.session.state().phase,
        this.session.sources(),
      ),
      hasCurve: this.session.hasData() || this.chart.reference() !== null,
      importsCurve: this.devices.importsCurve(),
      graphOnly: this.graphOnly(),
    }),
  );

  private shown<T>(build: () => T) {
    return keptView(build, () => this.layer.rests());
  }
}
