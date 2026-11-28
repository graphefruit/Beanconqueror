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
import { addIcons } from 'ionicons';
import { waterOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Brew } from '../../classes/brew/brew';
import { StorageClass } from '../../classes/storageClass';
import WATER_TRACKING from '../../data/tracking/waterTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { WATER_ACTION } from '../../enums/water/waterActions';
import { IWater } from '../../interfaces/water/iWater';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { UIWaterHelper } from '../../services/uiWaterHelper';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { Deletion } from '../../stores/delete-commands';
import { waterSymbol } from '../../stores/waters/water-rules';
import { toLegacyWater } from '../../stores/waters/water.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';

@Component({
  selector: 'water-information-card',
  templateUrl: './water-information-card.component.html',
  styleUrls: ['./water-information-card.component.scss'],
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
export class WaterInformationCardComponent {
  private readonly modalController = inject(ModalController);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiWaterHelper = inject(UIWaterHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiLog = inject(UILog);
  private readonly brewUsageStore = inject(BrewUsageStore);

  public readonly water = input.required<DeepReadonly<IWater>>();

  private readonly usage = computed(() =>
    this.brewUsageStore.byWater().get(this.water().config.uuid),
  );
  /** How many brews were made with the water. */
  public readonly usedTimes = computed(() => this.usage()?.brews ?? 0);
  /** The beverage quantity of its brews, the brew quantity where there is none. */
  public readonly amount = computed(() => this.usage()?.quantity ?? 0);
  protected readonly photos = computed(() => hasPhotos(this.water()));
  protected readonly symbol = computed(() => waterSymbol(this.water().type));

  constructor() {
    addIcons({
      // The symbol of a recipe can be 'water-outline', so it is registered
      // here.
      waterOutline,
    });
  }

  public async show() {
    await this.detail();
  }

  public async showActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'water-popover-actions',
      openedBy: event,
      items: this.buildWaterActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    if (role !== undefined) {
      await this.internalAction(role as WATER_ACTION);
    }
  }

  private buildWaterActions(): PopoverAction[] {
    return [
      popoverAction({
        role: WATER_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: WATER_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: WATER_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.water().finished === false,
      }),
      popoverAction({
        role: WATER_ACTION.SHOW_BREWS,
        translationKey: 'POPOVER_SHOW_BREWS',
        icon: 'beanconqueror-brew',
      }),
      popoverAction({
        role: WATER_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.photos(),
      }),
      popoverAction({
        role: WATER_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalAction(action: WATER_ACTION) {
    switch (action) {
      case WATER_ACTION.DETAIL:
        await this.detail();
        break;
      case WATER_ACTION.EDIT:
        await this.edit();
        break;
      case WATER_ACTION.DELETE:
        await this.delete();
        break;
      case WATER_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case WATER_ACTION.ARCHIVE:
        await this.archive();
        break;
      case WATER_ACTION.SHOW_BREWS:
        await this.showBrews();
        break;
      default:
        break;
    }
  }

  public async showBrews() {
    await this.uiBrewHelper.showAssociatedBrews(
      this.water().config.uuid,
      'water',
    );
  }

  public async archive() {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.ARCHIVE,
    );
    const water = toLegacyWater(this.water());
    water.finished = true;
    await this.uiWaterStorage.update(water);
    this.uiToast.showInfoToast('TOAST_WATER_ARCHIVED_SUCCESSFULLY');
  }

  public async longPressEdit(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.edit();
  }

  public async edit() {
    await this.uiWaterHelper.editWater(toLegacyWater(this.water()));
  }

  public async detail() {
    await this.uiWaterHelper.detailWater(this.water());
  }

  public async showPhoto(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.viewPhotos();
  }
  public async viewPhotos() {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyWater(this.water()));
  }

  public async delete(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'DELETE_WATER_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    const deletion = await this.uiAlert.withLoadingSpinner(
      async (): Promise<Deletion> => {
        this.uiAnalytics.trackEvent(
          WATER_TRACKING.TITLE,
          WATER_TRACKING.ACTIONS.DELETE,
        );
        const shown = StorageClass.getMessagesShown();
        if (await this.__delete()) {
          this.uiToast.showInfoToast('TOAST_WATER_DELETED_SUCCESSFULLY');
          return 'deleted';
        }
        return StorageClass.getMessagesShown() === shown
          ? 'failed'
          : 'reported';
      },
    );
    // After 'reported' the user has been told already.
    if (deletion === 'failed') {
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }

  /**
   * Takes the water out of all brews with one save, then deletes it.
   * Resolves whether the water is gone. The brews keep it when they could
   * not be saved; only when the water could not be deleted after them, it is
   * left without brews and can be deleted again.
   */
  private async __delete(): Promise<boolean> {
    try {
      // An empty list removes nothing but tells whether the waters take
      // writes, before the brews are changed.
      if (!(await this.uiWaterStorage.removeManyByUUID([]))) {
        return false;
      }
      // Copies: the brews of the storage stay as they are when the save
      // fails.
      const uuid = this.water().config.uuid;
      const brews = this.uiBrewStorage
        .getAllEntries()
        .filter((brew) => brew.water === uuid)
        .map((brew) => {
          const changed = new Brew();
          changed.initializeByObject(brew);
          changed.water = '';
          return changed;
        });
      return (
        (await this.uiBrewStorage.updateMany(brews)) &&
        (await this.uiWaterStorage.removeManyByUUID([uuid]))
      );
    } catch (ex) {
      this.uiLog.error('Water - Delete - Unsuccessfully', ex);
      return false;
    }
  }
}
