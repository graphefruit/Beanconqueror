import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonLabel,
  IonRow,
  IonText,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../classes/storedOrReported';
import ROASTING_MACHINE_TRACKING from '../../data/tracking/roastingMachineTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { ROASTING_MACHINE_ACTION } from '../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIImage } from '../../services/uiImage';
import { UIRoastingMachineHelper } from '../../services/uiRoastingMachineHelper';
import { UIToast } from '../../services/uiToast';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteCommands, Deletion } from '../../stores/delete-commands';
import { RoastingMachineCommands } from '../../stores/roasting-machines/roasting-machine-commands';
import { roastTotals } from '../../stores/roasting-machines/roasting-machine-rules';
import { toLegacyRoastingMachine } from '../../stores/roasting-machines/roasting-machine.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';

@Component({
  selector: 'roasting-machine-information-card',
  templateUrl: './roasting-machine-information-card.component.html',
  styleUrls: ['./roasting-machine-information-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    AsyncImageComponent,
    DecimalPipe,
    TranslatePipe,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
    IonLabel,
    IonText,
  ],
})
export class RoastingMachineInformationCardComponent {
  private readonly modalController = inject(ModalController);
  private readonly roastingMachineCommands = inject(RoastingMachineCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly beanStore = inject(BeanStore);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiRoastingMachineHelper = inject(UIRoastingMachineHelper);

  public readonly roastingMachine =
    input.required<DeepReadonly<IRoastingMachine>>();

  private readonly roasts = computed(() =>
    roastTotals(this.beanStore.entries(), this.roastingMachine().config.uuid),
  );
  protected readonly roastCount = computed(() => this.roasts().count);
  protected readonly roastQuantity = computed(() => this.roasts().quantity);
  protected readonly photos = computed(() => hasPhotos(this.roastingMachine()));

  public async show() {
    await this.detail();
  }

  public async showActions(event: Event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'roasting-machine-popover-actions',
      openedBy: event,
      items: this.buildRoastingMachineActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    if (role !== undefined) {
      await this.internalAction(role as ROASTING_MACHINE_ACTION);
    }
  }

  private buildRoastingMachineActions(): PopoverAction[] {
    return [
      popoverAction({
        role: ROASTING_MACHINE_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: ROASTING_MACHINE_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: ROASTING_MACHINE_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.roastingMachine().finished === false,
      }),
      popoverAction({
        role: ROASTING_MACHINE_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.photos(),
      }),
      popoverAction({
        role: ROASTING_MACHINE_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalAction(action: ROASTING_MACHINE_ACTION) {
    switch (action) {
      case ROASTING_MACHINE_ACTION.DETAIL:
        await this.detail();
        break;
      case ROASTING_MACHINE_ACTION.EDIT:
        await this.edit();
        break;
      case ROASTING_MACHINE_ACTION.DELETE:
        await this.delete();
        break;
      case ROASTING_MACHINE_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case ROASTING_MACHINE_ACTION.ARCHIVE:
        await this.archive();
        break;
      default:
        break;
    }
  }

  public async archive(): Promise<void> {
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.ARCHIVE,
    );
    const uuid = this.roastingMachine().config.uuid;
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.roastingMachineCommands.archive(uuid),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_ROASTING_MACHINE_ARCHIVED_SUCCESSFULLY');
  }

  public async longPressEditRoastingMachine(event: Event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.edit();
  }

  public async edit() {
    await this.uiRoastingMachineHelper.editRoastingMachine(
      this.roastingMachine(),
    );
  }

  public async detail() {
    await this.uiRoastingMachineHelper.detailRoastingMachine(
      this.roastingMachine(),
    );
  }

  public async showPhoto(event: Event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.viewPhotos();
  }

  public async viewPhotos() {
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(
      toLegacyRoastingMachine(this.roastingMachine()),
    );
  }

  public async delete(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'DELETE_ROASTING_MACHINE_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }
    const uuid = this.roastingMachine().config.uuid;
    const deletion = await this.uiAlert.withLoadingSpinner(
      async (): Promise<Deletion> => {
        this.uiAnalytics.trackEvent(
          ROASTING_MACHINE_TRACKING.TITLE,
          ROASTING_MACHINE_TRACKING.ACTIONS.DELETE,
        );
        const result = await this.deleteCommands.deleteRoastingMachine(uuid);
        if (result === 'deleted') {
          this.uiToast.showInfoToast(
            'TOAST_ROASTING_MACHINE_DELETED_SUCCESSFULLY',
          );
        }
        return result;
      },
    );
    // After 'reported' the user has been told already.
    if (deletion === 'failed') {
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }
}
