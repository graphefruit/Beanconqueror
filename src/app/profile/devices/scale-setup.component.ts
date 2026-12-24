import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';

import {
  IonButton,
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
import { ButtonHintComponent } from '../../../components/ui/button-hint/button-hint.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { AroundPipe, SLOT } from '../../../pipes/around';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  acaiaModeOptions,
  effectiveAcaiaMode,
  isAcaiaOpenMode,
} from '../../../stores/settings/acaia-mode-rules';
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
import { openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import {
  KnownDeviceActions,
  KnownDeviceNames,
} from '../../settings/known-device-actions';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { DEVICE_STATE_KEY } from './device-connection.component';
import { DEVICE_SETTING_ID, DEVICES_PATH } from './devices';
import { LiveWeightComponent } from './live-weight.component';
import { openScaleRoleSheet } from './scale-role-sheet.component';

/** The line below the state while the scale is looked for, was not found or could not be searched. */
const SEARCH_KEYS = {
  searching: 'PREPARATION_MACHINE_STATE_CHECKING',
  'not-found': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
  'bluetooth-off': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.BLUETOOTH_OFF',
  permission: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.PERMISSION',
} as const;

/** The known device of a scale with its name, to rename and forget it. */
function knownScale(
  settings: ScaleSetupSettings,
  id: string,
  connected: boolean,
): KnownDeviceNames & {
  readonly connected: boolean;
  readonly last_connected: number;
} {
  const known = (settings.known_bluetooth_devices ?? []).find(
    (entry) => entry.id.toLowerCase() === id.toLowerCase(),
  );
  return {
    id,
    name: known?.name ?? '',
    // The scale in use that older versions did not list has its type in the settings.
    type: known?.type || (scaleTypeOf(settings, id) ?? ''),
    label: known?.label ?? '',
    last_connected: known?.last_connected ?? 0,
    title: scaleTitle(settings, id),
    connected,
  };
}

/**
 * The page of a scale (V5 T12): its state as words, what it is used for (to
 * choose only beside a second one), keeping it connected in the background, connecting or disconnecting it now
 * (it keeps its role) and "Switch device" (the new one takes the role), the
 * live weight, the values that differ by brand (those of Acaia only for an
 * Acaia), then renaming and forgetting it. A search started here shows as
 * "searching …" and "not found", and its end is announced.
 */
@Component({
  selector: 'app-scale-setup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    TranslatePipe,
    AroundPipe,
    FormatDatePipe,
    SectionTitleComponent,
    LiveWeightComponent,
    ChoiceRowComponent,
    ButtonHintComponent,
    SaveOnReleaseDirective,
    RangeNameDirective,
    IonButton,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonRange,
  ],
  template: `
    @if (scale(); as s) {
      <app-section-title>{{
        'DEVICES.SECTION.CONNECTION' | translate
      }}</app-section-title>
      <ion-list class="bq-rows" inset>
        <ion-item>
          <ion-label class="ion-text-wrap">
            <p class="scale-status">
              @let state = s.stateKey | translate: { name: slot } | around;
              <span>{{ state[0] }}</span>
              <span class="bq-oneline" [title]="s.name">{{ s.name }}</span>
              <span>{{ state[1] }}</span>
              @if (s.battery !== undefined) {
                <span class="visually-hidden">, </span>
                <span aria-hidden="true"> ·&nbsp;</span>
                <span>{{
                  'DEVICES.STATE.BATTERY' | translate: { percent: s.battery }
                }}</span>
              }
            </p>
            @if (s.searchKey) {
              <p class="bq-state bq-state--value">
                {{ s.searchKey | translate: { name: s.name } }}
              </p>
            } @else if (!s.connected && s.lastConnected > 0) {
              <p class="bq-state bq-state--value">
                {{
                  'BLUETOOTH_DEVICE_CHOOSER.LAST_CONNECTED'
                    | translate
                      : { date: s.lastConnected | formatDate: [dateFormat()] }
                }}
              </p>
            }
          </ion-label>
        </ion-item>
        <!-- A scale alone is for everything: its role shows, but there is nothing to choose. -->
        @if (s.alone) {
          <ion-item id="scale.useFor">
            <ion-label class="ion-text-wrap">
              {{ 'SCALE_ROLE.USE_FOR' | translate }}
              <p class="bq-state bq-state--value">
                {{ s.roleKey | translate }}
              </p>
            </ion-label>
          </ion-item>
        } @else {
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
      <div class="bq-btnline device-buttons">
        @if (s.connected) {
          <ion-button
            class="bq-secondary"
            fill="outline"
            id="scale.setup.disconnect"
            (click)="disconnect()"
          >
            {{ 'DISCONNECT' | translate }}
          </ion-button>
        } @else {
          <ion-button
            class="bq-secondary"
            fill="outline"
            id="scale.setup.connect"
            [attr.aria-disabled]="s.searching ? 'true' : null"
            (click)="connect()"
          >
            {{ 'CONNECT' | translate }}
          </ion-button>
        }
        <ion-button
          class="bq-secondary"
          fill="outline"
          aria-haspopup="dialog"
          (click)="switchDevice()"
        >
          {{ 'BLUETOOTH_SWITCH_DEVICE' | translate }}
        </ion-button>
      </div>
      <!-- Only one scale is connected at a time. -->
      @if (!s.alone && !s.connected) {
        <app-button-hint
          class="note connect-note"
          button="scale.setup.connect"
          [text]="'SCALE_ROLE.CONNECT_ONLY_ONE' | translate"
        />
      }
      @if (s.connected) {
        <!-- In a card, as on the page of one scale. -->
        <div class="live-card">
          <ion-list class="bq-rows" inset>
            <app-live-weight role="listitem" />
          </ion-list>
        </div>
      }

      <app-section-title>{{
        'DEVICES.SECTION.EXPERT' | translate
      }}</app-section-title>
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
            <span slot="end" aria-hidden="true"
              >{{ commandDelayRange.shown() }} ms</span
            >
          </ion-range>
        </ion-item>
        @if (s.acaia) {
          <ion-item>
            <app-choice-row
              controlId="scale.setup.acaiaConnectionMode"
              [label]="'SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE' | translate"
              [valueLabel]="acaiaModeLabel() | translate"
              (opened)="chooseAcaiaMode()"
            />
          </ion-item>
          <ion-item lines="none">
            <ion-label class="ion-text-wrap">
              <p>{{ 'SMART_SCALE_ACAIA_CONNECTION_MODE_HINT' | translate }}</p>
            </ion-label>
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
                <span slot="end" aria-hidden="true"
                  >{{ acaiaHeartbeatRange.shown() }} ms</span
                >
              </ion-range>
            </ion-item>
          }
        }
      </ion-list>

      <ion-list class="bq-rows" inset>
        <ion-item
          button
          detail="false"
          aria-haspopup="dialog"
          id="scale.setup.rename"
          (click)="rename()"
        >
          <ion-label>{{
            'KNOWN_DEVICES.RENAME' | translate: { name: s.name }
          }}</ion-label>
        </ion-item>
        <ion-item
          button
          detail="false"
          aria-haspopup="dialog"
          id="scale.setup.forget"
          (click)="forget()"
        >
          <ion-label>{{
            'KNOWN_DEVICES.FORGET' | translate: { name: s.name }
          }}</ion-label>
        </ion-item>
      </ion-list>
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
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly deviceState = inject(DeviceState);
  private readonly pane = inject(ProfilePane, { optional: true });
  private readonly openChoice = openChoice();
  protected readonly editor = new SettingsEditor();
  private readonly devices = inject(DeviceCommands);
  private readonly actions = new KnownDeviceActions(this.editor);
  private readonly isIos = inject(Platform).is('ios');
  private readonly acaiaModes = acaiaModeOptions(this.isIos);
  protected readonly slot = SLOT;
  protected readonly dateFormat = computed(
    () => this.editor.settings().date_format,
  );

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
      : scaleSearchNow(this.deviceState.scaleSearch(), connectedId);
    const searchState =
      search?.id.toLowerCase() === setup.id.toLowerCase() &&
      search.state !== 'connected'
        ? search.state
        : undefined;
    const values = setupValues(settings, setup.id);
    return {
      id: setup.id,
      role: setup.role,
      name: known.title,
      roleKey: ROLE_NAME_KEYS[setup.role],
      alone: this.setups().length === 1,
      connected,
      battery: connected ? this.deviceState.scale()?.battery() : undefined,
      searching: searchState === 'searching',
      searchKey: searchState && SEARCH_KEYS[searchState],
      stateKey: connected ? DEVICE_STATE_KEY.connected : DEVICE_STATE_KEY.saved,
      lastConnected: known.last_connected,
      known,
      acaia: hasAcaiaValues(scaleTypeOf(settings, setup.id), known.name),
      acaiaHeartbeatShown: !isAcaiaOpenMode(values.acaiaMode),
      values,
    };
  });

  protected readonly acaiaModeLabel = computed(() =>
    choiceLabel(
      this.acaiaModes,
      effectiveAcaiaMode(this.scale()?.values.acaiaMode, this.isIos),
    ),
  );

  public constructor() {
    // Only the end of a search started here is spoken, as in the brew.
    let before: 'searching' | 'other' = 'other';
    effect(() => {
      const scale = this.scale();
      const now = scale?.searching ? 'searching' : 'other';
      untracked(() => {
        if (before === 'searching' && now !== 'searching' && scale) {
          const state = scale.connected
            ? 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED'
            : (scale.searchKey ??
              'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED');
          this.announcer.announce(
            `${scale.name}, ${this.translate.instant(state, { name: scale.name })}`,
          );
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
    const before = this.devices.scaleState();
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

  /** A search of its own; while it runs a second one is not started. */
  protected connect(): void {
    const scale = this.scale();
    if (scale && !scale.searching) {
      this.devices.connectScaleNow(scale.id);
    }
  }

  protected async disconnect(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      await this.devices.disconnectScaleNow(scale.id);
    }
  }

  protected async switchDevice(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      await this.devices.switchScale(scale.id);
    }
  }

  protected async rename(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      await this.actions.rename(BluetoothTypes.SCALE, scale.known);
    }
  }

  /**
   * Once forgotten, back to the scale page: this page is gone. On a phone the
   * focus goes to what the scale page offers then: with the other scale
   * left, adding a second one; else connecting one.
   */
  protected async forget(): Promise<void> {
    const scale = this.scale();
    if (scale) {
      const focus =
        this.setups().length > 1
          ? 'scale.addSecond'
          : DEVICE_SETTING_ID[BluetoothTypes.SCALE];
      await this.actions.forget(BluetoothTypes.SCALE, scale.known, () => {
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
