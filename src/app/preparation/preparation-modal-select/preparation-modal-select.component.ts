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
  IonIcon,
  IonItem,
  IonLabel,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSegment,
  IonSegmentButton,
  IonThumbnail,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { wifiOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { byName } from '../../../stores/core/archive-rules';
import {
  inListOrder,
  NO_SORT,
} from '../../../stores/preparations/preparation-list-rules';
import { preparationChoices } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { selectionState, selectResult } from '../../equipment/selection-state';

@Component({
  selector: 'preparation-modal-select',
  templateUrl: './preparation-modal-select.component.html',
  styleUrls: ['./preparation-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    NgTemplateOutlet,
    AsyncImageComponent,
    TranslatePipe,
    FormatDatePipe,
    IonHeader,
    IonContent,
    IonIcon,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonRadioGroup,
    IonCard,
    IonItem,
    IonCheckbox,
    IonRadio,
    IonFooter,
    IonRow,
    IonCol,
    IonThumbnail,
    IonButton,
  ],
})
export class PreparationModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly preparationStore = inject(PreparationStore);
  private readonly brewUsageStore = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;

  public static COMPONENT_ID = 'preparation-modal-select';

  // Set by the preparation overlay directive through the modal's componentProps.
  public readonly multiple = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input<boolean>(false);

  public readonly segment = signal<PREPARATION_SEGMENT>(
    PREPARATION_SEGMENT.OPEN,
  );
  private readonly selection = selectionState(() => this.selectedValues());
  public readonly multipleSelection = this.selection.multipleSelection;
  public readonly radioSelection = this.selection.radioSelection;
  public readonly tick = this.selection.tick;

  private readonly choices = computed(() => {
    const preparations = this.preparationStore.entries();
    const usage = this.brewUsageStore.byPreparation();
    const sorts = this.settings().preparation_sort;
    return this.multiple()
      ? preparationChoices(preparations, usage, sorts, true)
      : // The method of a brew: as the method list shows them, whose first a
        // new brew starts with.
        preparationChoices(
          inListOrder(preparations, usage, sorts.OPEN),
          usage,
          { ...sorts, OPEN: NO_SORT },
          false,
        );
  });
  public readonly openPreparations = computed(() => this.choices().open);
  public readonly archivedPreparations = computed(() => this.choices().archive);
  public readonly showArchive = computed(
    () =>
      this.showFinished() === true && this.archivedPreparations().length > 0,
  );
  protected readonly dateFormat = computed(() => this.settings().date_format);

  constructor() {
    addIcons({ wifiOutline });
  }

  public choose(): void {
    const preparations = this.preparationStore.entries();
    let chosen: typeof preparations;
    if (this.multiple()) {
      // By name, as the brew filter used to leave the shared legacy list
      // sorted.
      chosen = byName(this.selection.ticked(preparations));
    } else {
      const uuid = this.radioSelection();
      chosen = preparations.filter(
        (preparation) => preparation.config.uuid === uuid,
      );
      if (chosen.length === 0) {
        return;
      }
    }
    void this.modalController.dismiss(
      selectResult(chosen),
      undefined,
      PreparationModalSelectComponent.COMPONENT_ID,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      PreparationModalSelectComponent.COMPONENT_ID,
    );
  }
}
