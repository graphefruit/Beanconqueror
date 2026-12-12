import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonListHeader,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TranslatedText } from '../../../stores/delete-rules';
import { countKey } from '../../../stores/mills/mill-card-rules';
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
    TranslatePipe,
    SearchbarNameDirective,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonListHeader,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined, 'cancel')"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'MILL_MODEL_SHEET_TITLE' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          [placeholder]="'MILL_MODEL_SEARCH' | translate"
          [searchName]="'MILL_MODEL_SEARCH' | translate"
          (ionInput)="search($event)"
        />
      </ion-toolbar>
    </ion-header>
    <ion-content class="bq-page">
      <ion-radio-group [value]="value()" (keydown)="chooseByKey($event)">
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-radio
              [value]="other"
              justify="space-between"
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
          <ion-list class="bq-rows" inset>
            <ion-list-header>
              <h2>{{ group.maker }}</h2>
            </ion-list-header>
            @for (model of group.models; track model.id) {
              <ion-item>
                <ion-radio
                  [value]="model.id"
                  justify="space-between"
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
        } @empty {
          <p class="empty">
            {{ 'MILL_MODEL_NONE' | translate: { query: query() } }}
          </p>
        }
      </ion-radio-group>
    </ion-content>
  `,
  styles: `
    ion-radio::part(label) {
      white-space: normal;
    }

    .label,
    .hint {
      display: block;
    }

    .hint,
    .empty {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .empty {
      margin: var(--bq-space-4) var(--bq-content-gutter);
    }

    h2 {
      margin: 0;
      font-size: var(--bq-type-caption);
      font-weight: 600;
    }
  `,
})
export class MillModelSheetComponent {
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);

  /** The model of the grinder, '' for "Other grinder". */
  public readonly value = input<string>(OTHER_MODEL);

  protected readonly other = OTHER_MODEL;
  protected readonly query = signal('');
  private readonly language = this.translate.getCurrentLang() ?? 'en';
  private readonly matches = computed(() => modelMatches(this.query()));
  protected readonly groups = computed(() =>
    groups(this.matches(), this.language),
  );
  private readonly searchbar = viewChild.required(IonSearchbar);

  public constructor() {
    addIcons({ closeOutline });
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
    const radio = (event.target as HTMLElement | null)?.closest('ion-radio');
    if (radio && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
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
