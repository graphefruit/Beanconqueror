import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import LINK_TRACKING from '../../../data/tracking/linkTracking';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { AppVersion, readAppVersion } from '../app-version';

/** About BeanConqueror: version, licence, the analytics id and thanks. */
@Component({
  selector: 'about',
  templateUrl: './about.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    RowLinkDirective,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    HeaderComponent,
    SectionTitleComponent,
  ],
})
export class AboutComponent implements OnInit {
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly settings = inject(SettingsStore).settings;

  protected readonly licences = '/home/profile/info/licences';
  /** Undefined while no version is known, as in the browser. */
  public readonly version = signal<AppVersion | undefined>(undefined);
  public readonly analyticsEnabled = computed(
    () => this.settings().matomo_analytics,
  );
  public readonly analyticsId = computed(
    () => this.settings().matomo_analytics_id,
  );

  constructor() {
    addIcons({ informationCircleOutline });
  }

  public async ngOnInit(): Promise<void> {
    this.version.set(await readAppVersion(this.platform, this.uiLog));
  }

  /** For a message to the support: version, build and system in one line. */
  public async copyVersion(app: AppVersion): Promise<void> {
    await this.uiHelper.copyToClipboard(
      `BeanConqueror ${app.version} (${app.build}) · ${app.system}`,
    );
  }

  public openContributors(): void {
    this.uiAnalytics.trackEvent(
      LINK_TRACKING.TITLE,
      LINK_TRACKING.ACTIONS.GITHUB,
    );
    this.uiHelper.openExternalWebpage(
      'https://github.com/graphefruit/Beanconqueror/graphs/contributors',
    );
  }
}
