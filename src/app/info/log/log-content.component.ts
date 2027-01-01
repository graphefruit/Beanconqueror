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

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { ShareService } from '../../../services/shareService/share-service.service';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SettingsEditor } from '../../settings/settings-editor';

/**
 * The Bluetooth log switch, sharing the log and the way to its entries: on the
 * log page on a phone, beside the hub on a wide tablet.
 */
@Component({
  selector: 'app-log-content',
  templateUrl: './log-content.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ControlDescriptionDirective,
    RowLinkDirective,
    SectionCardComponent,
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
  protected readonly editor = new SettingsEditor();
  // Turns the Bluetooth log on and off with the switch.
  protected readonly devices = inject(DeviceCommands);
  protected readonly settings = this.editor.settings;

  protected readonly viewLink = '/home/profile/info/logs/view';

  public constructor() {
    addIcons({ shareOutline });
  }

  /** The one action of the page; the share service says first what is in the log. */
  public async share(): Promise<void> {
    await this.shareService.shareLogs();
  }
}
