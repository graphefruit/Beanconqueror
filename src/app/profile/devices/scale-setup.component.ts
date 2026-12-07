import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { AroundPipe, SLOT } from '../../../pipes/around';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  readSetups,
  rolePatch,
  scaleTitle,
  ScaleValues,
  scaleValuesPatch,
  setupValues,
  swapPartner,
} from '../../../stores/settings/scale-role-rules';
import { openChoice } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';
import { DEVICE_STATE_KEY } from './device-connection.component';
import { LiveWeightComponent } from './live-weight.component';
import {
  openScaleRoleSheet,
  ROLE_NAME_KEYS,
} from './scale-role-sheet.component';

const ACAIA_MODES: readonly ChoiceOption<string>[] = [
  { value: 'V2', label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V2' },
  { value: 'V1', label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V1' },
];

/**
 * One of two scales: its state as a word, what it is used for, keeping it
 * connected in the background, connecting or disconnecting it now (it keeps
 * its role), "Switch device" (the new one takes the role), the live weight
 * and the values that differ by brand. Renaming and forgetting stay with the
 * known devices of the scale page.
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
      <app-section-title>{{
        'DEVICES.SECTION.CONNECTION' | translate
      }}</app-section-title>
      <ion-list class="bq-rows" inset>
        <ion-item>
          <ion-label class="ion-text-wrap">
            <p class="bq-status">
              @let state = s.stateKey | translate: { name: slot } | around;
              <span>{{ state[0] }}</span>
              <span class="bq-oneline" [title]="s.name">{{ s.name }}</span>
              <span>{{ state[1] }}</span>
            </p>
            @if (!s.connected && s.lastConnected > 0) {
              <p class="bq-state">
                {{
                  'BLUETOOTH_DEVICE_CHOOSER.LAST_CONNECTED'
                    | translate
                      : { date: s.lastConnected | formatDate: [dateFormat()] }
                }}
              </p>
            }
          </ion-label>
        </ion-item>
        <ion-item>
          <app-choice-row
            controlId="scale.useFor"
            [label]="'SCALE_ROLE.USE_FOR' | translate"
            [valueLabel]="s.roleKey | translate"
            (opened)="chooseRole()"
          />
        </ion-item>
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
        @if (s.connected) {
          <ion-item button detail="false" (click)="disconnect()">
            <ion-label>{{ 'DISCONNECT' | translate }}</ion-label>
          </ion-item>
        } @else {
          <ion-item button detail="false" (click)="connect()">
            <ion-label>{{ 'CONNECT' | translate }}</ion-label>
          </ion-item>
        }
        <ion-item
          button
          detail="false"
          aria-haspopup="dialog"
          (click)="switchDevice()"
        >
          <ion-label>{{ 'BLUETOOTH_SWITCH_DEVICE' | translate }}</ion-label>
        </ion-item>
      </ion-list>
      @if (s.connected) {
        <app-live-weight />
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
        @if (isIos) {
          <ion-item>
            <app-choice-row
              controlId="scale.setup.acaiaConnectionMode"
              [label]="'SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE' | translate"
              [valueLabel]="acaiaModeLabel() | translate"
              (opened)="chooseAcaiaMode()"
            />
          </ion-item>
        }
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
  private readonly translate = inject(TranslateService);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly deviceState = inject(DeviceState);
  private readonly openChoice = openChoice();
  protected readonly editor = new SettingsEditor();
  private readonly devices = new SettingsDevices(this.editor);
  protected readonly isIos = inject(Platform).is('ios');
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
    const known = (settings.known_bluetooth_devices ?? []).find(
      (entry) => entry.id.toLowerCase() === setup.id.toLowerCase(),
    );
    return {
      id: setup.id,
      role: setup.role,
      name: scaleTitle(settings, setup.id),
      roleKey: ROLE_NAME_KEYS[setup.role],
      connected,
      stateKey: connected ? DEVICE_STATE_KEY.connected : DEVICE_STATE_KEY.saved,
      lastConnected: known?.last_connected ?? 0,
      values: setupValues(settings, setup.id),
    };
  });

  protected readonly acaiaModeLabel = computed(() =>
    choiceLabel(ACAIA_MODES, this.scale()?.values.acaiaMode ?? 'V2'),
  );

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
    if (!(await this.editor.change(rolePatch(settings, scale.id, role)))) {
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

  protected changeValues(values: ScaleValues): void {
    const scale = this.scale();
    if (scale) {
      void this.editor.change(
        scaleValuesPatch(this.editor.settings(), scale.id, values),
      );
    }
  }

  protected connect(): void {
    const scale = this.scale();
    if (scale) {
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

  protected async chooseAcaiaMode(): Promise<void> {
    const current = this.scale()?.values.acaiaMode;
    const mode = await this.openChoice(
      this.translate.instant('SMART_SCALE_ACAIA_CONNECTION_MODE_TITLE'),
      ACAIA_MODES,
      current,
    );
    if (mode !== undefined && mode !== current) {
      this.changeValues({ acaia_mode: mode });
    }
  }
}
