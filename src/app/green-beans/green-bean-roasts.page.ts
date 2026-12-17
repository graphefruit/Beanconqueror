import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../classes/angular/close-when-gone';
import { HeaderComponent } from '../../components/header/header.component';
import { RoastRowsComponent } from '../../components/roast-rows/roast-rows.component';
import { IBean } from '../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { BeanStore, toLegacyBean } from '../../stores/beans/bean.store';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import { monthText } from '../../stores/core/value-text';
import { roastedFrom } from '../../stores/green-beans/green-bean-rules';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import {
  roastHistory,
  roastIndex,
  roastMonths,
} from '../../stores/roasts/roast-history-rules';
import { GREEN_BEANS_ROUTE } from './green-bean-detail.page';

/**
 * All roasts of a green bean, newest first by month, in the same rows as in
 * its details: a page in the stack of the profile tab, or a modal over list
 * and detail on a wide tablet. A row opens its roasted bean.
 */
@Component({
  selector: 'app-green-bean-roasts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    RoastRowsComponent,
    IonBackButton,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  styles: `
    ion-content {
      --background: var(--bq-surface-page);
    }

    .roasts {
      padding: var(--bq-space-1) var(--bq-gutter) var(--bq-space-4);
    }

    .lead {
      margin: 0 0 var(--bq-space-2);
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    section {
      margin-block-end: calc(var(--bq-space-2) + var(--bq-space-1) / 2);
      padding: calc(var(--bq-space-3) + var(--bq-space-1) / 2) var(--bq-space-4);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-border-card);
    }

    h2 {
      margin: 0;
      font-size: var(--bq-type-group);
      font-weight: 700;
      color: var(--bq-text-primary);
    }
  `,
  template: `
    <ion-header>
      <app-header singleLine [title]="'BEAN_TAB_LINKED_ROASTS' | translate">
        @if (inModal) {
          <ion-button
            header-slot="start"
            [attr.aria-label]="'CLOSE' | translate"
            (click)="leave()"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        } @else {
          <ion-back-button
            header-slot="start"
            icon="beanconqueror-chevron-back"
            [text]="'BACK' | translate"
            [defaultHref]="listRoute"
          />
        }
      </app-header>
    </ion-header>
    <ion-content>
      <div class="roasts">
        <p class="lead">{{ lead() }}</p>
        @for (month of months(); track month.at) {
          <section [attr.aria-labelledby]="'roast-month-' + $index">
            <h2 [id]="'roast-month-' + $index">{{ month.title }}</h2>
            <app-roast-rows [rows]="month.rows" (opened)="openBean($event)" />
          </section>
        }
      </div>
    </ion-content>
  `,
})
export class GreenBeanRoastsPage {
  private readonly greenBeans = inject(GreenBeanStore);
  private readonly beans = inject(BeanStore);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly navController = inject(NavController);
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly modalController = inject(ModalController);
  private readonly routeUuid =
    inject(ActivatedRoute, { optional: true })?.snapshot.paramMap.get('uuid') ??
    undefined;
  private readonly t = appText();
  private readonly language = appLanguage();

  public static readonly COMPONENT_ID = 'green-bean-roasts';

  /** The green bean in a modal; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly inModal = !!this.modal;
  protected readonly listRoute = GREEN_BEANS_ROUTE;

  private readonly greenBean = computed(() => {
    const uuid = this.uuid() ?? this.routeUuid;
    return this.greenBeans
      .entries()
      .find((entry) => entry.config.uuid === uuid);
  });
  private readonly history = computed(() => {
    const uuid = this.greenBean()?.config.uuid ?? '';
    const roasts =
      roastIndex(roastedFrom(this.beans.entries(), uuid)).byGreenBean.get(
        uuid,
      ) ?? [];
    return roastHistory(roasts, Infinity);
  });

  /** "Brasilien Santos · 40 Röstungen". */
  protected readonly lead = computed(() => {
    const total = this.history().total;
    const count = this.t(
      pluralKey('BEAN_PAGE_ROASTS', total, this.language()),
      {
        count: total,
      },
    );
    return [this.greenBean()?.name, count].filter((part) => !!part).join(' · ');
  });
  protected readonly months = computed(() => {
    this.language();
    return roastMonths(this.history().rows).map((month) => ({
      at: month.at,
      title:
        month.at === null ? this.t('ROAST_ROW_NO_DATE') : monthText(month.at),
      rows: month.rows,
    }));
  });

  public constructor() {
    addIcons({ closeOutline });
    closeWhenGone(this.greenBean, () => this.leave());
  }

  protected async openBean(bean: DeepReadonly<IBean>): Promise<void> {
    await this.uiBeanHelper.detailBean(toLegacyBean(bean));
  }

  protected async leave(): Promise<void> {
    if (this.modal) {
      await this.modalController.dismiss(
        undefined,
        'closed',
        GreenBeanRoastsPage.COMPONENT_ID,
      );
    } else {
      await this.navController.navigateBack(GREEN_BEANS_ROUTE);
    }
  }
}

export default GreenBeanRoastsPage;
