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
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { eyeOffOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import {
  toolChoices,
  toolsMatching,
} from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';

@Component({
  selector: 'preparation-tool-modal-select',
  templateUrl: './preparation-tool-modal-select.component.html',
  styleUrls: ['./preparation-tool-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonIcon,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonSearchbar,
    SearchbarNameDirective,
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
export class PreparationToolModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly preparationStore = inject(PreparationStore);

  public static COMPONENT_ID = 'preparation-tool-modal-select';

  // Set by the preparation tool overlay directive through the modal's
  // componentProps: the tools of one method, or of several.
  public readonly multiple = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input<boolean>(false);
  public readonly preparationId = input<string | undefined>(undefined);
  public readonly preparationIds = input<readonly string[]>([]);

  public readonly segment = signal<'open' | 'archive'>('open');
  public readonly openSearch = signal('');
  public readonly archiveSearch = signal('');
  /** The ticked tools by uuid, when several can be chosen. */
  public readonly multipleSelection = linkedSignal<Record<string, boolean>>(
    () => Object.fromEntries(this.selectedValues().map((uuid) => [uuid, true])),
  );
  /** The chosen tool, when one can be chosen. */
  public readonly radioSelection = linkedSignal<string | undefined>(
    () => this.selectedValues()[0],
  );

  /** The stored methods asked for; one no longer stored is left out. */
  public readonly preparations = computed(() => {
    const id = this.preparationId();
    const entries = this.preparationStore.entries();
    return (id ? [id] : this.preparationIds()).flatMap((uuid) => {
      const found = entries.find(
        (preparation) => preparation.config.uuid === uuid,
      );
      return found ? [found] : [];
    });
  });
  private readonly tools = computed(() => toolChoices(this.preparations()));
  public readonly openTools = computed(() =>
    toolsMatching(this.tools().open, this.openSearch()),
  );
  public readonly archivedTools = computed(() =>
    toolsMatching(this.tools().archive, this.archiveSearch()),
  );

  constructor() {
    addIcons({ eyeOffOutline });
  }

  public tick(uuid: string, ticked: boolean): void {
    this.multipleSelection.update((selection) => ({
      ...selection,
      [uuid]: ticked,
    }));
  }

  /** In the order of the tools, never in the order of the taps. */
  public choose(): void {
    const all = this.tools().all;
    let chosen: typeof all;
    if (this.multiple()) {
      const selection = this.multipleSelection();
      chosen = all.filter((tool) => selection[tool.config.uuid] === true);
    } else {
      const uuid = this.radioSelection();
      chosen = all.filter((tool) => tool.config.uuid === uuid).slice(0, 1);
      if (chosen.length === 0) {
        return;
      }
    }
    void this.modalController.dismiss(
      {
        selected_values: chosen.map((tool) => tool.config.uuid),
        selected_text: chosen.map((tool) => tool.name).join(', '),
      },
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  }
}
