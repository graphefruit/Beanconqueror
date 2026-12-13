import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { TabPanelDirective } from '../../../../directive/tab-panel.directive';
import { ListSegment } from '../../../../stores/core/archive-list';
import { byArchive } from '../../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';

@Component({
  selector: 'app-roasting-machine-modal-select',
  templateUrl: './roasting-machine-modal-select.component.html',
  styleUrls: ['./roasting-machine-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonItem,
    IonCheckbox,
    IonRadioGroup,
    IonRadio,
    IonFooter,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
  ],
})
export class RoastingMachineModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly roastingMachineStore = inject(RoastingMachineStore);

  public static COMPONENT_ID = 'roasting-machine-modal-select';

  // Set by the roasting machine overlay directive through the modal's
  // componentProps.
  public readonly multiple = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input<boolean>(false);

  public readonly segment = signal<ListSegment>('open');
  /** The ticked machines by uuid, when several can be chosen. */
  public readonly multipleSelection = linkedSignal<Record<string, boolean>>(
    () => Object.fromEntries(this.selectedValues().map((uuid) => [uuid, true])),
  );
  /** The chosen machine, when one can be chosen. */
  public readonly radioSelection = linkedSignal<string | undefined>(
    () => this.selectedValues()[0],
  );

  /** In stored order, unlike the machine page. */
  private readonly lists = computed(() =>
    byArchive(this.roastingMachineStore.entries()),
  );
  public readonly openEntries = computed(() => this.lists().open);
  public readonly archivedEntries = computed(() => this.lists().archive);
  public readonly showArchive = computed(
    () => this.showFinished() === true && this.archivedEntries().length > 0,
  );

  public tick(uuid: string, ticked: boolean): void {
    this.multipleSelection.update((selection) => ({
      ...selection,
      [uuid]: ticked,
    }));
  }

  public choose(): void {
    const machines = this.roastingMachineStore.entries();
    let chosen: typeof machines;
    if (this.multiple()) {
      const selection = this.multipleSelection();
      chosen = machines.filter(
        (machine) => selection[machine.config.uuid] === true,
      );
    } else {
      const uuid = this.radioSelection();
      chosen = machines.filter((machine) => machine.config.uuid === uuid);
      if (chosen.length === 0) {
        return;
      }
    }
    void this.modalController.dismiss(
      {
        selected_values: chosen.map((machine) => machine.config.uuid),
        selected_text: chosen.map((machine) => machine.name).join(', '),
      },
      undefined,
      RoastingMachineModalSelectComponent.COMPONENT_ID,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      RoastingMachineModalSelectComponent.COMPONENT_ID,
    );
  }
}
