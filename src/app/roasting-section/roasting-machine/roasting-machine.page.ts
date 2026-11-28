import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { RoastingMachineInformationCardComponent } from '../../../components/roasting-machine-information-card/roasting-machine-information-card.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { UIRoastingMachineHelper } from '../../../services/uiRoastingMachineHelper';
import {
  byArchive,
  byName,
  RoastingMachineSegment,
} from '../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'app-roasting-machine',
  templateUrl: './roasting-machine.page.html',
  styleUrls: ['./roasting-machine.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    RoastingMachineInformationCardComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderButtonComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonIcon,
  ],
})
export class RoastingMachinePage {
  private readonly roastingMachineStore = inject(RoastingMachineStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiRoastingMachineHelper = inject(UIRoastingMachineHelper);

  public readonly segment = signal<RoastingMachineSegment>('open');
  // The archive follows the setting of the grinders, as it always has.
  public readonly showArchive = computed(
    () => this.settings().show_archived_mills,
  );
  private readonly lists = computed(() =>
    byArchive(byName(this.roastingMachineStore.entries())),
  );
  /** The machines of the segment shown, by name. */
  public readonly roastingMachines = computed(
    () => this.lists()[this.segment()],
  );

  public async add(): Promise<void> {
    await this.uiRoastingMachineHelper.addRoastingMachine();
  }
}

export default RoastingMachinePage;
