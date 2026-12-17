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

import { RoastOpener } from '../../app/roasting-section/roast/roast-opener';
import { storedOrReported } from '../../classes/storedOrReported';
import GREEN_BEAN_TRACKING from '../../data/tracking/greenBeanTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { StarsNameDirective } from '../../directive/stars-name.directive';
import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { FormatDatePipe } from '../../pipes/formatDate';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIGreenBeanHelper } from '../../services/uiGreenBeanHelper';
import { UIImage } from '../../services/uiImage';
import { UIToast } from '../../services/uiToast';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteCommands } from '../../stores/delete-commands';
import { confirmAndDelete } from '../../stores/delete-flow';
import { deleteBeanQuestion } from '../../stores/delete-rules';
import { GreenBeanCommands } from '../../stores/green-beans/green-bean-commands';
import { roastUse } from '../../stores/green-beans/green-bean-rules';
import { toLegacyGreenBean } from '../../stores/green-beans/green-bean.store';
import { SettingsCommands } from '../../stores/settings/settings-commands';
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
  private readonly roastOpener = inject(RoastOpener);
  private readonly beanStore = inject(BeanStore);
  private readonly greenBeanCommands = inject(GreenBeanCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);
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
        role: GREEN_BEAN_ACTION.UNARCHIVE,
        translationKey: 'BEANS_UNARCHIVE',
        icon: 'arrow-undo-outline',
        visible: this.greenBean().finished === true,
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
      case GREEN_BEAN_ACTION.UNARCHIVE:
        await this.unarchive();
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
    await this.roastOpener.record(this.greenBean());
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

  public async unarchive() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.UNARCHIVE,
    );
    const uuid = this.greenBean().config.uuid;
    if (
      await storedOrReported(this.uiAlert, () =>
        this.greenBeanCommands.unarchive(uuid),
      )
    ) {
      void this.uiToast.showInfoToast(
        'TOAST_GREEN_BEAN_UNARCHIVED_SUCCESSFULLY',
      );
    }
  }

  private async resetSettings() {
    await this.settingsCommands.resetFilters();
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
    await confirmAndDelete(
      { alert: this.uiAlert, toast: this.uiToast },
      {
        question: deleteBeanQuestion(
          'DELETE_GREEN_BEAN_QUESTION',
          this.deleteCommands.beanBrewCounts('greenBean', uuid),
          this.settingsStore.settings().language,
        ),
        track: () =>
          this.uiAnalytics.trackEvent(
            GREEN_BEAN_TRACKING.TITLE,
            GREEN_BEAN_TRACKING.ACTIONS.DELETE,
          ),
        run: () => this.deleteCommands.deleteGreenBean(uuid),
        toast: 'TOAST_GREEN_BEAN_DELETED_SUCCESSFULLY',
        afterDeleted: () => this.resetSettings(),
        spinner: 'PLEASE_WAIT_DO_NOT_CLOSE_APP',
      },
    );
  }

  public async repeatBean() {
    this.uiAnalytics.trackEvent(
      GREEN_BEAN_TRACKING.TITLE,
      GREEN_BEAN_TRACKING.ACTIONS.REPEAT,
    );

    await this.uiGreenBeanHelper.repeatGreenBean(this.greenBean());
  }
}
