import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  viewChild,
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
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import GREEN_BEAN_TRACKING from '../../data/tracking/greenBeanTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { FormatDatePipe } from '../../pipes/formatDate';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIGreenBeanHelper } from '../../services/uiGreenBeanHelper';
import { UIImage } from '../../services/uiImage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteCommands } from '../../stores/delete-commands';
import { deleteBeanQuestion } from '../../stores/delete-rules';
import { GreenBeanCommands } from '../../stores/green-beans/green-bean-commands';
import { roastUse } from '../../stores/green-beans/green-bean-rules';
import { toLegacyGreenBean } from '../../stores/green-beans/green-bean.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';

@Component({
  selector: 'green-bean-information',
  templateUrl: './green-bean-information.component.html',
  styleUrls: ['./green-bean-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    NgxStarsModule,
    StarsNameDirective,
    AsyncImageComponent,
    DecimalPipe,
    TranslatePipe,
    FormatDatePipe,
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
export class GreenBeanInformationComponent {
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly greenBeanCommands = inject(GreenBeanCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiImage = inject(UIImage);
  private readonly uiGreenBeanHelper = inject(UIGreenBeanHelper);

  public readonly greenBean = input.required<DeepReadonly<IGreenBean>>();

  private readonly greenBeanRating = viewChild('greenBeanRating', {
    read: NgxStarsComponent,
  });

  protected readonly dateFormat = computed(
    () => this.settingsStore.settings().date_format,
  );
  protected readonly roasts = computed(() =>
    roastUse(this.beanStore.entries(), this.greenBean().config.uuid),
  );
  protected readonly photos = computed(() => hasPhotos(this.greenBean()));

  public constructor() {
    // The stars take their input only when they are created.
    effect(() => {
      this.greenBeanRating()?.setRating(this.greenBean().rating);
    });
  }

  public async showGreenBean() {
    await this.detailBean();
  }

  public async showBeanActions(event: Event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'green-bean-popover-actions',
      openedBy: event,
      items: this.buildGreenBeanActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    if (role !== undefined) {
      await this.internalBeanAction(role as GREEN_BEAN_ACTION);
    }
  }

  private buildGreenBeanActions(): PopoverAction[] {
    return [
      popoverAction({
        role: GREEN_BEAN_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.TRANSFER_ROAST,
        translationKey: 'TRANSFER_ROAST',
        icon: 'flame-outline',
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.REPEAT,
        translationKey: 'REPEAT',
        icon: 'beanconqueror-repeat',
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.BEANS_CONSUMED,
        translationKey: 'BEANS_CONSUMED',
        icon: 'beanconqueror-finished',
        visible: this.greenBean().finished === false,
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.photos(),
      }),
      popoverAction({
        role: GREEN_BEAN_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  private async internalBeanAction(action: GREEN_BEAN_ACTION) {
    switch (action) {
      case GREEN_BEAN_ACTION.DETAIL:
        await this.detailBean();
        break;
      case GREEN_BEAN_ACTION.REPEAT:
        await this.repeatBean();
        break;
      case GREEN_BEAN_ACTION.EDIT:
        await this.editBean();
        break;
      case GREEN_BEAN_ACTION.DELETE:
        await this.deleteBean();
        break;
      case GREEN_BEAN_ACTION.BEANS_CONSUMED:
        await this.beansConsumed();
        break;
      case GREEN_BEAN_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case GREEN_BEAN_ACTION.TRANSFER_ROAST:
        await this.transferRoast();
        break;
      default:
        break;
    }
  }

  public async detailBean() {
    await this.uiGreenBeanHelper.detailGreenBean(this.greenBean());
  }

  public async showPhoto(event: Event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.viewPhotos();
  }

  public async viewPhotos() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyGreenBean(this.greenBean()));
  }

  public async transferRoast() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.TRANSFER_ROAST,
    );
    await this.uiBeanHelper.addRoastedBean(toLegacyGreenBean(this.greenBean()));
  }

  public async beansConsumed() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.ARCHIVE,
    );
    const uuid = this.greenBean().config.uuid;
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.greenBeanCommands.archive(uuid),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_GREEN_BEAN_ARCHIVED_SUCCESSFULLY');
    await this.resetSettings();
  }

  private async resetSettings() {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    settings.resetFilter();
    await this.uiSettingsStorage.saveSettings(settings);
  }

  public async longPressEditBean(event: Event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.editBean();
  }

  public async editBean() {
    await this.uiGreenBeanHelper.editGreenBean(this.greenBean());
  }

  public async deleteBean(): Promise<void> {
    const uuid = this.greenBean().config.uuid;
    const [question, ...kept] = deleteBeanQuestion(
      'DELETE_GREEN_BEAN_QUESTION',
      this.deleteCommands.beanBrewCounts('greenBean', uuid),
    );
    const choice =
      kept.length === 0
        ? await this.uiAlert.showConfirm(
            question.key,
            'SURE_QUESTION',
            true,
            question.params,
          )
        : await this.uiAlert.showConfirmOfTexts(
            [question, ...kept],
            'SURE_QUESTION',
          );
    if (choice !== 'YES') {
      return;
    }

    const deletion = await this.uiAlert.withLoadingSpinner(async () => {
      this.uiAnalytics.trackEvent(
        GREEN_BEAN_TRACKING.TITLE,
        GREEN_BEAN_TRACKING.ACTIONS.DELETE,
      );
      const result = await this.deleteCommands.deleteGreenBean(uuid);
      if (result === 'deleted') {
        this.uiToast.showInfoToast('TOAST_GREEN_BEAN_DELETED_SUCCESSFULLY');
        await this.resetSettings();
      }
      return result;
    }, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
    // After 'reported' the user has been told already.
    if (deletion === 'failed') {
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }

  public async repeatBean() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.REPEAT,
    );

    await this.uiGreenBeanHelper.repeatGreenBean(this.greenBean());
  }
}
