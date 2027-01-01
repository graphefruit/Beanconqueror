import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { StandingComponent } from '../../../components/ui/standing/standing.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  deviceLine,
  shortId,
} from '../../../stores/settings/known-device-rules';
import {
  acaiaControls,
  readSetups,
  ROLE_NAME_KEYS,
  sameId,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
import { scaleTimerOnOpen } from '../../../stores/settings/settings-view-rules';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SectionHeadingsDirective } from '../../settings/group/section-title.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { CompatibleDevicesLinkComponent } from './compatible-devices-link.component';
import { DeviceLogLinkComponent } from './device-log-link.component';
import { DeviceResetComponent } from './device-reset.component';
import {
  DEVICE_KIND_ICON,
  DEVICE_STATE_WORD,
  DEVICES_PATH,
  SCALE_SETUP_PAGES,
} from './devices';
import { ScaleForAllComponent } from './scale-for-all.component';
import { openScaleRoleSheet } from './scale-role-sheet.component';
import { ScaleSetupComponent } from './scale-setup.component';
import { ScaleValuesComponent } from './scale-values.component';

/**
 * The scale: one has all of it here, its head, its live weight and its values;
 * two are listed, each with a page of its own. Then what holds for every scale.
 */
@Component({
  selector: 'app-scale-device',
  templateUrl: './scale-device.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // For the rows in the fold, which is no card that says so itself.
  host: { '[class.bq-large]': 'large()' },
  imports: [
    ControlDescriptionDirective,
    CompatibleDevicesLinkComponent,
    SectionCardComponent,
    SectionHeadingsDirective,
    DeviceLogLinkComponent,
    DeviceResetComponent,
    ScaleForAllComponent,
    ScaleSetupComponent,
    ScaleValuesComponent,
    StandingComponent,
    RowLinkDirective,
    PluralKeyPipe,
    TranslatePipe,
    IonAccordion,
    IonAccordionGroup,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
  ],
})
export class ScaleDeviceComponent {
  public constructor() {
    addIcons({ addOutline });
  }

  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly kind = BluetoothTypes.SCALE;
  protected readonly icon = DEVICE_KIND_ICON[BluetoothTypes.SCALE];
  protected readonly editor = new SettingsEditor();
  private readonly devices = inject(DeviceCommands);
  private readonly deviceState = inject(DeviceState);
  private readonly modalCtrl = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  /** Beside the hub on a wide tablet, the page of a scale opens there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly settings = this.editor.settings;
  protected readonly large = largeTextOfApp();

  private readonly setups = computed(() => readSetups(this.settings()));
  /** Two scales: each has a page of its own. */
  protected readonly isList = computed(() => this.setups().length > 1);
  /** The one scale, '' while none is set up. */
  protected readonly scaleId = computed(() => this.setups()[0]?.id ?? '');
  protected readonly isMixed = computed(
    () => scaleTimerOnOpen(this.settings()) === 'mixed',
  );
  /**
   * The rows behind Troubleshooting: log and reset; the values of the scale,
   * unless each of two has them on its page; the two switches of the timer of
   * the scale only while they differ.
   */
  protected readonly expertCount = computed(() => {
    const acaia = acaiaControls(this.settings(), this.scaleId());
    const values = this.isList()
      ? 0
      : 1 + Number(acaia.mode) + Number(acaia.heartbeat);
    return 2 + values + (this.isMixed() ? 2 : 0);
  });
  /**
   * The two scales, each with the end of its id, its role and "connected" only
   * for the connected one; a screen reader hears "BOOKOO_SC, 3F2A, for Filter,
   * connected".
   */
  protected readonly scaleRows = computed(() => {
    const settings = this.settings();
    const connectedId = this.deviceState.scale()?.device_id ?? '';
    const ids = (settings.known_bluetooth_devices ?? []).map(
      (entry) => entry.id,
    );
    return this.setups().map((setup, index) => {
      const name = scaleTitle(settings, setup.id);
      const short = shortId(setup.id, ids);
      const role = this.text(
        setup.role === 'all' ? 'SCALE_ROLE.ROW_ALL' : 'SCALE_ROLE.ROW',
        { role: this.text(ROLE_NAME_KEYS[setup.role]) },
      );
      const word = sameId(connectedId, setup.id)
        ? this.text(DEVICE_STATE_WORD.connected)
        : '';
      return {
        id: setup.id,
        name,
        line: `${short} · ${role}`,
        word,
        said: deviceLine(name, short, [role], word).said,
        page: SCALE_SETUP_PAGES[index],
        link: `${DEVICES_PATH}/${SCALE_SETUP_PAGES[index]}`,
      };
    });
  });

  /**
   * "Separate scale for espresso or filter": the search as for the first one, without leaving
   * it, then "Use for" at once. Only a chosen role stores the scale.
   */
  protected async addSecond(): Promise<void> {
    const added = await this.devices.chooseSecondScale();
    if (!added) {
      return;
    }
    const settings = this.settings();
    const first = readSetups(settings)[0];
    const role = await openScaleRoleSheet(
      this.modalCtrl,
      this.translate,
      this.tablet(),
      {
        name: added.title,
        role: undefined,
        otherName: first ? scaleTitle(settings, first.id) : '',
        otherRole: first?.role,
      },
    );
    if (await this.devices.storeSecondScale(added, role)) {
      this.focusScale(added.id);
    }
  }

  /** The row of the new scale in the list; Ionic gives it a moment. */
  private focusScale(id: string): void {
    focusAfterRender(this.injector, () => {
      const row = this.scaleRows().find(
        (scale) => scale.id.toLowerCase() === id.toLowerCase(),
      );
      return row
        ? this.host.nativeElement.querySelector<HTMLElement>(
            `[data-pane-page="${row.page}"]`,
          )
        : null;
    });
  }
}
