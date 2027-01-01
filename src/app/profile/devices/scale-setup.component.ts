import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { SearchAccess } from '../../../services/search-access.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import {
  DeviceState,
  problemOf,
  ScaleSearchState,
} from '../../../stores/devices/device-state';
import {
  acaiaModeOptions,
  effectiveAcaiaMode,
  isAcaiaOpenMode,
} from '../../../stores/settings/acaia-mode-rules';
import { shortId } from '../../../stores/settings/known-device-rules';
import {
  hasAcaiaValues,
  readSetups,
  ROLE_NAME_KEYS,
  rolePatch,
  scaleSearchNow,
  ScaleSetupSettings,
  scaleTitle,
  scaleTypeOf,
  ScaleValues,
  scaleValuesPatch,
  setupValues,
  swapPartner,
} from '../../../stores/settings/scale-role-rules';
import {
  SearchBlocked,
  toldAnew,
} from '../../../stores/settings/search-blocked-rules';
import { openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import {
  KnownDeviceActions,
  KnownDeviceNames,
} from '../../settings/known-device-actions';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { DeviceHeadComponent, DeviceKey } from './device-head.component';
import {
  DEVICE_KIND_ICON,
  DEVICE_SETTING_ID,
  DEVICE_STATE_WORD,
  deviceDetails,
  DEVICES_PATH,
} from './devices';
import { LiveWeightComponent } from './live-weight.component';
import { openScaleRoleSheet } from './scale-role-sheet.component';

/** The state word of a search started here; why it could not search says `SearchBlocked`. */
const SEARCH_KEYS: Partial<Record<ScaleSearchState, string>> = {
  searching: 'SCALE_SEARCH.SEARCHING',
  'not-found': 'PREPARATION_MACHINE_STATE_OFFLINE',
};

/** The known device of a scale with its name, to rename and forget it. */
function knownScale(
  settings: ScaleSetupSettings,
  id: string,
  connected: boolean,
): KnownDeviceNames {
  const known = (settings.known_bluetooth_devices ?? []).find(
    (entry) => entry.id.toLowerCase() === id.toLowerCase(),
  );
  return {
    id,
    name: known?.name ?? '',
    // The scale in use that older versions did not list has its type in the settings.
    type: known?.type || (scaleTypeOf(settings, id) ?? ''),
    label: known?.label ?? '',
    title: scaleTitle(settings, id),
    short: shortId(
      id,
      (settings.known_bluetooth_devices ?? []).map((entry) => entry.id),
    ),
    connected,
  };
}

/**
 * The page of a scale: its head with connecting or disconnecting it now (it
 * keeps its role) and "Switch device" (the new one takes the role), the live
 * weight while connected; renaming and forgetting, what it is used for, only
 * beside a second one, and keeping it connected in the background; then the
 * values that differ by brand (those of Acaia only for an Acaia). A search
 * started here shows as the state word, "searching …" or "unreachable", and
 * its end is announced. Where it could not search, the word says why and
 * "Connect" gives way to what helps.
 */
@Component({
  selector: 'app-scale-setup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    TranslatePipe,
    SectionCardComponent,
    LiveWeightComponent,
    ChoiceRowComponent,
    DeviceHeadComponent,
    SaveOnReleaseDirective,
    RangeNameDirective,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonRange,
  ],
  template: `
    @if (scale(); as s) {
      @let h = head()!;
      <app-device-head
        controlId="scale.setup.connect"
        [name]="s.name"
        [details]="h.details"
        [state]="h.state"
        [word]="h.word"
        [icon]="icon"
        [first]="h.first"
        [second]="'BLUETOOTH_SWITCH_DEVICE' | translate"
        [quiet]="
          s.search?.blocked?.settingsToo && access.settingsReachable()
            ? ('SCAN_OPEN_SETTINGS' | translate)
            : ''
        "
        [hint]="
          s.search?.unreachable
            ? ('BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_NEARBY' | translate)
            : ''
        "
        [firstHint]="
          h.leavesOther ? ('SCALE_ROLE.CONNECT_ONLY_ONE' | translate) : ''
        "
        (firstPressed)="act()"
        (secondPressed)="switchDevice()"
        (quietPressed)="openSettings()"
      />
      @if (s.connected) {
        <app-section-card>
          <app-live-weight />
        </app-section-card>
      }
      <app-section-card
        icon="bluetooth-outline"
        [heading]="'DEVICES.SECTION.CONNECTION' | translate"
      >
        <ion-list class="bq-rows" inset>
          <ion-item
            button
            detail="true"
            id="scale.setup.status"
            aria-haspopup="dialog"
            (click)="openSheet()"
          >
            <ion-label class="ion-text-wrap">{{
              'KNOWN_DEVICES.RENAME_OR_FORGET' | translate
            }}</ion-label>
          </ion-item>
          <!-- A scale alone is for everything: nothing to choose. -->
          @if (!s.alone) {
            <ion-item
              button
              detail="true"
              id="scale.useFor"
              aria-haspopup="dialog"
              [attr.aria-label]="
                ('SCALE_ROLE.USE_FOR' | translate) +
                ', ' +
                (s.roleKey | translate)
              "
              (click)="chooseRole()"
            >
              <ion-label class="ion-text-wrap">
                {{ 'SCALE_ROLE.USE_FOR' | translate }}
                <p class="bq-state bq-state--value">
                  {{ s.roleKey | translate }}
                </p>
              </ion-label>
            </ion-item>
          }
          <ion-item>
            <ion-toggle
              id="scale.setup.stayConnected"
              justify="space-between"
              [checked]="s.values.stayConnected"
              (ionChange)="
                changeValues({ stay_connected: $event.detail.checked })
              "
            >
              {{ 'SMART_SCALE_STAY_CONNECTED_ON_APP_MINIMIZE' | translate }}
            </ion-toggle>
          </ion-item>
        </ion-list>
      </app-section-card>

      <app-section-card
        icon="settings-outline"
        [heading]="'DEVICES.SECTION.EXPERT' | translate"
      >
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-range
              id="scale.setup.commandDelay"
              labelPlacement="stacked"
              [label]="'SMART_SCALE_COMMAND_DELAY' | translate"
              [rangeLabel]="'SMART_SCALE_COMMAND_DELAY' | translate"
              rangeUnit="ms"
              [disabled]="scrolling()"
              min="50"
              max="1000"
              step="1"
              snaps="true"
              #commandDelayRange="bqRange"
              [appSaveOnRelease]="s.values.commandDelay"
              (released)="changeValues({ command_delay: $event })"
            >
              <span slot="end" class="bq-figure" aria-hidden="true"
                >{{ commandDelayRange.shown() }}<small> ms</small></span
              >
            </ion-range>
          </ion-item>
          @if (s.acaia) {
            <ion-item>
              <app-choice-row
                controlId="scale.setup.acaiaConnectionMode"
                [label]="'SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE' | translate"
                [valueLabel]="acaiaModeLabel() | translate"
                [description]="
                  'SMART_SCALE_ACAIA_CONNECTION_MODE_HINT' | translate
                "
                (opened)="chooseAcaiaMode()"
              />
            </ion-item>
            @if (s.acaiaHeartbeatShown) {
              <ion-item>
                <ion-range
                  id="scale.setup.acaiaHeartbeat"
                  labelPlacement="stacked"
                  [label]="'SMART_SCALE_ACAIA_HEARTBEAT_TIMER' | translate"
                  [rangeLabel]="'SMART_SCALE_ACAIA_HEARTBEAT_TIMER' | translate"
                  rangeUnit="ms"
                  [disabled]="scrolling()"
                  min="200"
                  max="1000"
                  step="1"
                  snaps="true"
                  #acaiaHeartbeatRange="bqRange"
                  [appSaveOnRelease]="s.values.acaiaHeartbeat"
                  (released)="changeValues({ acaia_heartbeat: $event })"
                >
                  <span slot="end" class="bq-figure" aria-hidden="true"
                    >{{ acaiaHeartbeatRange.shown() }}<small> ms</small></span
                  >
                </ion-range>
              </ion-item>
            }
          }
        </ion-list>
      </app-section-card>
    } @else {
      <p class="note">{{ 'DEVICES.STATE.NONE' | translate }}</p>
    }
  `,
})
export class ScaleSetupComponent {
  /** Which of the scales set up, in their order. */
  public readonly index = input.required<number>();
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  private readonly modalCtrl = inject(ModalController);
  private readonly navCtrl = inject(NavController);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly deviceState = inject(DeviceState);
  private readonly pane = inject(ProfilePane, { optional: true });
  private readonly openChoice = openChoice();
  protected readonly editor = new SettingsEditor();
  private readonly devices = inject(DeviceCommands);
  protected readonly access = inject(SearchAccess);
  /** The settings of the phone were opened from here for this scale. */
  private inSettingsFor: string | undefined;
  private readonly actions = new KnownDeviceActions(this.editor);
  private readonly isIos = inject(Platform).is('ios');
  private readonly acaiaModes = acaiaModeOptions(this.isIos);

  protected readonly icon = DEVICE_KIND_ICON[BluetoothTypes.SCALE];
  private readonly setups = computed(() => readSetups(this.editor.settings()));

  protected readonly scale = computed(() => {
    const settings = this.editor.settings();
    const setup = this.setups()[this.index()];
    if (!setup) {
      return undefined;
    }
    const connectedId = this.deviceState.scale()?.device_id ?? '';
    const connected = connectedId.toLowerCase() === setup.id.toLowerCase();
    const known = knownScale(settings, setup.id, connected);
    const search = connected
      ? undefined
      : this.searchFor(setup.id, connectedId);
    const values = setupValues(settings, setup.id);
    return {
      id: setup.id,
      role: setup.role,
      name: known.title,
      roleKey: ROLE_NAME_KEYS[setup.role],
      alone: this.setups().length === 1,
      connected,
      search,
      known,
      acaia: hasAcaiaValues(scaleTypeOf(settings, setup.id), known.name),
      acaiaHeartbeatShown: !isAcaiaOpenMode(values.acaiaMode),
      values,
    };
  });

  /** What its head says and offers. */
  protected readonly head = computed(() => {
    const scale = this.scale();
    if (!scale) {
      return undefined;
    }
    const { connected, search, known } = scale;
    const state = connected ? 'connected' : 'saved';
    return {
      state,
      word: this.text(search?.word ?? DEVICE_STATE_WORD[state]),
      details: deviceDetails(
        this.text,
        known.short,
        connected ? this.deviceState.scale()?.battery() : undefined,
      ),
      first: this.firstKey(connected, search),
      // Only one scale is connected at a time; "Allow access" and the settings connect none.
      leavesOther:
        !scale.alone &&
        !connected &&
        (search?.blocked?.action ?? 'search') === 'search',
    } as const;
  });

  /** What the one button for the connection does now. */
  private firstKey(
    connected: boolean,
    search: ReturnType<ScaleSetupComponent['searchFor']>,
  ): DeviceKey {
    if (connected) {
      return { label: this.text('DISCONNECT') };
    }
    const label =
      search?.blocked?.button ??
      (search?.unreachable && 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN');
    return {
      label: this.text(label || 'CONNECT'),
      isMain: !!label,
      isBusy: search?.searching,
    };
  }

  /** How the search for the scale `id` stands, while it is not connected. */
  private searchFor(id: string, connectedId: string) {
    const search = scaleSearchNow(this.deviceState.scaleSearch(), connectedId);
    if (search?.id.toLowerCase() !== id.toLowerCase()) {
      return undefined;
    }
    const problem = problemOf(search);
    const blocked = problem && this.access.told(problem);
    return {
      searching: search.state === 'searching',
      unreachable: search.state === 'not-found',
      blocked,
      word: blocked?.word ?? SEARCH_KEYS[search.state],
    };
  }

  protected readonly acaiaModeLabel = computed(() =>
    choiceLabel(
      this.acaiaModes,
      effectiveAcaiaMode(this.scale()?.values.acaiaMode, this.isIos),
    ),
  );

  public constructor() {
    this.access.returned.pipe(takeUntilDestroyed()).subscribe(() => {
      const id = this.inSettingsFor;
      this.inSettingsFor = undefined;
      const before = this.scale()?.id === id && this.scale()?.search?.blocked;
      if (id !== undefined && before) {
        void this.devices
          .resumeScaleSearch(id)
          .then((blocked) => this.announceBlocked(toldAnew(before, blocked)));
      }
    });
    // Only the end of a search started here is spoken, as in the brew.
    let before: 'searching' | 'other' = 'other';
    effect(() => {
      const scale = this.scale();
      const now = scale?.search?.searching ? 'searching' : 'other';
      untracked(() => {
        if (before === 'searching' && now !== 'searching' && scale) {
          // As the connection message names it; the page shows the stored name.
          const name = scaleTitle(
            this.editor.settings(),
            scale.id,
            this.deviceState.scale(),
          );
          this.announcer.announce(`${name}, ${this.head()?.word}`);
        }
        before = now;
      });
    });
  }

  /** Swaps the roles when the other scale held the chosen one; the message offers to undo it. */
  protected async chooseRole(): Promise<void> {
    const scale = this.scale();
    if (!scale) {
      return;
    }
    const settings = this.editor.settings();
    const other = this.setups().find((setup) => setup.id !== scale.id);
    const role = await openScaleRoleSheet(
      this.modalCtrl,
      this.translate,
      this.tablet(),
      {
        name: scale.name,
        role: scale.role,
        otherName: other ? scaleTitle(settings, other.id) : '',
        otherRole: other?.role,
      },
    );
    if (role === undefined || role === scale.role) {
      return;
    }
    const before = this.devices.inUseState(BluetoothTypes.SCALE);
    const partner = swapPartner(this.setups(), scale.id, role);
    if (
      !(await this.editor.change((current) =>
        rolePatch(current, scale.id, role),
      ))
    ) {
      return;
    }
    // After a swap the message names the other scale and its new role.
    const message = partner
      ? { name: scaleTitle(settings, partner.id), role: scale.role }
      : { name: scale.name, role };
    const undo = await this.uiToast.showUndoToast('SCALE_ROLE.SWAPPED', {
      name: message.name,
      role: this.translate.instant(ROLE_NAME_KEYS[message.role]),
    });
    if (undo && (await this.editor.change(before))) {
      this.uiToast.announceUndone();
    }
  }

  /** Resolves whether the values were stored. */
  protected async changeValues(values: ScaleValues): Promise<boolean> {
    const scale = this.scale();
    if (!scale) {
      return false;
    }
    return this.editor.change((current) =>
      scaleValuesPatch(current, scale.id, values),
    );
  }

  /**
   * Disconnects it, or connects it with a search of its own; while that runs a second one is
   * not started. Where the search cannot run, first what helps.
   */
  protected act(): void {
    const scale = this.scale();
    if (!scale || scale.search?.searching) {
      return;
    }
    if (scale.connected) {
      void this.disconnect(scale.id);
      return;
    }
    switch (scale.search?.blocked?.action) {
      case 'ask':
        void this.devices
          .allowScaleSearch(scale.id)
          .then((blocked) => this.announceBlocked(blocked));
        break;
      case 'settings':
        void this.openSettings();
        break;
      default:
        this.devices.connectScaleNow(scale.id);
    }
  }

  /** No search ran whose end would be spoken. */
  private announceBlocked(blocked: SearchBlocked | undefined): void {
    if (blocked) {
      this.announcer.announce(this.translate.instant(blocked.said));
    }
  }

  protected async openSettings(): Promise<void> {
    this.inSettingsFor = this.scale()?.id;
    if (!(await this.access.openSettings())) {
      this.inSettingsFor = undefined;
    }
  }

  /** It keeps its role; that it is gone is said here, as no message tells of it. */
  private async disconnect(id: string): Promise<void> {
    await this.devices.disconnectScaleNow(id);
    const scale = this.scale();
    if (scale?.id === id && !scale.connected) {
      this.announcer.announce(`${scale.name}, ${this.head()?.word}`);
    }
  }

  protected async switchDevice(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      await this.devices.switchScale(scale.id);
    }
  }

  /**
   * The sheet of the scale with renaming and forgetting. Once forgotten,
   * back to the scale page: this page is gone. On a phone the focus goes to
   * what the scale page offers then: with the other scale left, adding a
   * second one; else connecting one.
   */
  protected async openSheet(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      const focus =
        this.setups().length > 1
          ? 'scale.addSecond'
          : DEVICE_SETTING_ID[BluetoothTypes.SCALE];
      await this.actions.open(BluetoothTypes.SCALE, scale.known, () => {
        if (this.pane) {
          this.pane.back();
        } else {
          void this.navCtrl.navigateBack(`${DEVICES_PATH}/waage`, {
            queryParams: { focus },
          });
        }
      });
    }
  }

  /** A connection keeps the mode it began with, so a connected scale connects again. */
  protected async chooseAcaiaMode(): Promise<void> {
    const current = effectiveAcaiaMode(
      this.scale()?.values.acaiaMode,
      this.isIos,
    );
    const mode = await this.openChoice(
      this.translate.instant('SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE'),
      this.acaiaModes,
      current,
    );
    if (
      mode === undefined ||
      mode === current ||
      !(await this.changeValues({ acaia_mode: mode }))
    ) {
      return;
    }
    const scale = this.scale();
    if (scale?.connected) {
      await this.devices.disconnectScaleNow(scale.id);
      this.devices.connectScaleNow(scale.id);
    }
  }
}
