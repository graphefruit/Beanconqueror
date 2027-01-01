import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonContent,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  CHOSEN_ROLE,
  radioChosenByKey,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { openAtChosen } from '../../../components/ui/sheet/open-at-chosen';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { Announcer } from '../../../services/a11y/announcer.service';
import { countKey } from '../../../stores/core/count-key';
import { TranslatedText } from '../../../stores/delete-rules';
import { scaleSummary } from '../../../stores/mills/mill-form-rules';
import { MillModel, modelMatches } from '../../../stores/mills/mill-models';

interface ModelRow {
  readonly id: string;
  readonly name: string;
  readonly scale: TranslatedText;
}

interface MakerGroup {
  readonly maker: string;
  readonly models: readonly ModelRow[];
}

/** Value of "Other grinder": no model, the scale is chosen in the form. */
export const OTHER_MODEL = '';

function groups(models: readonly MillModel[], language: string): MakerGroup[] {
  const byMaker = new Map<string, ModelRow[]>();
  for (const model of models) {
    const rows = byMaker.get(model.maker) ?? [];
    rows.push({
      id: model.id,
      name: model.name,
      scale: scaleSummary(model.scale, language),
    });
    byMaker.set(model.maker, rows);
  }
  return [...byMaker].map(([maker, rows]) => ({ maker, models: rows }));
}

/**
 * "Choose model": a search field with the focus, "Other grinder"
 * always on top, then the models by maker with their scale below the name.
 * Choosing closes the sheet with the model id (role `choose`); "Other
 * grinder" is ''. The number of matches is said politely. Model names are
 * proper names and never translated.
 */
@Component({
  selector: 'app-mill-model-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SheetHeadComponent,
    SheetEdgeComponent,
    TranslatePipe,
    SearchbarNameDirective,
    IonContent,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
  ],
  template: `
    <app-sheet-head
      [title]="'MILL_MODEL_SHEET_TITLE' | translate"
      (closed)="close($event, undefined, 'cancel')"
    />
    <ion-searchbar
      class="bq-search"
      [placeholder]="'MILL_MODEL_SEARCH' | translate"
      [searchName]="'MILL_MODEL_SEARCH' | translate"
      (ionInput)="search($event)"
    />
    <ion-content class="bq-page">
      <app-sheet-edge />
      <ion-radio-group [value]="value()" (keydown)="chooseByKey($event)">
        <ion-list class="bq-rows bq-choice bq-choice-rows" inset>
          <ion-item lines="none">
            <ion-radio
              [value]="other"
              justify="start"
              labelPlacement="end"
              (click)="choose($event, other)"
            >
              <span class="label">{{
                'MILL_MODEL_OTHER_GRINDER' | translate
              }}</span>
              <span class="hint">{{
                'MILL_MODEL_OTHER_HINT' | translate
              }}</span>
            </ion-radio>
          </ion-item>
        </ion-list>
        @for (group of groups(); track group.maker) {
          <h2 class="bq-section-title maker" [id]="headIds + $index">
            {{ group.maker }}
          </h2>
          <div role="group" [attr.aria-labelledby]="headIds + $index">
            <ion-list class="bq-rows bq-choice bq-choice-rows" inset>
              @for (model of group.models; track model.id) {
                <ion-item lines="none">
                  <ion-radio
                    [value]="model.id"
                    justify="start"
                    labelPlacement="end"
                    (click)="choose($event, model.id)"
                  >
                    <span class="label">{{ model.name }}</span>
                    <span class="hint">{{
                      model.scale.key | translate: model.scale.params
                    }}</span>
                  </ion-radio>
                </ion-item>
              }
            </ion-list>
          </div>
        } @empty {
          <p class="empty">
            {{ 'MILL_MODEL_NONE' | translate: { query: query() } }}
          </p>
        }
      </ion-radio-group>
    </ion-content>
  `,
  styles: `
    /* A line ends the group before it, as wide as the lines between the rows. */
    .maker {
      margin-inline: calc(var(--bq-gutter) - var(--bq-space-1) * 2.5);
      padding-inline: calc(var(--bq-space-1) * 2.5);
      border-block-start: 1px solid var(--bq-border-subtle);
    }

    .empty {
      margin: var(--bq-space-4) var(--bq-gutter);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class MillModelSheetComponent {
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);

  /** The model of the grinder, '' for "Other grinder". */
  public readonly value = input<string>(OTHER_MODEL);

  protected readonly other = OTHER_MODEL;
  protected readonly headIds = 'mill-model-maker-';
  protected readonly query = signal('');
  private readonly language = this.translate.getCurrentLang() ?? 'en';
  private readonly matches = computed(() => modelMatches(this.query()));
  protected readonly groups = computed(() =>
    groups(this.matches(), this.language),
  );
  private readonly searchbar = viewChild.required(IonSearchbar);

  private readonly content = viewChild(IonContent, {
    read: ElementRef<HTMLIonContentElement>,
  });

  public constructor() {
    openAtChosen(this.content, () => this.value());
  }

  /** Ionic calls it once the sheet is shown: the search takes the focus. */
  public ionViewDidEnter(): void {
    void this.searchbar().setFocus();
  }

  protected search(event: CustomEvent<{ value?: string | null }>): void {
    this.query.set(event.detail.value ?? '');
    const found = countKey(
      'MILL_MODEL_FOUND',
      this.matches().length,
      this.language,
    );
    this.announcer.announce(
      this.translate.instant(found.key, found.params) as string,
      'polite',
      'mill-model-count',
    );
  }

  /**
   * A tap chooses, the chosen model too, which does not change the group;
   * arrow keys only move the check, Enter and Space choose below.
   */
  protected choose(event: Event, value: string): void {
    void this.close(event.target, value, CHOSEN_ROLE);
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      void this.close(radio, radio.value as string, CHOSEN_ROLE);
    }
  }

  protected async close(
    from: EventTarget | null,
    value: string | undefined,
    role: string,
  ): Promise<void> {
    await (from as HTMLElement | null)
      ?.closest('ion-modal')
      ?.dismiss(value, role);
  }
}
