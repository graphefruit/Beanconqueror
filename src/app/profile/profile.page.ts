import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  calculatorOutline,
  codeSlashOutline,
  contrastOutline,
  informationCircleOutline,
  logoDiscord,
  logoFacebook,
  logoInstagram,
  optionsOutline,
  saveOutline,
  shieldCheckmarkOutline,
  statsChartOutline,
  waterOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../classes/devices/types';
import { HeaderComponent } from '../../components/header/header.component';
import LINK_TRACKING from '../../data/tracking/linkTracking';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIExportImportHelper } from '../../services/uiExportImportHelper';
import { UIHelper } from '../../services/uiHelper';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import {
  appearanceState,
  backupState,
  baristaModeEntry,
  beansState,
  brewingState,
  countLine,
  devicesState,
  generalState,
  GROUP_ICONS,
  HUB_GROUPS,
  infoState,
  insightEntries,
  privacyState,
  roastingEntries,
  StateLine,
} from '../../stores/profile-hub-rules';
import {
  deviceTitle,
  knownOfKind,
} from '../../stores/settings/known-device-rules';
import {
  GROUP_LABEL_KEYS,
  settingEntry,
  SettingsGroup,
} from '../../stores/settings/settings-registry';
import { SettingsStore } from '../../stores/settings/settings.store';
import { WaterStore } from '../../stores/waters/water.store';
import { focusSetting } from '../settings/group/focus-setting';
import { SettingsGroupComponent } from '../settings/group/settings-group.component';
import { HubSearchComponent } from './hub-search/hub-search.component';

interface SocialLink {
  name: string;
  icon: string;
  url: string;
  trackingAction: string;
}

/** A settings group in the hub, with its state as a sentence. */
interface GroupRow {
  group: SettingsGroup;
  icon: string;
  title: string;
  state: StateLine;
}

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
 * Profile tab: the one place for everything that is not a tab of its own.
 * A search over all settings, the equipment, the insights and the eight
 * settings groups, each row with its state as a sentence. On a wide tablet
 * the chosen group shows beside the hub. The states are computed when the
 * hub shows, not at the start of the app.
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
    SearchbarNameDirective,
    IonHeader,
    IonContent,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    IonButton,
    IonSearchbar,
    HeaderComponent,
    HubSearchComponent,
    SettingsGroupComponent,
  ],
})
export class ProfilePage {
  private readonly settings = inject(SettingsStore).settings;
  private readonly preparationEntries = inject(PreparationStore).entries;
  private readonly millEntries = inject(MillStore).entries;
  private readonly waterEntries = inject(WaterStore).entries;
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly speechAvailable = inject(TextToSpeechService).available;
  private readonly exportImport = inject(UIExportImportHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiHelper = inject(UIHelper);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly devicesChanged = toSignal(this.bluetooth.attachOnEvent());
  /** Read again each time the hub shows (ionViewWillEnter). */
  private readonly backupAt = signal<number | undefined>(undefined);
  private readonly now = signal(Date.now());

  /** Hub and group side by side (TabletLayoutService.split). */
  public readonly split = inject(TabletLayoutService).split;
  /** The group shown beside the hub on a wide tablet. */
  public readonly selected = signal<SettingsGroup>(HUB_GROUPS[0]);
  public readonly selectedTitle = computed(
    () => GROUP_LABEL_KEYS[this.selected()],
  );

  public readonly query = signal('');
  public readonly searching = computed(() => this.query().trim() !== '');

  public readonly nickname = computed(
    () => this.settings().user?.nickname || undefined,
  );

  /** Water is an opt-in section; it is listed only once it is switched on in the settings. */
  public readonly waterSectionVisible = computed(
    () => this.settings().show_water_section,
  );
  public readonly roasting = computed(() => roastingEntries(this.settings()));
  /** Listed while an active Sanremo YOU preparation method exists. */
  public readonly baristaMode = computed(() =>
    baristaModeEntry(this.preparationEntries()),
  );
  public readonly insights = computed(() => insightEntries(this.settings()));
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

  private readonly scale = computed(() => {
    const settings = this.settings();
    this.devicesChanged();
    if (settings.scale_id === '') {
      return undefined;
    }
    const [inUse] = knownOfKind(
      settings.known_bluetooth_devices ?? [],
      BluetoothTypes.SCALE,
      settings,
    );
    return {
      title: deviceTitle(inUse),
      connected: this.bluetooth.getScale() !== undefined,
    };
  });

  public readonly groupRows = computed<GroupRow[]>(() => {
    const settings = this.settings();
    const states: Record<SettingsGroup, StateLine> = {
      geraete: devicesState(this.scale(), this.preparationEntries()),
      bruehen: brewingState(settings),
      bohnen: beansState(settings),
      daten: backupState(this.backupAt(), this.now()),
      allgemein: generalState(settings),
      darstellung: appearanceState(settings, this.speechAvailable),
      datenschutz: privacyState(settings),
      info: infoState(settings),
    };
    return HUB_GROUPS.map((group) => ({
      group,
      icon: GROUP_ICONS[group],
      title: GROUP_LABEL_KEYS[group],
      state: states[group],
    }));
  });

  constructor() {
    addIcons({
      bluetoothOutline,
      calculatorOutline,
      codeSlashOutline,
      contrastOutline,
      informationCircleOutline,
      logoDiscord,
      logoFacebook,
      logoInstagram,
      optionsOutline,
      saveOutline,
      shieldCheckmarkOutline,
      statsChartOutline,
      waterOutline,
    });
  }

  public async ionViewWillEnter(): Promise<void> {
    this.now.set(Date.now());
    this.backupAt.set(await this.exportImport.lastAutomaticBackupAt());
  }

  public search(value: string | null | undefined): void {
    this.query.set(value ?? '');
  }

  /** On a wide tablet: shows `group` beside the hub. */
  public select(group: SettingsGroup): void {
    this.selected.set(group);
  }

  /**
   * Opens the control of setting `id` in its group: beside the hub on a wide
   * tablet, else as the group's page, where focus goes to it.
   */
  public async openSetting(id: string): Promise<void> {
    const entry = settingEntry(id);
    if (entry === undefined) {
      return;
    }
    if (!this.split()) {
      await this.router.navigate(['/home/profile/settings', entry.group], {
        queryParams: { focus: id },
      });
      return;
    }
    this.selected.set(entry.group);
    const pane = this.host.nativeElement.querySelector('.group-pane');
    if (pane) {
      await focusSetting(pane, id);
    }
  }

  public openSocialLink(link: SocialLink) {
    this.uiAnalytics.trackEvent(LINK_TRACKING.TITLE, link.trackingAction);
    this.uiHelper.openExternalWebpage(link.url);
  }
}

export default ProfilePage;
