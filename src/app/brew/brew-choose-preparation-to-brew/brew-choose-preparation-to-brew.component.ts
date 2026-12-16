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

import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { ItemButtonDirective } from '../../../directive/item-button.directive';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { lastUseOf } from '../../../stores/brews/brew-usage-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { inListOrder } from '../../../stores/preparations/preparation-list-rules';
import { hasDeviceConnection } from '../../../stores/preparations/preparation-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

/** A method to choose, with when it was used last (undefined: never). */
interface PreparationChoice {
  readonly preparation: DeepReadonly<IPreparation>;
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
  private readonly preparations = inject(PreparationStore).entries;
  private readonly usage = inject(BrewUsageStore).byPreparation;
  private readonly settings = inject(SettingsStore).settings;

  public static COMPONENT_ID: string = 'brew-choose-preparation-to-brew';

  protected readonly dateFormat = computed(() => this.settings().date_format);

  /** The current methods in the order of the preparation list. */
  protected readonly choices = computed((): PreparationChoice[] => {
    const usage = this.usage();
    return inListOrder(
      this.preparations(),
      usage,
      this.settings().preparation_sort.OPEN,
    )
      .filter((preparation) => preparation.finished !== true)
      .map((preparation) => ({
        preparation,
        hasDeviceConnection: hasDeviceConnection(preparation),
        lastUsed: lastUseOf(usage.get(preparation.config.uuid)),
      }));
  });

  constructor() {
    addIcons({ wifiOutline });
  }

  /** The brew form gets the chosen method as a method instance of its own. */
  public choosePreparation(_prep: DeepReadonly<IPreparation>) {
    void this.modalController.dismiss(
      {
        dismissed: true,
        preparation: toLegacyPreparation(_prep),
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
