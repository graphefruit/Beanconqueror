import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  OnInit,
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
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../../classes/storedOrReported';
import { Water } from '../../../../classes/water/water';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { PreventCharacterDirective } from '../../../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../../../directive/remove-empty-number.directive';
import { WATER_UNIT } from '../../../../enums/water/waterUnit';
import { WATER_UNIT_TDS } from '../../../../enums/water/waterUnitTds';
import { IWater } from '../../../../interfaces/water/iWater';
import { KeysPipe } from '../../../../pipes/keys';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { WaterCommands } from '../../../../stores/waters/water-commands';
import { toLegacyWater } from '../../../../stores/waters/water.store';

@Component({
  selector: 'app-water-edit',
  templateUrl: './water-edit.component.html',
  styleUrls: ['./water-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    PhotoAddComponent,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TranslatePipe,
    KeysPipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonInput,
    IonCheckbox,
    IonLabel,
    IonTextarea,
    IonRow,
    IonCol,
    IonSelect,
    IonSelectOption,
    IonFooter,
  ],
})
export class WaterEditComponent implements OnInit {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly waterCommands = inject(WaterCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static readonly COMPONENT_ID = 'water-edit';
  public data: Water = new Water();

  public readonly water = input.required<DeepReadonly<IWater>>();
  public waterPropertyEnum = WATER_UNIT;
  public waterPropertyTdsEnum = WATER_UNIT_TDS;

  constructor() {
    addIcons({ informationCircleOutline });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.EDIT,
    );
  }

  public ngOnInit(): void {
    this.data = toLegacyWater(this.water());
  }

  public async edit() {
    if (this.data.name !== '') {
      await this.__edit();
    } else {
      await this.requiredFields.report(this.host);
    }
  }

  public async __edit() {
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.waterCommands.edit(this.data),
      ))
    ) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(this.data);
    this.uiToast.showInfoToast('TOAST_WATER_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }

  public dismiss(): void {
    // Also after saving: a stored entry keeps the files it refers to.
    void this.uiImage.deleteAddedPhotos(this.data);
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      WaterEditComponent.COMPONENT_ID,
    );
  }
}
