import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { shareOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { RowLinkDirective } from '../../../directive/row-link.directive';
import { ShareService } from '../../../services/shareService/share-service.service';
import { DEVICE_LOGS } from '../../../stores/settings/settings-rules';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsDevices } from '../../settings/settings-devices';
import { SettingsEditor } from '../../settings/settings-editor';

/**
 * The device log switches, sharing the log and the way to its entries: on the
 * log page on a phone, beside the hub on a wide tablet.
 */
@Component({
  selector: 'app-log-content',
  templateUrl: './log-content.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RowLinkDirective,
    SectionTitleComponent,
    TranslatePipe,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonButton,
    IonIcon,
  ],
})
export class LogContentComponent {
  private readonly shareService = inject(ShareService);
  private readonly editor = new SettingsEditor();
  // Turns the device log on and off with the switches.
  private readonly devices = new SettingsDevices(this.editor);
  protected readonly settings = this.editor.settings;
  /** The four log switches in one place; the device pages link here. */
  protected readonly deviceLogs = DEVICE_LOGS;

  protected readonly viewLink = '/home/profile/info/logs/view';

  public constructor() {
    addIcons({ shareOutline });
  }

  /** The one action of the page; the share service says first what is in the log. */
  public async share(): Promise<void> {
    await this.shareService.shareLogs();
  }

  protected async switchLog(
    field: (typeof DEVICE_LOGS)[number]['field'],
    on: boolean,
  ): Promise<void> {
    await this.devices.changeLog({ [field]: on });
  }
}
