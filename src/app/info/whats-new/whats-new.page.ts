import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
} from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { WhatsNewListComponent } from '../../../popover/whats-new/whats-new-list.component';
import { WhatsNewNews } from '../../../popover/whats-new/whats-new-news';

/** Info & help › What's new: the news of every version up to the app's. */
@Component({
  selector: 'app-whats-new-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    WhatsNewListComponent,
    IonHeader,
    IonBackButton,
    IonContent,
  ],
  styles: `
    .column {
      margin-inline: auto;
      padding: var(--bq-space-2) var(--bq-gutter) var(--bq-space-6);
    }
  `,
  template: `
    <ion-header>
      <app-header singleLine [title]="'WHATS_NEW.TITLE' | translate">
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/profile/info"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <div class="column bq-measure">
        <app-whats-new-list [versions]="shown()" />
      </div>
    </ion-content>
  `,
})
export class WhatsNewPageComponent {
  private readonly whatsNews = inject(WhatsNewNews);
  private readonly versions = resource({
    loader: () => this.whatsNews.upToApp(),
  });
  protected readonly shown = computed(() => this.versions.value() ?? []);
}
