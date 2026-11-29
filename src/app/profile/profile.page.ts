import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  appsOutline,
  calculatorOutline,
  codeSlashOutline,
  informationCircleOutline,
  logoDiscord,
  logoFacebook,
  logoInstagram,
  settingsOutline,
  statsChartOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import LINK_TRACKING from '../../data/tracking/linkTracking';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIHelper } from '../../services/uiHelper';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import {
  baristaModeEntry,
  countLine,
  HubEntry,
  hubSections,
} from '../../stores/profile-hub-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { WaterStore } from '../../stores/waters/water.store';

interface SocialLink {
  name: string;
  icon: string;
  url: string;
  trackingAction: string;
}

const APP_ENTRIES: HubEntry[] = [
  {
    link: '/home/profile/settings',
    icon: 'settings-outline',
    title: 'NAV_SETTINGS',
    description: 'PROFILE_SETTINGS_DESCRIPTION',
  },
  {
    link: '/home/profile/info',
    icon: 'information-circle-outline',
    title: 'PROFILE_INFO_SUPPORT',
    description: 'PROFILE_INFO_SUPPORT_DESCRIPTION',
  },
];

const SOCIAL_LINKS: SocialLink[] = [
  {
    name: 'Instagram',
    icon: 'logo-instagram',
    url: 'https://www.instagram.com/beanconqueror/',
    trackingAction: LINK_TRACKING.ACTIONS.INSTAGRAM,
  },
  {
    name: 'Facebook',
    icon: 'logo-facebook',
    url: 'https://www.facebook.com/Beanconqueror/',
    trackingAction: LINK_TRACKING.ACTIONS.FACEBOOK,
  },
  {
    name: 'GitHub',
    icon: 'code-slash-outline',
    url: 'https://github.com/graphefruit/Beanconqueror',
    trackingAction: LINK_TRACKING.ACTIONS.GITHUB,
  },
  {
    name: 'Discord',
    icon: 'logo-discord',
    url: 'https://discord.gg/vDzA5dZjG8',
    trackingAction: LINK_TRACKING.ACTIONS.DISCORD,
  },
];

/**
 * Profile tab: the hub for everything that is not a tab of its own. Equipment
 * (preparation methods, grinders, water, barista mode), the app's sections,
 * settings and info, and at the bottom the community links and the legal
 * pages. Optional sections are listed only while they are switched on.
 */
@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    IonButton,
    HeaderComponent,
  ],
})
export class ProfilePage {
  private readonly settings = inject(SettingsStore).settings;
  private readonly preparationEntries = inject(PreparationStore).entries;
  private readonly millEntries = inject(MillStore).entries;
  private readonly waterEntries = inject(WaterStore).entries;
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiHelper = inject(UIHelper);

  /** Water is an opt-in section; it is listed only once it is switched on in the settings. */
  public readonly waterSectionVisible = computed(
    () => this.settings().show_water_section,
  );

  /** Listed while an active Sanremo YOU preparation method exists. */
  public readonly baristaMode = computed(() =>
    baristaModeEntry(this.preparationEntries()),
  );

  public readonly sections = computed(() => hubSections(this.settings()));
  public readonly appEntries = APP_ENTRIES;
  public readonly socialLinks = SOCIAL_LINKS;

  /**
   * Active (not archived) entries per section, as shown in the entry. Without
   * an active preparation method or grinder the profile tab shows a dot; the
   * entry concerned says why.
   */
  public readonly preparations = computed(() =>
    countLine('PROFILE_PREPARATIONS', this.preparationEntries()),
  );
  public readonly mills = computed(() =>
    countLine('PROFILE_MILLS', this.millEntries()),
  );
  public readonly waters = computed(() =>
    countLine('PROFILE_WATERS', this.waterEntries()),
  );

  constructor() {
    addIcons({
      appsOutline,
      calculatorOutline,
      waterOutline,
      statsChartOutline,
      settingsOutline,
      informationCircleOutline,
      logoInstagram,
      logoFacebook,
      codeSlashOutline,
      logoDiscord,
    });
  }

  public openSocialLink(link: SocialLink) {
    this.uiAnalytics.trackEvent(LINK_TRACKING.TITLE, link.trackingAction);
    this.uiHelper.openExternalWebpage(link.url);
  }
}

export default ProfilePage;
