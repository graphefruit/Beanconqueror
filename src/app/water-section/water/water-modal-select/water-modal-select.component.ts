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
import {
  waterLists,
  watersByName,
} from '../../../../stores/waters/water-rules';
import { WaterStore } from '../../../../stores/waters/water.store';

@Component({
  selector: 'app-water-modal-select',
  templateUrl: './water-modal-select.component.html',
  styleUrls: ['./water-modal-select.component.scss'],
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
  ],
})
export class WaterModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly waterStore = inject(WaterStore);

  public static COMPONENT_ID = 'water-model-select';

  // Set by the water overlay directive through the modal's componentProps.
  public readonly multiple = input<boolean>(false);
  public readonly showFinished = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);

  public readonly segment = signal<'open' | 'archive'>('open');
  /** The ticked waters by uuid, when several can be chosen. */
  public readonly multipleSelection = linkedSignal<Record<string, boolean>>(
    () => Object.fromEntries(this.selectedValues().map((uuid) => [uuid, true])),
  );
  /** The chosen water, when one can be chosen. */
  public readonly radioSelection = linkedSignal<string | undefined>(
    () => this.selectedValues()[0],
  );

  private readonly choices = computed(() =>
    waterLists(this.waterStore.entries()),
  );
  public readonly openWaters = computed(() => this.choices().open);
  public readonly archivedWaters = computed(() => this.choices().archive);
  public readonly showArchive = computed(
    () => this.showFinished() === true && this.archivedWaters().length > 0,
  );

  public tick(uuid: string, ticked: boolean): void {
    this.multipleSelection.update((selection) => ({
      ...selection,
      [uuid]: ticked,
    }));
  }

  public choose(): void {
    const waters = this.waterStore.entries();
    let chosen: typeof waters;
    if (this.multiple()) {
      const selection = this.multipleSelection();
      // By name like the list, never in the order of the taps.
      chosen = watersByName(
        waters.filter((water) => selection[water.config.uuid] === true),
      );
    } else {
      const uuid = this.radioSelection();
      chosen = waters.filter((water) => water.config.uuid === uuid);
      if (chosen.length === 0) {
        return;
      }
    }
    void this.modalController.dismiss(
      {
        selected_values: chosen.map((water) => water.config.uuid),
        selected_text: chosen.map((water) => water.name).join(', '),
      },
      undefined,
      WaterModalSelectComponent.COMPONENT_ID,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      WaterModalSelectComponent.COMPONENT_ID,
    );
  }
}
