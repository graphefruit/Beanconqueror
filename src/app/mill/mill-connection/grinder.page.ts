import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonList,
  IonModalToken,
  IonSpinner,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  chevronBackOutline,
  chevronForwardOutline,
  informationCircleOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { SwitchRowComponent } from '../../../components/ui/switch-row/switch-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { GrinderLink } from '../../../services/grinder-link.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { SearchAccess } from '../../../services/search-access.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { isArchived } from '../../../stores/core/archive-rules';
import { DeviceState, problemOf } from '../../../stores/devices/device-state';
import {
  grinderStanding,
  storedGrinder,
} from '../../../stores/mills/grinder-link-rules';
import {
  neutralNote,
  STANDING_TEXTS,
  syncNotes,
} from '../../../stores/mills/grinder-view-rules';
import { MillActionRunner } from '../../../stores/mills/mill-action-runner';
import { MillCommands } from '../../../stores/mills/mill-commands';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ReportedValuesComponent } from '../../equipment/reported-values.component';
import { DeviceLogLinkComponent } from '../../profile/devices/device-log-link.component';
import { millDetailLink, MILLS_PATH } from '../mill-link';
import { GrinderNameSheetComponent } from './grinder-name-sheet.component';
import { reportedRows } from './grinder-texts';

/** From where the user came; Back leads there and says so. */
export type GrinderPageOrigin = 'mill' | 'mills' | 'brew';

const BACK_LABELS: Readonly<Record<GrinderPageOrigin, string>> = {
  mill: 'GRINDER.BACK_TO_MILL',
  mills: 'GRINDER.BACK_TO_MILLS',
  brew: 'BREW_LEAVE.BACK',
};

/** The one button for the connection. */
interface ConnectionKey {
  readonly label: string;
  /** What is best done now. */
  readonly isMain?: boolean;
  readonly isBusy?: boolean;
  readonly does: 'connect' | 'disconnect' | 'settings' | 'bring-back';
}

/**
 * "Grinder settings": the Bluetooth device of a mill. How it stands, with one button to
 * connect or disconnect it, what it reports and what becomes of that, its name, and
 * forgetting it. Opening it connects nothing. A page, a modal over a brew, or `inPane`
 * beside the list. Each change is stored at once; without a device there is no page.
 */
@Component({
  selector: 'app-grinder-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    DeviceLogLinkComponent,
    MoreRowComponent,
    ReportedValuesComponent,
    SwitchRowComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonIcon,
    IonList,
    IonSpinner,
  ],
  providers: [GrinderLink],
  styleUrl: './grinder.page.scss',
  templateUrl: './grinder.page.html',
})
export class GrinderPage implements OnInit {
  private readonly link = inject(GrinderLink);
  protected readonly access = inject(SearchAccess);
  private readonly devices = inject(DeviceState);
  private readonly mills = inject(MillStore).entries;
  private readonly settings = inject(SettingsStore).settings;
  private readonly commands = inject(MillCommands);
  private readonly runner = inject(MillActionRunner);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly language = appLanguage();
  private readonly text = appText();
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'grinder-page';

  /** The mill whose grinder it is; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);
  /** Beside the list of the mills; Back says `closed`. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  public readonly from = input<GrinderPageOrigin>(
    this.route?.snapshot.queryParamMap?.get('from') === 'mills'
      ? 'mills'
      : 'mill',
  );
  public readonly closed = output();

  private readonly routeUuid =
    this.route?.snapshot.paramMap.get('uuid') ?? undefined;
  private readonly millUuid = computed(
    () => this.uuid() ?? this.routeUuid ?? '',
  );
  private readonly mill = computed(() =>
    this.mills().find((mill) => mill.config.uuid === this.millUuid()),
  );
  protected readonly millName = computed(() => this.mill()?.name ?? '');
  protected readonly isArchived = computed(() => {
    const mill = this.mill();
    return mill !== undefined && isArchived(mill);
  });
  protected readonly device = computed(() => storedGrinder(this.mill()));
  protected readonly deviceName = computed(() => {
    const device = this.device();
    return device?.label || device?.bluetoothName || device?.bluetoothId || '';
  });
  protected readonly backLabel = computed(() => BACK_LABELS[this.from()]);

  protected readonly standing = computed(() =>
    grinderStanding(
      this.mill() ?? { finished: false },
      this.link.connected(),
      this.devices.grinderSearch(),
    ),
  );
  /** Why it cannot be searched, in the words of the phone. */
  private readonly blocked = computed(() => {
    const standing = this.standing();
    const search = this.devices.grinderSearch();
    const problem =
      standing === 'bluetooth-off' || standing === 'permission'
        ? search && problemOf(search)
        : undefined;
    return problem && this.access.told(problem);
  });
  /** In the bar once the head has rolled away, with what would be out of sight then. */
  protected readonly runningName = computed(() =>
    this.standing() === 'connected'
      ? this.text('GRINDER.NAME_CONNECTED', { millName: this.millName() })
      : this.millName(),
  );
  protected readonly word = computed(() => this.standingTexts().word);
  private readonly standingTexts = computed(() => {
    const standing = this.standing();
    return standing === 'bluetooth-off' || standing === 'permission'
      ? (this.blocked() ?? STANDING_TEXTS.away)
      : STANDING_TEXTS[standing];
  });
  protected readonly showsSettings = computed(
    () => !!this.blocked()?.settingsToo && this.access.settingsReachable(),
  );
  protected readonly key = computed((): ConnectionKey => {
    if (this.isArchived()) {
      return { label: 'GRINDER.BRING_BACK', does: 'bring-back' };
    }
    const blocked = this.blocked();
    if (blocked) {
      return {
        label: blocked.button,
        isMain: true,
        does: blocked.action === 'settings' ? 'settings' : 'connect',
      };
    }
    switch (this.standing()) {
      case 'connected':
        return { label: 'DISCONNECT', does: 'disconnect' };
      case 'searching':
        return { label: 'CONNECT', isBusy: true, does: 'connect' };
      case 'unreachable':
        return {
          label: 'PREPARATION_MACHINE_SEARCH_AGAIN',
          isMain: true,
          does: 'connect',
        };
      default:
        return { label: 'CONNECT', isMain: true, does: 'connect' };
    }
  });

  /** The grinder itself, while it is that of this mill that is connected. */
  private readonly connected = computed(() =>
    this.standing() === 'connected' ? this.devices.grinder() : null,
  );
  protected readonly rows = computed(() => {
    const mill = this.mill();
    return mill
      ? reportedRows(
          this.connected()?.reading() ?? {},
          this.text,
          this.language(),
          syncNotes(mill, this.settings().manage_parameters),
        )
      : [];
  });
  protected readonly neutral = computed(() => {
    const mill = this.mill();
    return mill && neutralNote(mill, this.connected()?.takesValues());
  });

  protected readonly inModal = !!this.hostModal;
  protected readonly tips = [
    'GRINDER.TIP_ON',
    'GRINDER.TIP_OTHER_APP',
    'GRINDER.TIP_AGAIN',
  ];
  protected readonly troubleHint = this.inModal
    ? 'GRINDER.TROUBLE_HINT_TIPS'
    : 'GRINDER.TROUBLE_HINT';
  protected readonly largeText = largeTextOfApp();
  protected readonly troubleShown = signal(false);

  protected readonly head = viewChild(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);

  public constructor() {
    addIcons({
      bluetoothOutline,
      chevronBackOutline,
      chevronForwardOutline,
      informationCircleOutline,
      trashOutline,
    });
    // Forgotten or deleted, here or elsewhere: no device is left to show.
    closeWhenGone(this.device, () => this.leave());
    let before: string | undefined;
    effect(() => {
      const { said } = this.standingTexts();
      if (before !== undefined && before !== said) {
        untracked(() => this.announcer.announce(this.text(said)));
      }
      before = said;
    });
  }

  public ngOnInit(): void {
    this.comeBack();
    if (this.mill() && !this.device()) {
      void this.leave();
    }
  }

  public ionViewWillEnter(): void {
    this.comeBack();
  }

  public ionViewDidLeave(): void {
    this.rest();
  }

  /** The user looks at something else; the grinder no longer stays connected for this page. */
  public rest(): void {
    this.link.close();
  }

  public comeBack(): void {
    this.link.open(this.millUuid());
  }

  protected act(): void {
    const { does, isBusy } = this.key();
    const mill = this.mill();
    if (isBusy || !mill) {
      return;
    }
    switch (does) {
      case 'connect':
        void this.link.connect();
        return;
      case 'disconnect':
        void this.link.disconnect();
        return;
      case 'settings':
        void this.access.openSettings();
        return;
      case 'bring-back':
        void this.runner.unarchive({ uuid: mill.config.uuid, name: mill.name });
    }
  }

  protected async rename(): Promise<void> {
    const device = this.device();
    if (!device) {
      return;
    }
    const ownName = device.bluetoothName || device.bluetoothId;
    const label = await GrinderNameSheetComponent.ask(
      this.modalController,
      this.tablet(),
      this.text('GRINDER.RENAME'),
      { label: device.label, ownName },
    );
    if (
      label !== undefined &&
      label !== device.label &&
      (await this.change({ label }))
    ) {
      void this.toast.showInfoToast(
        this.text('KNOWN_DEVICES.RENAMED', { name: label || ownName }),
        false,
      );
    }
  }

  protected setStayConnected(stayConnected: boolean): void {
    if (stayConnected !== this.device()?.stayConnected) {
      void this.change({ stayConnected });
    }
  }

  private change(
    patch: Parameters<MillCommands['changeGrinder']>[1],
  ): Promise<boolean> {
    return storedOrReported(this.alert, () =>
      this.commands.changeGrinder(this.millUuid(), patch),
    );
  }

  /** Asks nothing, as it can be undone; the connection ends with it. */
  protected async forget(): Promise<void> {
    const uuid = this.millUuid();
    const device = this.device();
    if (
      !device ||
      !(await storedOrReported(this.alert, () =>
        this.commands.forgetGrinder(uuid),
      ))
    ) {
      return;
    }
    if (
      (await this.toast.showUndoToast('GRINDER.FORGOTTEN')) &&
      (await storedOrReported(this.alert, () =>
        this.commands.restoreGrinder(uuid, device),
      ))
    ) {
      this.announcer.announce(this.text('GRINDER.DEVICE_BACK_SCREEN_READER'));
    }
  }

  protected async leave(): Promise<void> {
    this.closed.emit();
    if (this.hostModal) {
      await this.hostModal.dismiss(undefined, 'closed');
    } else if (!this.inPane()) {
      const uuid = this.mill()?.config.uuid;
      await this.navController.navigateBack(
        uuid && this.from() === 'mill' ? millDetailLink(uuid) : MILLS_PATH,
      );
    }
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }
}

export default GrinderPage;
