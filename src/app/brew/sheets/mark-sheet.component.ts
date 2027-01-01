import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type Signal,
} from '@angular/core';

import { IonContent, IonFooter } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKeysComponent,
  type SheetKey,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import type { StepperNotation } from '../../../components/ui/stepper/stepper-rules';
import {
  STEPPER_VALUE_KEY,
  StepperComponent,
} from '../../../components/ui/stepper/stepper.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';

/** A mark of the brew that runs, and what can be done with it: each change counts at once. */
export interface MarkControls {
  /** "First drip". */
  readonly name: string;
  /** Milliseconds after the start. */
  readonly at: Signal<number>;
  /** How long the brew has run by now: no mark lies later. */
  readonly latest: Signal<number>;
  readonly notation: StepperNotation;
  /** The time that was measured, where the mark is another one by now. */
  readonly measured: Signal<string | undefined>;
  readonly set: (milliseconds: number) => void;
  readonly setNow: () => void;
  readonly takeMeasured: () => void;
}

/** Puts a mark of a brew right that was taken a moment too early or too late. */
@Component({
  selector: 'app-mark-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    StepperComponent,
    TranslatePipe,
  ],
  styleUrl: './mark-sheet.component.scss',
  template: `
    <app-sheet-head [title]="controls().name" (closed)="close($event)" />
    <ion-content>
      <app-sheet-edge />
      <app-stepper
        big
        enterKeyHint="done"
        [label]="'LIVE.AFTER_START' | translate"
        [said]="controls().name"
        [value]="controls().at()"
        [notation]="controls().notation"
        [step]="1000"
        [min]="0"
        [max]="controls().latest()"
        (valueChange)="controls().set($event ?? 0)"
        (announce)="say($event)"
      />
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-sheet-keys [keys]="keys()" (pressed)="press($event)" />
    </ion-footer>
  `,
})
export class MarkSheetComponent {
  private readonly announcer = inject(Announcer);
  private readonly text = appText();

  public readonly controls = input.required<MarkControls>();

  protected readonly keys = computed<SheetKey<'measured' | 'now'>[]>(() => {
    const time = this.controls().measured();
    return [
      ...(time !== undefined
        ? [
            {
              press: 'measured' as const,
              text: this.text('LIVE.BACK_TO', { time }),
            },
          ]
        : []),
      { press: 'now', text: this.text('LIVE.SET_NOW') },
    ];
  });

  protected press(key: 'measured' | 'now'): void {
    const { name, at, notation, setNow, takeMeasured } = this.controls();
    (key === 'now' ? setNow : takeMeasured)();
    this.say(`${name} ${notation.say(at())}`);
  }

  protected say(change: string): void {
    this.announcer.announce(change, 'polite', STEPPER_VALUE_KEY);
  }

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }
}
