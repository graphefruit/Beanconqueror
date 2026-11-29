import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonChip,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonLabel,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { DeepReadonly } from '../../../stores/core/read-only';
import { toolUses } from '../../../stores/preparations/preparation-rules';

@Component({
  selector: 'app-preparation-detail',
  templateUrl: './preparation-detail.component.html',
  styleUrls: ['./preparation-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonContent,
    IonCard,
    IonItem,
    IonLabel,
    IonChip,
    IonBadge,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class PreparationDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID: string = 'preparation-detail';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  protected readonly PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  /** The tools with the number of brews made with each. */
  protected readonly tools = computed(() => {
    const preparation = this.preparation();
    const uses = toolUses(preparation, this.uiBrewStorage.getRawEntries());
    return preparation.tools.map((tool) => ({
      name: tool.name,
      uses: uses.get(tool.config.uuid) ?? 0,
    }));
  });

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.DETAIL,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationDetailComponent.COMPONENT_ID,
    );
  }
}
