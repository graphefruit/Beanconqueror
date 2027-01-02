import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';

import { IonInput } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { StepButtonsComponent } from '../../../components/ui/step-buttons/step-buttons.component';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  GrindStep,
  steppedGrind,
} from '../../../stores/brews/grind-step-rules';
import { grindText } from '../../../stores/core/value-text';
import {
  formatGrind,
  grindAt,
  grindSteps,
  shownGrind,
} from '../../../stores/mills/grind-scale';
import { announceStep } from '../../settings/group/open-choice';

/**
 * What a brew offers with the scale of a grinder: the number with a step finer and coarser,
 * or a field for words. To try out only; nothing of it is stored.
 */
@Component({
  selector: 'app-mill-grind-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonInput, StepButtonsComponent, TranslatePipe],
  styleUrl: './mill-grind-preview.component.scss',
  template: `
    <div
      class="preview"
      role="group"
      [attr.aria-label]="'MILL_FORM_PREVIEW_SCREEN_READER' | translate"
    >
      <span class="label" aria-hidden="true"
        >{{ 'MILL_SCALE_PREVIEW' | translate }}
        @if (scale().kind !== 'text') {
          <b>{{ 'BREW_DATA_GRIND_SIZE' | translate }}</b>
        }
      </span>
      @if (scale().kind === 'text') {
        <ion-input
          class="bq-field"
          [attr.aria-label]="'MILL_FORM_PREVIEW_SCREEN_READER' | translate"
          [placeholder]="'BREW_DATA_GRIND_SIZE' | translate"
        />
      } @else {
        <span class="grind">
          <span class="value" [style.min-width.ch]="room()">
            <span aria-hidden="true">{{ shown() }}</span>
            <span class="visually-hidden">{{ said(value()) }}</span>
          </span>
          <app-step-buttons
            [finer]="finer()"
            [coarser]="coarser()"
            (stepped)="step($event)"
          />
        </span>
      }
    </div>
  `,
})
export class MillGrindPreviewComponent {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly announce = announceStep();

  public readonly scale = input.required<IGrindScale>();

  /** It starts in the middle of the scale. */
  protected readonly value = linkedSignal(() =>
    this.at(Math.floor(grindSteps(this.scale()) / 2)),
  );
  protected readonly shown = computed(() => this.show(this.value()));
  /** The digits of the longest value, so that no step moves the keys; a comma takes half of one. */
  protected readonly room = computed(() => {
    const last = grindSteps(this.scale());
    return Math.max(
      ...[0, 1, last - 1, last].map((index) => {
        const text = this.show(this.at(index));
        return text.length - (text.match(/[.,]/g)?.length ?? 0) / 2;
      }),
    );
  });
  protected readonly finer = computed(() => this.sayStep(-1));
  protected readonly coarser = computed(() => this.sayStep(1));

  protected step(by: GrindStep): void {
    const next = steppedGrind(this.value(), this.scale(), by);
    if (next !== undefined) {
      this.value.set(next);
      this.announce(
        this.t('MILL_FORM_PREVIEW_VALUE_SCREEN_READER', {
          grindSize: this.said(next),
        }),
      );
    }
  }

  protected said(grind: string): string {
    return (
      grindText(grind, { grind_scale: this.scale() }, this.language(), this.t)
        ?.spoken ?? grind
    );
  }

  private at(index: number): string {
    return formatGrind(grindAt(index, this.scale()), this.scale());
  }

  private show(grind: string): string {
    return shownGrind(grind, this.scale(), this.language());
  }

  private sayStep(by: GrindStep): string | undefined {
    const next = steppedGrind(this.value(), this.scale(), by);
    return next === undefined ? undefined : this.said(next);
  }
}
