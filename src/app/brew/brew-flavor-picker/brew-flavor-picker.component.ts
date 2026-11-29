import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonRow,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CuppingFlavorsComponent } from '../../../components/cupping-flavors/cupping-flavors.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { pickedFlavors } from '../../../stores/cupping/cupping-rules';

/** What the picker hands back on "Save". */
export interface FlavorPickerResult {
  customFlavors: string[];
  selectedFlavors: IFlavor['predefined_flavors'];
}

@Component({
  selector: 'app-brew-flavor-picker',
  templateUrl: './brew-flavor-picker.component.html',
  styleUrls: ['./brew-flavor-picker.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CuppingFlavorsComponent,
    DisableDoubleClickDirective,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BrewFlavorPickerComponent {
  private readonly modalController = inject(ModalController);

  public static COMPONENT_ID = 'brew-flavor-picker';
  public readonly flavor = input.required<IFlavor>();

  protected readonly picked = linkedSignal(() =>
    pickedFlavors(
      this.flavor().predefined_flavors,
      this.flavor().custom_flavors,
      '',
    ),
  );

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewFlavorPickerComponent.COMPONENT_ID,
    );
  }

  public setFlavors(): void {
    const picked = this.picked();
    const result: FlavorPickerResult = {
      customFlavors: picked.custom_flavors,
      selectedFlavors: picked.predefined_flavors,
    };
    void this.modalController.dismiss(
      result,
      undefined,
      BrewFlavorPickerComponent.COMPONENT_ID,
    );
  }
}
