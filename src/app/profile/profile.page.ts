import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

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
  bluetoothOutline,
  calculatorOutline,
  chevronBackOutline,
  codeSlashOutline,
  contrastOutline,
  informationCircleOutline,
  listOutline,
  logoDiscord,
  logoFacebook,
  logoInstagram,
  optionsOutline,
  saveOutline,
  shieldCheckmarkOutline,
  statsChartOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { headBelowBar } from '../../components/header/rolling-heads';
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../components/list-head/list-head.component';
import { largeTextOfApp } from '../../components/ui/cell-grid/large-text';
import { SplitViewComponent } from '../../components/ui/split-view/split-view.component';
import { StandingComponent } from '../../components/ui/standing/standing.component';
import { ThumbComponent } from '../../components/ui/thumb/thumb.component';
import LINK_TRACKING from '../../data/tracking/linkTracking';
import { PlainListDirective } from '../../directive/plain-list.directive';
import { RowLinkDirective } from '../../directive/row-link.directive';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIHelper } from '../../services/uiHelper';
import { AppClock } from '../../stores/core/app-clock';
import { DeviceState } from '../../stores/devices/device-state';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import {
  appearanceState,
  backupState,
  baristaModeEntry,
  beansState,
  brewingState,
  CountLine,
  countLine,
  devicesState,
  FIELDS,
  generalState,
  GROUP_ICONS,
  HUB_GROUPS,
  HubEntry,
  infoState,
  insightEntries,
  isSettingsGroup,
  privacyState,
  scaleConnection,
  StateLine,
  StatePart,
} from '../../stores/profile-hub-rules';
import { RoastingMachineStore } from '../../stores/roasting-machines/roasting-machine.store';
import { BackupCommands } from '../../stores/settings/backup-commands';
import { devicesOverview } from '../../stores/settings/device-rules';
import {
  GROUP_LABEL_KEYS,
  settingEntry,
  settingPath,
  SETTINGS_PATH,
  SettingsGroup,
} from '../../stores/settings/settings-registry';
import { shownEntry } from '../../stores/settings/settings-search';
import { SettingsStore } from '../../stores/settings/settings.store';
import { vesselsSectionShown } from '../../stores/vessels/vessel-rules';
import { VesselStore } from '../../stores/vessels/vessel.store';
import { WaterStore } from '../../stores/waters/water.store';
import { LogContentComponent } from '../info/log/log-content.component';
import {
  focusControl,
  focusSetting,
  whenShown,
} from '../settings/group/focus-setting';
import { saveInputOnPause } from '../settings/group/save-input-on-pause';
import { scrollLock } from '../settings/group/scroll-lock';
import { SectionCardComponent } from '../settings/group/section-card.component';
import { SettingsGroupComponent } from '../settings/group/settings-group.component';
import { DeviceContentComponent } from './devices/device-content.component';
import { DeviceHeadComponent } from './devices/device-head.component';
import {
  devicePageTitle,
  DEVICES_PATH,
  scaleSettingTarget,
} from './devices/devices';
import { HubSearchComponent } from './hub-search/hub-search.component';
import {
  PANE_PAGE_ATTRIBUTE,
  PanePage,
  panePageOf,
  ProfilePane,
} from './profile-pane';
import { SubordinateHeadingsDirective } from './subordinate-headings.directive';

interface SocialLink {
  name: string;
  icon: string;
  url: string;
  trackingAction: string;
}

/** An entry of the equipment: how many there are, or what it is for. */
interface EquipmentRow {
  link: string;
  icon: string;
  title: string;
  state: StatePart;
  /** There is none yet, and brewing needs one. */
  isMissing?: boolean;
}

/** A settings group in the hub, with its state as a sentence. */
interface GroupRow {
  group: SettingsGroup;
  icon: string;
  title: string;
  state: StateLine;
  /** Devices: a dot beside the state while a scale is set up, full while connected. */
  standing?: { on: boolean };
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
  styleUrls: ['../equipment/equipment-list.page.scss', './profile.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ProfilePane],
  // Hub and group side by side take the full width, not the reading column.
  host: { class: 'bq-page', '[class.bq-split-page]': 'split()' },
  imports: [
    SplitViewComponent,
    NgTemplateOutlet,
    RouterLink,
    PlainListDirective,
    RowLinkDirective,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonList,
    IonItem,
    IonIcon,
    IonLabel,
    IonButton,
    BarTitleComponent,
    HeaderComponent,
    HubSearchComponent,
    ListHeadComponent,
    SectionCardComponent,
    StandingComponent,
    ThumbComponent,
    SettingsGroupComponent,
    DeviceContentComponent,
    LogContentComponent,
    SubordinateHeadingsDirective,
  ],
})
export class ProfilePage {
  private readonly settings = inject(SettingsStore).settings;
  private readonly preparationEntries = inject(PreparationStore).entries;
  private readonly millEntries = inject(MillStore).entries;
  private readonly waterEntries = inject(WaterStore).entries;
  private readonly greenBeanEntries = inject(GreenBeanStore).entries;
  private readonly roastingMachineEntries =
    inject(RoastingMachineStore).entries;
  private readonly vesselEntries = inject(VesselStore).entries;
  private readonly deviceState = inject(DeviceState);
  private readonly speechAvailable = inject(TextToSpeechService).available;
  private readonly backup = inject(BackupCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiHelper = inject(UIHelper);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pane = inject(ProfilePane);

  /** The page just closed by "Back", until the pane has rendered. */
  private backFrom: { page: PanePage | undefined } | undefined;

  /** Read again each time the hub shows (ionViewWillEnter). */
  private readonly backupAt = signal<number | undefined>(undefined);
  private readonly clock = inject(AppClock);

  /** Beside the hub, sliders are locked while the page scrolls. */
  protected readonly scroll = scrollLock();

  /** Hub and group side by side (TabletLayoutService.split). */
  public readonly split = inject(TabletLayoutService).split;
  /** The group shown beside the hub on a wide tablet. */
  public readonly selected = signal<SettingsGroup>(HUB_GROUPS[0]);
  /** A page below the group, shown in its place beside the hub (ProfilePane). */
  public readonly panePage = computed(() => this.pane.target()?.page);
  public readonly devicePage = computed(() => {
    const page = this.panePage();
    return page === 'logs' ? undefined : page;
  });
  protected readonly large = largeTextOfApp();
  private readonly listHead = viewChild(ListHeadComponent);
  /** The head of a device in the pane, which goes on below its bar. */
  protected readonly deviceHead = headBelowBar(DeviceHeadComponent);
  public readonly paneTitle = computed(() => {
    const page = this.panePage();
    if (page === undefined) {
      return GROUP_LABEL_KEYS[this.selected()];
    }
    return page === 'logs'
      ? 'NAV_LOGS'
      : devicePageTitle(page, this.settings());
  });

  public readonly query = signal('');
  public readonly searching = computed(() => this.query().trim() !== '');

  public readonly nickname = computed(
    () => this.settings().user?.nickname || undefined,
  );

  /** Water is an opt-in section; it is listed only once it is switched on in the settings. */
  public readonly waterSectionVisible = computed(
    () => this.settings().show_water_section,
  );
  /**
   * Vessels are listed once there is one, or the field is on for a current
   * preparation method; there is no switch of their own.
   */
  public readonly vesselsVisible = computed(() =>
    vesselsSectionShown(
      this.vesselEntries(),
      this.preparationEntries(),
      this.settings(),
    ),
  );
  public readonly vessels = computed(() =>
    countLine('VESSEL.PROFILE', this.vesselEntries(), this.settings().language),
  );
  /** Green coffee and roasting machines, while roasting is switched on. */
  public readonly roastingVisible = computed(
    () => this.settings().show_roasting_section,
  );
  public readonly greenBeans = computed(() =>
    countLine(
      'PROFILE_GREEN_BEANS',
      this.greenBeanEntries(),
      this.settings().language,
    ),
  );
  public readonly roastingMachines = computed(() =>
    countLine(
      'PROFILE_ROASTING_MACHINES',
      this.roastingMachineEntries(),
      this.settings().language,
    ),
  );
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
    countLine(
      'PROFILE_PREPARATIONS',
      this.preparationEntries(),
      this.settings().language,
    ),
  );
  public readonly mills = computed(() =>
    countLine('PROFILE_MILLS', this.millEntries(), this.settings().language),
  );
  public readonly waters = computed(() =>
    countLine('PROFILE_WATERS', this.waterEntries(), this.settings().language),
  );

  public readonly equipment = computed<EquipmentRow[]>(() => {
    const row = (
      link: string,
      icon: string,
      title: string,
      count: CountLine | undefined,
    ): EquipmentRow => ({
      link: `/home/profile/${link}`,
      icon: `beanconqueror-${icon}`,
      title,
      state: count ?? { key: 'PROFILE_NONE_ADDED_YET' },
    });
    const described = (entry: HubEntry): EquipmentRow => ({
      ...entry,
      state: { key: entry.description },
    });
    const preparations = this.preparations();
    const mills = this.mills();
    const barista = this.baristaMode();
    return [
      {
        ...row(
          'preparations',
          'preparation-bialetti',
          'PROFILE_PREPARATION_METHODS',
          preparations,
        ),
        isMissing: preparations === undefined,
      },
      described(FIELDS),
      {
        ...row('mills', 'mill', 'NAV_MILL', mills),
        isMissing: mills === undefined,
      },
      ...(this.waterSectionVisible()
        ? [row('water', 'nodo-droplet', 'NAV_WATER_SECTION', this.waters())]
        : []),
      ...(this.vesselsVisible()
        ? [row('vessels', 'nodo-water-jug', 'VESSEL.NAV', this.vessels())]
        : []),
      ...(this.roastingVisible()
        ? [
            row(
              'green-beans',
              'nodo-sack',
              'PROFILE_HUB.GREEN_BEANS',
              this.greenBeans(),
            ),
            row(
              'roasting-machines',
              'nodo-flame',
              'NAV_ROASTING_MACHINE',
              this.roastingMachines(),
            ),
          ]
        : []),
      ...(barista ? [described(barista)] : []),
    ];
  });

  public readonly groupRows = computed<GroupRow[]>(() => {
    const settings = this.settings();
    const devices = devicesOverview(settings, (kind) =>
      this.deviceState.connectedId(kind),
    );
    const scale = scaleConnection(devices);
    const states: Record<SettingsGroup, StateLine> = {
      geraete: devicesState(devices),
      bruehen: brewingState(settings),
      bohnen: beansState(settings),
      daten: backupState(
        this.backupAt(),
        this.clock.today(),
        settings.language,
      ),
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
      standing:
        group === 'geraete' && scale !== 'none'
          ? { on: scale === 'connected' }
          : undefined,
    }));
  });

  constructor() {
    // Text fields of a group beside the hub save on blur.
    saveInputOnPause();
    // Once a page opened in the pane has rendered, its title takes focus so
    // it is read, or the control a search hit asked for does.
    // Back from a page, the row that opened it takes focus instead.
    afterRenderEffect(() => {
      const target = this.pane.target();
      const back = this.backFrom;
      this.backFrom = undefined;
      if (back !== undefined) {
        void this.focusRowOf(back.page);
      } else if (target !== undefined) {
        void this.focusInPane(target.focus);
      }
    });
    addIcons({
      bluetoothOutline,
      calculatorOutline,
      chevronBackOutline,
      codeSlashOutline,
      contrastOutline,
      informationCircleOutline,
      listOutline,
      logoDiscord,
      logoFacebook,
      logoInstagram,
      optionsOutline,
      saveOutline,
      shieldCheckmarkOutline,
      statsChartOutline,
    });
  }

  public async ionViewWillEnter(): Promise<void> {
    // The minute of the clock may not have come yet after midnight.
    this.clock.tick();
    this.backupAt.set(await this.backup.lastAutomaticBackup());
  }

  public search(value: string | null | undefined): void {
    this.query.set(value ?? '');
  }

  /** "Reset search": its button goes, so the search takes the focus. */
  protected clearSearch(): void {
    this.search('');
    this.listHead()?.focusSearch();
  }

  /** On a wide tablet: shows `group` beside the hub. */
  public select(group: SettingsGroup): void {
    this.pane.close();
    this.selected.set(group);
  }

  /**
   * Back one level from a page in the pane, with focus on the row that opened
   * the page, or on the title when that row is gone.
   */
  public closePage(): void {
    this.backFrom = { page: this.pane.back() };
  }

  /**
   * Opens the control of the setting `found` in its group: beside the hub on a wide
   * tablet, else as the group's page, where focus goes to it.
   */
  public async openSetting(found: string): Promise<void> {
    // A hit stays listed after the switch that shows its setting was turned off.
    const entry = shownEntry(settingEntry(found), this.settings());
    if (entry === undefined) {
      return;
    }
    if (entry.kind === 'link' || !isSettingsGroup(entry.group)) {
      await this.router.navigate([settingPath(entry)]);
      return;
    }
    const { id } = entry;
    const scale = scaleSettingTarget(id, this.settings());
    const path = scale ? `${DEVICES_PATH}/${scale.page}` : settingPath(entry);
    const focus = scale?.control ?? id;
    const page = panePageOf(path);
    if (
      !this.split() ||
      (page === undefined && path !== `${SETTINGS_PATH}/${entry.group}`)
    ) {
      await this.router.navigate([path], { queryParams: { focus } });
      return;
    }
    this.selected.set(entry.group);
    this.pane.close();
    if (page === undefined) {
      await this.focusInPane(focus);
    } else {
      this.pane.open(page, focus);
    }
  }

  /** Focus on control `id` in the pane, or on the pane's title; call after the render. */
  private async focusInPane(id: string | undefined): Promise<void> {
    const pane = this.host.nativeElement.querySelector('.group-pane');
    if (!pane) {
      return;
    }
    if (id === undefined) {
      const title = pane.querySelector<HTMLElement>('ion-header h2');
      if (title) {
        await whenShown(title);
        title.focus();
      }
      return;
    }
    await focusSetting(pane, id);
  }

  private async focusRowOf(page: PanePage | undefined): Promise<void> {
    const row = this.host.nativeElement.querySelector<HTMLElement>(
      `.group-pane [${PANE_PAGE_ATTRIBUTE}="${page}"]`,
    );
    if (row) {
      await focusControl(row);
    } else {
      await this.focusInPane(undefined);
    }
  }

  public openSocialLink(link: SocialLink) {
    this.uiAnalytics.trackEvent(LINK_TRACKING.TITLE, link.trackingAction);
    this.uiHelper.openExternalWebpage(link.url);
  }
}

export default ProfilePage;
