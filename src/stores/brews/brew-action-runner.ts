import { inject, Service } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { storedOrReported } from '../../classes/storedOrReported';
import BREW_TRACKING from '../../data/tracking/brewTracking';
import { BREW_ACTION } from '../../enums/brews/brewAction';
import { BrewTrackingService } from '../../services/brewTracking/brew-tracking.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIHealthKit } from '../../services/uiHealthKit';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import { UIToast } from '../../services/uiToast';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { DeleteCommands } from '../delete-commands';
import { confirmAndDelete } from '../delete-flow';
import { SettingsStore } from '../settings/settings.store';
import { BrewCommands } from './brew-commands';

/**
 * Runs what the user picked for a brew: asks, writes through the commands,
 * reports and tracks. The card injects it, because the lists that show the
 * card leave the actions to it.
 */
@Service()
export class BrewActionRunner {
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly brewCommands = inject(BrewCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiHelper = inject(UIHelper);
  private readonly brewTracking = inject(BrewTrackingService);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiGraphHelper = inject(UIGraphHelper);

  /** Share only tracks: runners open no screen, the card opens the share screen. */
  public async run(action: BREW_ACTION, brew: Brew): Promise<void> {
    switch (action) {
      case BREW_ACTION.REPEAT:
        return this.repeat(brew);
      case BREW_ACTION.DETAIL:
        return this.uiBrewHelper.detailBrew(brew);
      case BREW_ACTION.EDIT:
        await this.uiBrewHelper.editBrew(brew);
        return;
      case BREW_ACTION.DELETE:
        return this.delete(brew);
      case BREW_ACTION.PHOTO_GALLERY:
        this.track(BREW_TRACKING.ACTIONS.PHOTO_VIEW);
        return this.uiImage.viewPhotos(brew);
      case BREW_ACTION.CUPPING:
        return this.uiBrewHelper.cupBrew(brew);
      case BREW_ACTION.SHOW_MAP_COORDINATES:
        this.track(BREW_TRACKING.ACTIONS.SHOW_MAP);
        return this.openLink(brew.getCoordinateMapLink());
      case BREW_ACTION.FAST_REPEAT:
        return this.fastRepeat(brew);
      case BREW_ACTION.TOGGLE_FAVOURITE:
        return this.toggleFavourite(brew);
      case BREW_ACTION.SHARE:
        return this.track(BREW_TRACKING.ACTIONS.SHARE);
      case BREW_ACTION.VISUALIZER:
        return this.uploadToVisualizer(brew);
      case BREW_ACTION.RATING:
        return this.uiBrewHelper.rateBrew(brew);
      case BREW_ACTION.TOGGLE_BEST_BREW:
        await storedOrReported(this.uiAlert, () =>
          this.brewCommands.setBestBrew(brew.config.uuid, !brew.best_brew),
        );
        return;
      case BREW_ACTION.SHOW_VISUALIZER:
        // checkVisualizerURL in the settings keeps the URL in this format.
        return this.openLink(
          this.settings().visualizer_url +
            'shots/' +
            brew.customInformation.visualizer_id,
        );
      case BREW_ACTION.SHOW_GRAPH:
        return this.uiGraphHelper.detailBrewGraph(brew);
      default:
        return;
    }
  }

  public trackMenu(): void {
    this.track(BREW_TRACKING.ACTIONS.POPOVER_ACTIONS);
  }

  public openLink(url: string): void {
    this.uiHelper.openExternalWebpage(url);
  }

  private track(action: string): void {
    this.uiAnalytics.trackEvent(BREW_TRACKING.TITLE, action);
  }

  private async repeat(brew: Brew): Promise<void> {
    if (this.uiBrewHelper.canBrewIfNotShowMessage()) {
      this.track(BREW_TRACKING.ACTIONS.REPEAT);
      await this.uiBrewHelper.repeatBrew(brew);
    }
  }

  private async uploadToVisualizer(brew: Brew): Promise<void> {
    try {
      await this.uiAlert.withLoadingSpinner(() =>
        this.visualizerService.uploadToVisualizer(brew),
      );
    } catch {
      // The service has logged the failure and told the user.
    }
  }

  /** The card shows the change with the brew it gets anew once it is saved. */
  private async toggleFavourite(brew: Brew): Promise<void> {
    const favourite = !brew.favourite;
    this.track(
      favourite
        ? BREW_TRACKING.ACTIONS.ADD_FAVOURITE
        : BREW_TRACKING.ACTIONS.REMOVE_FAVOURITE,
    );
    const saved = await storedOrReported(this.uiAlert, () =>
      this.brewCommands.setFavourite(brew.config.uuid, favourite),
    );
    if (saved) {
      void this.uiToast.showInfoToast(
        favourite
          ? 'TOAST_BREW_FAVOURITE_ADDED'
          : 'TOAST_BREW_FAVOURITE_REMOVED',
      );
    }
  }

  private async fastRepeat(brew: Brew): Promise<void> {
    if (!this.uiBrewHelper.canBrewIfNotShowMessage()) {
      return;
    }
    this.track(BREW_TRACKING.ACTIONS.FAST_REPEAT);
    // Without the archived bean it would be another brew; "Repeat" lets the user choose.
    if (this.uiBrewHelper.repeatBeansState(brew) === 'archived') {
      await this.uiAlert.showMessage(
        'BREW_REPEAT_ARCHIVED_BEAN',
        undefined,
        undefined,
        true,
      );
      return;
    }
    const repeatBrew = this.uiBrewHelper.copyBrewToRepeat(brew);
    if (!repeatBrew) {
      await this.uiAlert.showMessage(
        'BREW_REPEAT_MISSING_DATA',
        undefined,
        undefined,
        true,
      );
      return;
    }
    const saved = await storedOrReported(this.uiAlert, () =>
      this.brewCommands.repeat(repeatBrew),
    );
    if (!saved) {
      return;
    }

    this.brewTracking.trackBrew(repeatBrew);
    if (
      this.settings().track_caffeine_consumption &&
      repeatBrew.getCaffeinatedAmount() > 0
    ) {
      this.uiHealthKit.trackCaffeineConsumption(
        repeatBrew.getCaffeinatedAmount(),
        new Date(),
      );
    }

    void this.uiToast.showInfoToast('TOAST_BREW_REPEATED_SUCCESSFULLY');

    // The repeat uses up beans, so a package can be empty now.
    for (const bean of brew.getBeans()) {
      await this.uiBrewHelper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive(
        bean,
      );
    }
  }

  private delete(brew: Brew): Promise<void> {
    return confirmAndDelete(
      { alert: this.uiAlert, toast: this.uiToast },
      {
        question: 'DELETE_BREW_QUESTION',
        track: () => this.track(BREW_TRACKING.ACTIONS.DELETE),
        run: () => this.deleteCommands.deleteBrew(brew.config.uuid),
        toast: 'TOAST_BREW_DELETED_SUCCESSFULLY',
      },
    );
  }
}
