import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';

import { IonIcon, IonItem, IonList, IonToggle } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SentenceComponent } from '../../../../components/ui/sentence/sentence.component';
import {
  STEPPER_VALUE_KEY,
  StepperComponent,
} from '../../../../components/ui/stepper/stepper.component';
import { sentenceOf } from '../../../../interfaces/i18n/sentence';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import { numberText } from '../../../../stores/core/number-text';

/**
 * "Stop at weight" in the sheet of a machine that the app can stop: a switch, and below it the
 * weight with where that comes from, or what the shot does without one. Without a scale the
 * app stops nothing, so it says that in their place.
 */
@Component({
  selector: 'app-stop-at-weight',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonIcon,
    IonItem,
    IonList,
    IonToggle,
    SentenceComponent,
    StepperComponent,
    TranslatePipe,
  ],
  styleUrl: './stop-at-weight.component.scss',
  template: `
    @if (isWeighed()) {
      <ion-list class="bq-rows" inset>
        <ion-item lines="none">
          <ion-toggle
            justify="space-between"
            [checked]="isOn()"
            (ionChange)="turn($event.detail.checked)"
            >{{ 'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate }}</ion-toggle
          >
        </ion-item>
      </ion-list>
      @if (isOn()) {
        <div class="weight">
          <app-stepper
            big
            [label]="'PREPARATION_MACHINE_STOP_WEIGHT' | translate"
            [value]="grams()"
            [source]="source()"
            [min]="1"
            [max]="200"
            [step]="0.5"
            [fixedDecimals]="true"
            unit="g"
            [unitName]="'SETTINGS_STEPPER.UNIT_GRAMS' | translate"
            [language]="language()"
            (valueChange)="set($event ?? 0)"
            (announce)="say($event)"
          />
        </div>
      } @else {
        <p class="off">{{ off() }}</p>
      }
    } @else {
      <p class="note">
        <ion-icon aria-hidden="true" name="warning-outline" />
        <app-sentence [text]="needsScale()" />
      </p>
    }
  `,
})
export class StopAtWeightComponent {
  /** 0 while it is off. */
  public readonly grams = input.required<number>();
  /** Where they come from: "Per bean · P1". */
  public readonly source = input('');
  /** What the shot does while it is off, as a whole sentence. */
  public readonly off = input.required<string>();
  public readonly isWeighed = input.required<boolean>();
  /** The weight that somebody has set; 0 once it is switched off. */
  public readonly changed = output<number>();
  /** With which weight to begin knows only the brew. */
  public readonly switchedOn = output<void>();

  private readonly t = appText();
  private readonly announcer = inject(Announcer);
  protected readonly language = appLanguage();
  protected readonly isOn = computed(() => this.grams() > 0);
  protected readonly needsScale = computed(() =>
    sentenceOf(this.t, 'BREW_MACHINE.STOP_NEEDS_SCALE', {
      stop: { strong: this.t('PREPARATION_MACHINE_STOP_AT_WEIGHT') },
    }),
  );

  /** What the stepper has said by itself. */
  private own: number | undefined;

  constructor() {
    addIcons({ warningOutline });
    let before: number | undefined;
    effect(() => {
      const grams = this.grams();
      untracked(() => {
        if (before !== undefined && grams !== before && grams !== this.own) {
          this.say(this.spoken());
        }
      });
      this.own = undefined;
      before = grams;
    });
  }

  protected turn(isOn: boolean): void {
    if (isOn === this.isOn()) {
      return;
    }
    if (isOn) {
      this.switchedOn.emit();
    } else {
      this.changed.emit(0);
    }
  }

  protected set(grams: number): void {
    this.own = grams;
    this.changed.emit(grams);
  }

  protected say(text: string): void {
    this.announcer.announce(text, 'polite', STEPPER_VALUE_KEY);
  }

  private spoken(): string {
    if (!this.isOn()) {
      return this.off();
    }
    const grams = [
      this.t('PREPARATION_MACHINE_STOP_WEIGHT'),
      numberText(this.grams(), this.language(), { max: 1 }),
      this.t('SETTINGS_STEPPER.UNIT_GRAMS'),
    ].join(' ');
    return [grams, this.source().replaceAll(' · ', ', ')]
      .filter((text) => text !== '')
      .join(', ');
  }
}
