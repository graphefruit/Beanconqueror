import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { languageTag } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  fieldsOverview,
  templateForLine,
} from '../../stores/preparations/fields-overview-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SectionTitleComponent } from '../settings/group/section-title.component';

/** "V60, Chemex and Kalita" in the app language; with commas where it has no list format. */
function namesText(names: readonly string[], language: string): string {
  try {
    return new Intl.ListFormat(languageTag(language), {
      type: 'conjunction',
    }).format(names);
  } catch {
    return names.join(', ');
  }
}

/**
 * Views of the brew card: the template, with whom it applies to, and every
 * current method, with its own fields or as the template and whether it has
 * a brew yet. A row opens the fields of the template or of the method at
 * the tab "Card": the template in this stack, a method in its dialog.
 */
@Component({
  selector: 'app-card-views-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    SectionTitleComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
  ],
  template: `
    <ion-header>
      <app-header singleLine [title]="'CARD_VIEWS_TITLE' | translate">
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/brews"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <p class="bq-lead">{{ 'CARD_VIEWS_INTRO' | translate }}</p>
      <app-section-title>{{
        'PREPARATION_LIST_TITLE' | translate
      }}</app-section-title>
      <ion-list class="bq-rows" inset>
        <ion-item
          button
          detail="true"
          [lines]="methods().length === 0 ? 'none' : 'full'"
          (click)="openTemplate()"
        >
          <ion-label class="ion-text-wrap">
            {{ 'FIELDS_TEMPLATE' | translate }}
            <!-- Counted from three methods on; screen readers hear every name. -->
            <p class="bq-state">
              <span aria-hidden="true">{{ template().line }}</span><span
                class="visually-hidden"
                >{{ template().all }}</span
              >
            </p>
          </ion-label>
        </ion-item>
        @for (method of methods(); track method.uuid; let last = $last) {
          <ion-item
            button
            detail="true"
            [lines]="last ? 'none' : 'full'"
            (click)="open(method.preparation)"
          >
            <ion-label class="ion-text-wrap">
              {{ method.preparation.name }}
              <p class="bq-state">{{ method.state }}</p>
            </ion-label>
          </ion-item>
        }
      </ion-list>
    </ion-content>
  `,
})
export class CardViewsPage {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly preparations = inject(PreparationStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly overview = computed(() =>
    fieldsOverview(this.preparations.entries(), this.language()),
  );

  /** "Applies to 3 methods"; screen readers hear every name. */
  protected readonly template = computed(() => {
    this.language();
    const names = this.overview().templateFor;
    const shown = templateForLine(names);
    const all =
      shown.kind === 'none'
        ? this.t('CARD_VIEWS_TEMPLATE_FOR_NONE')
        : this.t('CARD_VIEWS_TEMPLATE_FOR', {
            names: namesText(names, this.language()),
          });
    const line =
      shown.kind === 'count'
        ? this.t(
            pluralKey(
              'CARD_VIEWS_TEMPLATE_FOR_COUNT',
              shown.count,
              this.language(),
            ),
            { count: shown.count },
          )
        : all;
    return { line, all };
  });

  /** Each method with "Own fields" or "As the template", and "no brew yet". */
  protected readonly methods = computed(() => {
    this.language();
    const usage = this.usage.byPreparation();
    return this.overview().methods.map(({ uuid, preparation, fields }) => {
      const state = [
        this.t(fields ? 'CARD_VIEWS_OWN' : 'CARD_VIEWS_AS_TEMPLATE'),
        ...(usage.has(uuid) ? [] : [this.t('CARD_VIEWS_NO_BREW')]),
      ];
      return { uuid, preparation, state: state.join(' · ') };
    });
  });

  protected openTemplate(): void {
    void this.router.navigate(['template'], { relativeTo: this.route });
  }

  protected open(preparation: DeepReadonly<IPreparation>): void {
    void this.uiPreparationHelper.editCustomParameters(
      preparation,
      undefined,
      'card',
    );
  }
}

export default CardViewsPage;
