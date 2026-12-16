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
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  IonTextarea,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RoastingMachine } from '../../../../classes/roasting-machine/roasting-machine';
import { storedOrReported } from '../../../../classes/storedOrReported';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import ROASTING_MACHINE_TRACKING from '../../../../data/tracking/roastingMachineTracking';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { RoastingMachineCommands } from '../../../../stores/roasting-machines/roasting-machine-commands';
import { toLegacyRoastingMachine } from '../../../../stores/roasting-machines/roasting-machine.store';

@Component({
  selector: 'app-roasting-machine-edit',
  templateUrl: './roasting-machine-edit.component.html',
  styleUrls: ['./roasting-machine-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    PhotoAddComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonContent,
    IonCard,
    IonItem,
    IonInput,
    IonCheckbox,
    IonLabel,
    IonTextarea,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class RoastingMachineEditComponent implements OnInit {
  private readonly requiredFields = inject(RequiredFields);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modalController = inject(ModalController);
  private readonly roastingMachineCommands = inject(RoastingMachineCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);

  public static COMPONENT_ID: string = 'roasting-machine-edit';

  public data: RoastingMachine = new RoastingMachine();

  public readonly roastingMachine =
    input.required<DeepReadonly<IRoastingMachine>>();

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.EDIT,
    );
  }

  public async edit(form: { valid: boolean | null }) {
    if (form.valid) {
      await this.__edit();
    } else {
      await this.requiredFields.report(this.host);
    }
  }

  public async __edit() {
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.roastingMachineCommands.edit(this.data),
      ))
    ) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(this.data);
    this.uiToast.showInfoToast('TOAST_ROASTING_MACHINE_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }

  public dismiss(): void {
    // Also after saving: a stored entry keeps the files it refers to.
    void this.uiImage.deleteAddedPhotos(this.data);
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      RoastingMachineEditComponent.COMPONENT_ID,
    );
  }
  public ngOnInit(): void {
    this.data = toLegacyRoastingMachine(this.roastingMachine());
  }
}
