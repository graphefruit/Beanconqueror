import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, openOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { appLanguage } from '../../services/i18n/app-language';
import { UIHelper } from '../../services/uiHelper';
import { pluralKey } from '../../stores/core/plural-key';
import { ALL_VERSIONS_URL, WhatsNewNews } from './whats-new-news';

/**
 * The news of the versions, newest first: each version a heading with a
 * button that opens or closes it, the newest open. The link to the website
 * with every version ends it. Used after an update and in Info & help.
 */
@Component({
  selector: 'app-whats-new-list',
  templateUrl: './whats-new-list.component.html',
  styleUrl: './whats-new-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
})
export class WhatsNewListComponent {
  private readonly whatsNews = inject(WhatsNewNews);
  private readonly uiHelper = inject(UIHelper);
  private readonly language = appLanguage();

  /** The versions to show, the newest first. */
  public readonly versions = input.required<readonly string[]>();

  /** Versions opened or closed by hand; the newest is open until then. */
  private readonly toggled = signal<ReadonlySet<string>>(new Set());

  protected readonly url = ALL_VERSIONS_URL;

  protected readonly items = computed(() => {
    const language = this.language();
    const toggled = this.toggled();
    return this.versions().map((version, index) => {
      const news = this.whatsNews.news(version);
      return {
        ...news,
        id: `whats-new-${version.replace(/\./g, '-')}`,
        open: (index === 0) !== toggled.has(version),
        countKey: pluralKey('WHATS_NEW.TOPICS', news.topics.length, language),
      };
    });
  });

  public constructor() {
    addIcons({ chevronDownOutline, openOutline });
  }

  protected toggle(version: string): void {
    this.toggled.update((toggled) => {
      const next = new Set(toggled);
      if (!next.delete(version)) {
        next.add(version);
      }
      return next;
    });
  }

  protected openAll(event: Event): void {
    event.preventDefault();
    this.uiHelper.openExternalWebpage(this.url);
  }
}
