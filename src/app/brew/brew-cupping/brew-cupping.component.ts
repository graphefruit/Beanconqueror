import { KeyValuePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRow,
  IonSegment,
  IonSegmentButton,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { storedOrReported } from '../../../classes/storedOrReported';
import { CuppingRadarComponent } from '../../../components/cupping-radar/cupping-radar.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { IconButtonDirective } from '../../../directive/icon-button.directive';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { ICupping } from '../../../interfaces/cupping/iCupping';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { StoredBrew } from '../../../stores/brews/brew-overview-rules';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import {
  BrewFlavorPickerComponent,
  FlavorPickerResult,
} from '../brew-flavor-picker/brew-flavor-picker.component';

@Component({
  selector: 'brew-cupping',
  templateUrl: './brew-cupping.component.html',
  styleUrls: ['./brew-cupping.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    CuppingRadarComponent,
    KeyValuePipe,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    IconButtonDirective,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonCard,
    IonItem,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BrewCuppingComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly beanStore = inject(BeanStore);
  private readonly uiLog = inject(UILog);
  private readonly uiAlert = inject(UIAlert);
  private readonly brewCommands = inject(BrewCommands);
  private readonly beanCommands = inject(BeanCommands);

  public static readonly COMPONENT_ID = 'brew-cup';
  public readonly segment = signal('flavor');

  public data: Bean | Brew = undefined;
  private saving = false;
  // What the dialog shows; every change also lands in `data`, which is saved.
  public readonly flavor = signal<IFlavor | undefined>(undefined);
  public readonly cupping = signal<ICupping | undefined>(undefined);

  public readonly brew = input<IBrew>();
  public readonly bean = input<IBean>();

  constructor() {
    // Moved from ionViewDidEnter, because of Ionic issues with ion-range
    addIcons({ addOutline, trashOutline });
  }

  public deleteCustomFlavor(_index: number) {
    const flavor = this.data.cupped_flavor;
    this.setFlavor({
      ...flavor,
      custom_flavors: flavor.custom_flavors.filter((_, i) => i !== _index),
    });
  }
  public deletePredefinedFlavor(_key: string) {
    const predefined = { ...this.data.cupped_flavor.predefined_flavors };
    delete predefined[_key];
    this.setFlavor({
      ...this.data.cupped_flavor,
      predefined_flavors: predefined,
    });
  }

  public setCupping(_cupping: ICupping) {
    this.data.cupping = _cupping;
    this.cupping.set(_cupping);
  }

  public async tasteFlavors() {
    const modal = await this.modalController.create({
      component: BrewFlavorPickerComponent,
      id: BrewFlavorPickerComponent.COMPONENT_ID,
      componentProps: { flavor: this.data.cupped_flavor },
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<
      FlavorPickerResult | { dismissed: true }
    >();
    if (data !== undefined && 'customFlavors' in data) {
      this.setFlavor({
        custom_flavors: data.customFlavors,
        predefined_flavors: data.selectedFlavors,
      });
    }
  }

  public ionViewWillEnter() {
    if (this.brew()) {
      this.uiAnalytics.trackEvent(
        BREW_TRACKING.TITLE,
        BREW_TRACKING.ACTIONS.CUPPING,
      );
      // Brews have no store with reads by uuid yet.
      const stored = this.uiBrewStorage.getByUUID(this.brew().config.uuid);
      this.data = stored && toLegacyBrew(stored as StoredBrew);
    } else {
      this.uiAnalytics.trackEvent(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.CUPPING,
      );
      const stored = this.beanStore.byUuid().get(this.bean().config.uuid);
      this.data = stored && toLegacyBean(stored);
    }
    if (this.data === undefined) {
      this.uiLog.error('BrewCuppingComponent - entry not found, closing');
      void this.dismiss();
      return;
    }
    this.flavor.set(this.data.cupped_flavor);
    this.cupping.set(this.data.cupping);
  }

  private setFlavor(_flavor: IFlavor) {
    this.data.cupped_flavor = _flavor;
    this.flavor.set(_flavor);
  }

  /** Stays open when the cupping was not saved, so nothing of it is lost. */
  public async updateBrew() {
    if (this.saving) {
      return;
    }
    this.saving = true;
    const { config, cupping, cupped_flavor } = this.data;
    const commands =
      this.data instanceof Brew ? this.brewCommands : this.beanCommands;
    const saved = await storedOrReported(this.uiAlert, () =>
      commands.setCupping(config.uuid, cupping, cupped_flavor),
    ).finally(() => (this.saving = false));
    if (!saved) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_BREW_EDITED_SUCCESSFULLY');
    this.dismiss();
  }

  public async dismiss() {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewCuppingComponent.COMPONENT_ID,
    );
  }
}
