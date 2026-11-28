import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import {
  IonCard,
  IonCardContent,
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonIcon,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { environment } from '../../../environments/environment';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { offeredPreparationTypes } from '../../../stores/preparations/preparation-rules';
import { PreparationAddTypeComponent } from '../preparation-add-type/preparation-add-type.component';

@Component({
  selector: 'preparation-add',
  templateUrl: './preparation-add.component.html',
  styleUrls: ['./preparation-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonContent,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardContent,
    IonIcon,
    IonFooter,
  ],
})
export class PreparationAddComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static COMPONENT_ID = 'preparation-add';
  protected readonly types = offeredPreparationTypes(
    environment.FEATURES_ACTIVE,
  );

  public readonly hide_toast_message = input(false);

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.ADD,
    );
  }

  public async choosePreparation(_prepType: PREPARATION_TYPES) {
    //Animated false, else backdrop would sometimes not disappear and stay until user touches again.
    const modal = await this.modalController.create({
      component: PreparationAddTypeComponent,
      cssClass: 'popover-actions',
      animated: true,
      id: PreparationAddTypeComponent.COMPONENT_ID,
      componentProps: {
        type: _prepType,
        hide_toast_message: this.hide_toast_message(),
      },
      breakpoints: [0, 0.25, 0.5, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    await modal.present();
    const { data } = await modal.onDidDismiss();
    if (data?.added === true) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.ADD_FINISH,
      );
      await this.dismiss();
    }
  }

  public async dismiss() {
    await this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationAddComponent.COMPONENT_ID,
    );
  }
}
