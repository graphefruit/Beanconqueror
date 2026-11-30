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

import { Brew } from '../../classes/brew/brew';
import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import MILL_TRACKING from '../../data/tracking/millTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IBrew } from '../../interfaces/brew/iBrew';
import { IMill } from '../../interfaces/mill/iMill';
import { FormatDatePipe } from '../../pipes/formatDate';
import { BrewBeanNames } from '../../services/brewBeanNames/brew-bean-names';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import { UIMillHelper } from '../../services/uiMillHelper';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BeanStore } from '../../stores/beans/bean.store';
import { hasBeanParts } from '../../stores/brews/brew-bean-rules';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteCommands } from '../../stores/delete-commands';
import { deleteQuestion } from '../../stores/delete-rules';
import { MillCommands } from '../../stores/mills/mill-commands';
import { grindSetting } from '../../stores/mills/mill-rules';
import { toLegacyMill } from '../../stores/mills/mill.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';

@Component({
  selector: 'mill-information-card',
  templateUrl: './mill-information-card.component.html',
  styleUrls: ['./mill-information-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    AsyncImageComponent,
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
export class MillInformationCardComponent {
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly modalController = inject(ModalController);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly millCommands = inject(MillCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiImage = inject(UIImage);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly beanNames = inject(BrewBeanNames);
  private readonly brewUsageStore = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;

  public readonly mill = input.required<DeepReadonly<IMill>>();

  private readonly usage = computed(() =>
    this.brewUsageStore.byMill().get(this.mill().config.uuid),
  );
  private readonly lastBrew = computed(() => {
    const stored = this.usage()?.lastBrew;
    if (!stored) {
      return undefined;
    }
    const brew = new Brew();
    brew.initializeByObject(stored as unknown as IBrew);
    return brew;
  });

  public readonly brewsCount = computed(() => this.usage()?.brews ?? 0);
  public readonly weightCount = computed((): number =>
    this.uiHelper.toFixedIfNecessary(this.usage()?.grindWeight ?? 0, 2),
  );
  public readonly beansCount = computed(() => this.usage()?.beans.size ?? 0);
  public readonly lastUsed = computed(
    () => this.lastBrew()?.config.unix_timestamp ?? -1,
  );
  public readonly lastUsedGrindSizeForBrew = computed(() => {
    const brew = this.lastBrew();
    return brew ? grindSetting(brew) : '-';
  });
  public readonly lastUsedBean = computed(() => {
    const brew = this.lastBrew();
    if (!brew) {
      return '-';
    }
    return hasBeanParts(brew)
      ? this.beanNames.view(brew).name
      : (this.beanStore.byUuid().get(brew.bean)?.name ?? '-');
  });
  protected readonly photos = computed(() => hasPhotos(this.mill()));
  protected readonly dateFormat = computed(() => this.settings().date_format);

  public async show() {
    await this.detail();
  }

  public async showPhoto(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.viewPhotos();
  }

  private async viewPhotos() {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyMill(this.mill()));
  }

  public async internalMillAction(action: MILL_ACTION) {
    switch (action) {
      case MILL_ACTION.EDIT:
        await this.edit();
        break;
      case MILL_ACTION.DELETE:
        await this.delete();
        break;
      case MILL_ACTION.ARCHIVE:
        await this.archive();
        break;
      case MILL_ACTION.DETAIL:
        await this.detail();
        break;
      case MILL_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case MILL_ACTION.SHOW_BREWS:
        await this.showBrews();
        break;
      default:
        break;
    }
  }

  private async resetSettings() {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    settings.resetFilter();
    await this.uiSettingsStorage.saveSettings(settings);
  }

  public async longPressEditMill(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.edit();
  }
  public async edit() {
    await this.uiMillHelper.editMill(this.mill());
  }

  public async detail() {
    await this.uiMillHelper.detailMill(this.mill());
  }

  public async delete(): Promise<void> {
    const brews = this.deleteCommands.brewCount(
      'mill',
      this.mill().config.uuid,
    );
    const choice = await this.uiAlert.showConfirm(
      deleteQuestion('DELETE_MILL_QUESTION', brews),
      'SURE_QUESTION',
      true,
      { count: brews },
    );
    if (choice !== 'YES') {
      return;
    }

    const deletion = await this.uiAlert.withLoadingSpinner(async () => {
      this.uiAnalytics.trackEvent(
        MILL_TRACKING.TITLE,
        MILL_TRACKING.ACTIONS.DELETE,
      );
      const result = await this.deleteCommands.deleteMill(
        this.mill().config.uuid,
      );
      if (result === 'deleted') {
        this.uiToast.showInfoToast('TOAST_MILL_DELETED_SUCCESSFULLY');
        await this.resetSettings();
      }
      return result;
    }, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
    // After 'reported' the user has been told already.
    if (deletion === 'failed') {
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }

  public async archive() {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.ARCHIVE,
    );
    const uuid = this.mill().config.uuid;
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.millCommands.archive(uuid),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_MILL_ARCHIVED_SUCCESSFULLY');
    await this.resetSettings();
  }

  public async showMillActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'mill-popover-actions',
      openedBy: event,
      items: this.buildMillActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    if (role !== undefined) {
      await this.internalMillAction(role as MILL_ACTION);
    }
  }

  private buildMillActions(): PopoverAction[] {
    return [
      popoverAction({
        role: MILL_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: MILL_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: MILL_ACTION.SHOW_BREWS,
        translationKey: 'POPOVER_SHOW_BREWS',
        icon: 'beanconqueror-brew',
      }),
      popoverAction({
        role: MILL_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.mill().finished === false,
      }),
      popoverAction({
        role: MILL_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.photos(),
      }),
      popoverAction({
        role: MILL_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }
  public async showBrews() {
    await this.uiBrewHelper.showAssociatedBrews(
      this.mill().config.uuid,
      'mill',
    );
  }
}
