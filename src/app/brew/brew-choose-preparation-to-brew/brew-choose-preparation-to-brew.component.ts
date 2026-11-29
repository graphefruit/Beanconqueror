import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { wifiOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { ItemButtonDirective } from '../../../directive/item-button.directive';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { PreparationSortFilterHelperService } from '../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import {
  BrewUsageStore,
  lastUseOf,
} from '../../../stores/brews/brew-usage.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

/** A method to choose, with when it was used last (undefined: never). */
interface PreparationChoice {
  readonly preparation: Preparation;
  readonly hasDeviceConnection: boolean;
  readonly lastUsed: number | undefined;
}

@Component({
  selector: 'app-brew-choose-preparation-to-brew',
  templateUrl: './brew-choose-preparation-to-brew.component.html',
  styleUrls: ['./brew-choose-preparation-to-brew.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    FormatDatePipe,
    ItemButtonDirective,
    IonHeader,
    IonContent,
    IonItem,
    IonIcon,
    SheetCloseButtonComponent,
  ],
})
export class BrewChoosePreparationToBrewComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly usage = inject(BrewUsageStore).byPreparation;
  private readonly settings = inject(SettingsStore).settings;
  private readonly preparationSortFilterHelperService = inject(
    PreparationSortFilterHelperService,
  );

  public static COMPONENT_ID: string = 'brew-choose-preparation-to-brew';

  protected readonly dateFormat = computed(() => this.settings().date_format);

  /**
   * The current methods in the order of the preparation list. The brew form
   * gets the chosen one as a method instance, so these are read once from
   * the storage; the brews follow the store.
   */
  private readonly preparations = this.getPreparationMethods();

  protected readonly choices = computed((): PreparationChoice[] => {
    const usage = this.usage();
    return this.preparations.map((preparation) => ({
      preparation,
      hasDeviceConnection: preparation.hasDeviceConnection(),
      lastUsed: lastUseOf(usage.get(preparation.config.uuid)),
    }));
  });

  constructor() {
    addIcons({ wifiOutline });
  }

  private getPreparationMethods(): Preparation[] {
    const allEntries = this.uiPreparationStorage.getAllEntries();
    if (!allEntries?.length) {
      return [];
    }
    return this.preparationSortFilterHelperService.initializePreparationsView(
      PREPARATION_SEGMENT.OPEN,
      allEntries,
      '',
      this.settings().preparation_sort.OPEN,
    );
  }

  public choosePreparation(_prep: Preparation) {
    void this.modalController.dismiss(
      {
        dismissed: true,
        preparation: _prep,
      },
      undefined,
      BrewChoosePreparationToBrewComponent.COMPONENT_ID,
    );
  }
  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewChoosePreparationToBrewComponent.COMPONENT_ID,
    );
  }
}
