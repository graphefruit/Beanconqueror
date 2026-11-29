import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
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
import { Settings } from '../../../classes/settings/settings';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { PreparationSortFilterHelperService } from '../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';

@Component({
  selector: 'app-brew-choose-preparation-to-brew',
  templateUrl: './brew-choose-preparation-to-brew.component.html',
  styleUrls: ['./brew-choose-preparation-to-brew.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TranslatePipe,
    FormatDatePipe,
    IonHeader,
    IonContent,
    IonItem,
    IonIcon,
    SheetCloseButtonComponent,
  ],
})
export class BrewChoosePreparationToBrewComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly usage = inject(BrewUsageStore).byPreparation;
  private readonly uiHelper = inject(UIHelper);
  private readonly uiSettings = inject(UISettingsStorage);
  private readonly preparationSortFilterHelperService = inject(
    PreparationSortFilterHelperService,
  );

  public static COMPONENT_ID: string = 'brew-choose-preparation-to-brew';
  public settings: Settings;

  public preparationMethods: Array<Preparation> = [];

  constructor() {
    this.settings = this.uiSettings.getSettings();
    addIcons({ wifiOutline });
  }

  public ngOnInit() {
    this.preparationMethods = this.getPreparationMethods();
  }

  public getPreparationMethods(): Array<Preparation> {
    const allEntries = this.uiPreparationStorage.getAllEntries();

    if (allEntries && allEntries.length > 0) {
      const filterPreparations: Preparation[] =
        this.preparationSortFilterHelperService.initializePreparationsView(
          PREPARATION_SEGMENT.OPEN,
          allEntries,
          '',
          this.settings.preparation_sort.OPEN,
        );

      return filterPreparations;
    } else {
      return [];
    }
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

  public lastUsed(_preparation: Preparation): number {
    const lastBrew = this.usage().get(_preparation.config.uuid)?.lastBrew;
    const config = lastBrew?.config as { unix_timestamp?: number } | null;
    return config?.unix_timestamp ?? -1;
  }

  public getBrewsCount(_preparation: Preparation): number {
    return this.usage().get(_preparation.config.uuid)?.brews ?? 0;
  }
}
