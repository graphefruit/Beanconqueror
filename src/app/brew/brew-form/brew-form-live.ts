import {
  computed,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';

import { keptView } from '../../../classes/angular/kept-view';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  readingCells,
  sourceNames,
} from '../../../stores/brews/device-line-rules';
import { deviceWarnings } from '../../../stores/brews/device-warning-rules';
import {
  chartSuppliers,
  gramsOfShot,
  livePlate,
} from '../../../stores/brews/live-view-rules';
import { SettingsEditor } from '../../settings/settings-editor';
import type { LiveCamera } from '../brew-flow/live-camera';
import { livePartsOf } from '../live/live-parts';
import { moreValues } from '../live/more-values';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormChart } from './brew-form-chart';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { LiveLayer } from './live-layer';

/**
 * What the live view of the form is given beside its chart, and what can be set in it. It follows
 * the brew while the parts of the form stand still below it, and stands still itself while it
 * rests.
 */
@Injectable()
export class BrewFormLive {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly devices = inject(BrewFormDevices);
  private readonly chart = inject(BrewFormChart);
  private readonly layer = inject(LiveLayer);
  private readonly announcer = inject(Announcer);
  private readonly settings = new SettingsEditor();
  private readonly text = appText();
  private readonly language = appLanguage();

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

  /** How many of the smaller values find room, as the live view finds out. */
  public readonly room = signal<number | undefined>(undefined);
  public readonly layout = this.shown(() =>
    livePlate(this.session.sources(), {
      phase: this.session.state().phase,
      target: this.chart.target(),
      dose: this.chart.dose(),
      firstDrip: this.firstDrip(),
      result: this.result(),
      room: this.room(),
    }),
  );
  private readonly looks = signal(0);
  /** What finds none, for the sheet "View": worked out each second while somebody has that open. */
  public readonly more = computed(() => {
    this.session.clock.seconds();
    this.looks();
    return moreValues(this.layout().more, this.session.readings.latest(), {
      sources: this.session.sources(),
      text: this.text,
      language: this.language(),
      dose: this.chart.dose(),
      firstDrip: this.firstDrip(),
    });
  });

  /** Works `more` out anew where no clock does. */
  public lookAgain(): void {
    this.looks.update((count) => count + 1);
  }

  /** Somebody has put the numbers away, for this brew and those to come. */
  public readonly graphOnly = computed(
    () =>
      this.settings.settings().maximize_hide_value_cards_on_maximize_screen ===
      true,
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

  /** Beside the chart, once somebody has opened the sheet that offers it. */
  public readonly camera = signal<LiveCamera | undefined>(undefined);

  constructor() {
    effect(() => {
      // The clock alone has neither a place for it nor the key that leads to it.
      if (!this.layer.isOpen() || this.parts() === 'clock') {
        void untracked(this.camera)?.stop();
      }
    });
  }

  public setGraphOnly(isOnly: boolean): void {
    void this.settings.change({
      maximize_hide_value_cards_on_maximize_screen: isOnly,
    });
  }

  /** With a tap on the chart, which says nothing of it itself. */
  public toggleGraphOnly(): void {
    const isOnly = !this.graphOnly();
    this.setGraphOnly(isOnly);
    this.announcer.announce(
      this.text(isOnly ? 'LIVE.NUMBERS_AWAY' : 'LIVE.NUMBERS_BACK'),
    );
  }

  private firstDrip(): number | undefined {
    return this.brew.moments().firstDrip?.seconds;
  }

  private shown<T>(build: () => T) {
    return keptView(build, () => this.layer.rests());
  }
}
