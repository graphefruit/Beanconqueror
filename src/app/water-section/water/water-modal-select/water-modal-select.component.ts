import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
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
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { TabPanelDirective } from '../../../../directive/tab-panel.directive';
import { byName } from '../../../../stores/core/archive-rules';
import { listPicture } from '../../../../stores/core/list-picture';
import {
  waterLists,
  waterPicture,
} from '../../../../stores/waters/water-rules';
import { WaterStore } from '../../../../stores/waters/water.store';
import {
  selectionState,
  selectResult,
} from '../../../equipment/selection-state';

@Component({
  selector: 'app-water-modal-select',
  templateUrl: './water-modal-select.component.html',
  styleUrls: ['./water-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TabPanelDirective,
    ThumbComponent,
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

  public static COMPONENT_ID = 'water-modal-select';

  // Set by the water overlay directive through the modal's componentProps.
  public readonly multiple = input<boolean>(false);
  public readonly showFinished = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);

  public readonly segment = signal<'open' | 'archive'>('open');
  private readonly selection = selectionState(() => this.selectedValues());
  public readonly multipleSelection = this.selection.multipleSelection;
  public readonly radioSelection = this.selection.radioSelection;
  public readonly tick = this.selection.tick;

  private readonly choices = computed(() =>
    waterLists(this.waterStore.entries()),
  );
  public readonly openWaters = computed(() => this.choices().open);
  public readonly archivedWaters = computed(() => this.choices().archive);
  public readonly showArchive = computed(
    () => this.showFinished() === true && this.archivedWaters().length > 0,
  );

  /** What stands before each name: its photo, the pack of its profile or a drop. */
  protected readonly pictures = computed(
    () =>
      new Map(
        this.waterStore
          .entries()
          .map((water) => [
            water.config.uuid,
            listPicture(waterPicture(water.type), water),
          ]),
      ),
  );

  public choose(): void {
    const waters = this.waterStore.entries();
    let chosen: typeof waters;
    if (this.multiple()) {
      // By name like the list.
      chosen = byName(this.selection.ticked(waters));
    } else {
      const uuid = this.radioSelection();
      chosen = waters.filter((water) => water.config.uuid === uuid);
      if (chosen.length === 0) {
        return;
      }
    }
    void this.modalController.dismiss(
      selectResult(chosen),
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
