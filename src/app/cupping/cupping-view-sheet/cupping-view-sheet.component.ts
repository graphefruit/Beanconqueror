import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { CuppingNetComponent } from '../../../components/ui/cupping-net/cupping-net.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import { ICupping } from '../../../interfaces/cupping/iCupping';
import { appLanguage } from '../../../services/i18n/app-language';
import { numberText } from '../../../stores/core/number-text';
import {
  CUPPING_FEATURES,
  cuppingRated,
  cuppingSetCount,
  cuppingWork,
  CuppingWork,
  cuppingWorkScore,
} from '../../../stores/cupping/cupping-rules';

/** How the sheet closed: "edit" asks to open the cupping page. */
export type CuppingViewRole = 'edit' | 'cancel';

/**
 * The cupping of a brew or bean to read: the score, the net with the names
 * of its axes and every value as text. From the details it ends in "Edit"
 * (the page opens then); from the page it is the diagram only. A feature
 * not set reads "–"; the area of the net stands only for a full sheet.
 */
@Component({
  selector: 'app-cupping-view-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    IonFooter,
    IonButton,
    SheetEdgeComponent,
    SheetHeadComponent,
    CuppingNetComponent,
  ],
  styles: `
    .score {
      margin: 0 0 var(--bq-space-2);
      font-size: var(--bq-type-body);
      color: var(--bq-text-secondary);

      b {
        font-size: var(--bq-type-value-large);
        color: var(--bq-text-primary);
        font-variant-numeric: tabular-nums;
      }
    }

    .part {
      margin: 0 0 var(--bq-space-2);
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    app-cupping-net {
      max-width: 360px;
      margin: 0 auto var(--bq-space-4);
    }

    dl {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--bq-space-1) var(--bq-space-4);
      margin: 0;
      font-size: var(--bq-type-body);
    }

    dt {
      color: var(--bq-text-secondary);
    }

    dd {
      margin: 0;
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    /* "Edit" stays in a fixed foot: a pill of 48. */
    ion-footer {
      padding: var(--bq-space-2) var(--bq-gutter) var(--bq-space-4);
    }

    .edit {
      --border-radius: var(--bq-radius-pill);
      min-height: 48px;
      margin: 0;
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  template: `
    <app-sheet-head
      [title]="
        (chartOnly() ? 'BREW_DETAIL_CUPPING_CHART' : 'CUPPING_BREW') | translate
      "
      (closed)="close($event, 'cancel')"
    />
    <ion-content class="ion-padding">
      <app-sheet-edge />
      @if (!chartOnly()) {
        <p class="score">
          @if (rated()) {
            <b>{{ score() }}</b> {{ 'CUPPING.OF_MAX' | translate }}
          } @else {
            {{ 'CUPPING.NO_FEATURES' | translate }}
          }
        </p>
      }
      @if (setCount() < 10) {
        <p class="part">
          {{ 'CUPPING.FEATURES_SET' | translate: { count: setCount() } }}
        </p>
      }
      <app-cupping-net [values]="netValues()" [labels]="labels()" />
      <dl>
        @for (row of rows(); track row.key) {
          <dt>{{ row.label }}</dt>
          <dd>
            @if (row.value === null) {
              <span aria-hidden="true">–</span
              ><span class="visually-hidden">{{
                'A11Y.STEPPER_UNSET' | translate
              }}</span>
            } @else {
              {{ row.value }}
            }
          </dd>
        }
      </dl>
    </ion-content>
    @if (!chartOnly()) {
      <ion-footer class="ion-no-border">
        <ion-button
          class="bq-primary edit"
          color="accent"
          expand="block"
          shape="round"
          (click)="close($event.target, 'edit')"
        >
          {{ 'EDIT' | translate }}
        </ion-button>
      </ion-footer>
    }
  `,
})
export class CuppingViewSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly language = appLanguage();

  public readonly work = input.required<CuppingWork>();
  /** Only the diagram, without score and "Edit", as the page opens it. */
  public readonly chartOnly = input(false);

  protected readonly rated = computed(() => cuppingRated(this.work()));
  protected readonly setCount = computed(() => cuppingSetCount(this.work()));
  protected readonly score = computed(() =>
    this.number(cuppingWorkScore(this.work())),
  );
  protected readonly netValues = computed(() =>
    CUPPING_FEATURES.map((key) => this.work()[key]),
  );
  protected readonly labels = computed(() =>
    CUPPING_FEATURES.map(
      (key) =>
        this.translate.instant(`CUPPING_SCORE_${key.toUpperCase()}`) as string,
    ),
  );
  protected readonly rows = computed(() => {
    const work = this.work();
    return [...CUPPING_FEATURES, 'cuppers_correction' as const].map((key) => ({
      key,
      label: this.translate.instant(
        `CUPPING_SCORE_${key.toUpperCase()}`,
      ) as string,
      value: work[key] === null ? null : this.number(work[key]),
    }));
  });

  private number(value: number): string {
    return numberText(value, this.language(), { min: 1, max: 1 });
  }

  /**
   * From the details: a cupping is shown to read, and "Edit" goes on to
   * `edit`; an entry not cupped yet goes to `edit` at once.
   */
  public static async showOrEdit(
    modalController: ModalController,
    tablet: boolean,
    cupping: Partial<ICupping> | undefined,
    edit: () => Promise<void>,
  ): Promise<void> {
    const work = cuppingWork(cupping);
    if (cuppingRated(work)) {
      const { role } = await openSheet<undefined>(modalController, {
        component: CuppingViewSheetComponent,
        props: { work },
        tablet,
      });
      if ((role as CuppingViewRole | undefined) !== 'edit') {
        return;
      }
    }
    await edit();
  }

  protected close(from: EventTarget | null, role: CuppingViewRole): void {
    void closeSheet(from, undefined, role);
  }
}
