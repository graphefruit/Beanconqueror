import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { openChosen } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VesselChooserComponent } from '../vessel-chooser/vessel-chooser.component';
import { VesselWording } from '../vessel-wording';

/**
 * The field "Vessel" of the brew form (V5 T13): one row with the name over
 * the empty weight, read from the list, so an edit of the vessel shows at
 * once. A tap opens the vessel chooser; its choice is `vessel` ('' for
 * none), and the focus comes back to the field, whose name says the choice.
 */
@Component({
  selector: 'app-vessel-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styles: `
    :host {
      display: block;
      flex: 1;
      min-width: 0;
    }

    button {
      display: flex;
      align-items: center;
      gap: var(--bq-space-3);
      width: 100%;
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-2) 0;
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
    }

    .label,
    .weight {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .name {
      overflow-wrap: anywhere;
    }

    .none {
      color: var(--bq-text-secondary);
    }

    svg {
      flex: none;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: var(--bq-text-secondary);
      stroke-width: 2;
    }
  `,
  template: `
    <button
      #field
      type="button"
      aria-haspopup="dialog"
      [attr.aria-label]="said()"
      (click)="open()"
    >
      <span class="text">
        <span class="label">{{ 'BREW_DATA_VESSEL' | translate }}</span>
        <span class="name" [class.none]="!current()">{{ name() }}</span>
        @if (weight()) {
          <span class="weight">{{ weight() }}</span>
        }
      </span>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  `,
})
export class VesselFieldComponent {
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly vessels = inject(VesselStore).entries;
  private readonly words = inject(VesselWording);
  private readonly field =
    viewChild.required<ElementRef<HTMLButtonElement>>('field');

  /** The uuid of the vessel of the brew, '' for none. */
  public readonly vessel = model<string>('');
  /** The method of the brew, whose last vessels the chooser offers first. */
  public readonly preparationId = input<string>('');

  protected readonly current = computed(() =>
    this.vessels().find((vessel) => vessel.config.uuid === this.vessel()),
  );
  protected readonly name = computed(
    () => this.current()?.name ?? this.words.t('VESSEL.NONE'),
  );
  private readonly grams = computed(() => {
    const weight = Number(this.current()?.weight);
    return Number.isFinite(weight) && weight > 0 ? weight : 0;
  });
  protected readonly weight = computed(() =>
    this.grams() > 0 ? this.words.grams(this.grams()) : '',
  );
  /** "Vessel, Hario jug, 238 grams". */
  protected readonly said = computed(() =>
    [
      this.words.t('BREW_DATA_VESSEL'),
      this.name(),
      this.grams() > 0 ? this.words.gramsSaid(this.grams()) : '',
    ]
      .filter((part) => part !== '')
      .join(', '),
  );

  protected async open(): Promise<void> {
    const chosen = await openChosen<string>(
      this.modalController,
      this.tabletLayout.tablet(),
      VesselChooserComponent,
      { chosen: this.vessel(), preparationId: this.preparationId() },
    );
    if (chosen !== undefined) {
      this.vessel.set(chosen);
    }
    this.field().nativeElement.focus();
  }
}
