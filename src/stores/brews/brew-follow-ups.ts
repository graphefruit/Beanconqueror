import { inject, Service } from '@angular/core';

import type { Brew } from '../../classes/brew/brew';
import { sleep } from '../../classes/devices';
import { BrewTrackingService } from '../../services/brewTracking/brew-tracking.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHealthKit } from '../../services/uiHealthKit';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { UIToast } from '../../services/uiToast';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../beans/bean-commands';
import { SettingsStore } from '../settings/settings.store';
import { BrewCommands } from './brew-commands';
import { addedBrewEvents, editedBrewEvents } from './brew-save-events';

/** A brew that was stored. */
export interface SavedBrew {
  readonly brew: Brew;
  /** The brew had a graph, and it could not be kept with the brew. */
  readonly flowProfileLost: boolean;
  /** When a new brew was made, for its caffeine and the packages it opened. */
  readonly brewedAt?: Date;
  /** Reads the log of the machine, where the user wants it in the note. */
  readonly readMachineLog?: () => Promise<unknown>;
}

/** How a brew came to be stored. */
export type SaveWay = 'byHand' | 'automatic' | 'quickRepeat' | 'edit';

/** What runs by itself once a brew is stored, by its name in the log. */
type FollowUp =
  | 'deleting the removed photos'
  | 'telling the machine'
  | 'uploading to Visualizer'
  | 'tracking the caffeine'
  | 'setting the opening dates'
  | 'telling the roaster'
  | 'counting the fields used'
  | 'counting the new brew'
  | 'counting the edited brew';

interface FollowUps {
  readonly steps: readonly FollowUp[];
  readonly toast: string;
  /** Someone is there to answer for a package that the brew has emptied. */
  readonly asksAboutPackages: boolean;
}

const AFTER_THE_FORM_OF_A_NEW_BREW: Omit<FollowUps, 'asksAboutPackages'> = {
  steps: [
    'telling the machine',
    'uploading to Visualizer',
    'tracking the caffeine',
    'setting the opening dates',
    'telling the roaster',
    'counting the fields used',
    'counting the new brew',
  ],
  toast: 'TOAST_BREW_ADDED_SUCCESSFULLY',
};

const FOLLOW_UPS: Readonly<Record<SaveWay, FollowUps>> = {
  byHand: { ...AFTER_THE_FORM_OF_A_NEW_BREW, asksAboutPackages: true },
  automatic: { ...AFTER_THE_FORM_OF_A_NEW_BREW, asksAboutPackages: false },
  quickRepeat: {
    steps: ['tracking the caffeine', 'telling the roaster'],
    toast: 'TOAST_BREW_REPEATED_SUCCESSFULLY',
    asksAboutPackages: true,
  },
  // Its beans were used up when it was new.
  edit: {
    steps: [
      'deleting the removed photos',
      'telling the machine',
      'uploading to Visualizer',
      'telling the roaster',
      'counting the edited brew',
    ],
    toast: 'TOAST_BREW_EDITED_SUCCESSFULLY',
    asksAboutPackages: false,
  },
};

/** They go over the network: no form stays open for them. */
const NOT_AWAITED: ReadonlySet<FollowUp> = new Set<FollowUp>([
  'telling the machine',
  'uploading to Visualizer',
  'counting the new brew',
]);

/**
 * Runs a step that follows a stored brew. One that fails is only logged: the
 * brew is saved, so the other steps run and the form closes all the same. A
 * step nobody should wait for, such as an upload, is not awaited.
 */
export async function afterSaving(
  log: Pick<UILog, 'error'>,
  step: string,
  run: () => unknown,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    log.error(`Brew saved, but ${step} failed`, error);
  }
}

/**
 * Runs what follows a stored brew. Which steps follow which way of saving is
 * decided only here.
 */
@Service()
export class BrewFollowUps {
  private readonly settings = inject(SettingsStore).settings;
  private readonly brewCommands = inject(BrewCommands);
  private readonly beanCommands = inject(BeanCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly uiImage = inject(UIImage);
  private readonly uiLog = inject(UILog);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiToast = inject(UIToast);
  private readonly brewTracking = inject(BrewTrackingService);
  private readonly visualizerService = inject(VisualizerService);

  private readonly steps: Readonly<
    Record<FollowUp, (saved: SavedBrew) => unknown>
  > = {
    'deleting the removed photos': ({ brew }) =>
      this.uiImage.deleteRemovedPhotos(brew),
    'telling the machine': ({ brew }) =>
      this.uiPreparationHelper.doMachineSpecificSyncs(brew),
    'uploading to Visualizer': (saved) => this.upload(saved),
    'tracking the caffeine': (saved) => this.trackCaffeine(saved),
    'setting the opening dates': (saved) => this.openPackages(saved),
    'telling the roaster': ({ brew }) => this.brewTracking.trackBrew(brew),
    'counting the fields used': ({ brew }) =>
      this.uiBrewHelper.logUsedBrewParameters(brew),
    'counting the new brew': ({ brew }) =>
      this.uiAnalytics.trackBulkEvents(addedBrewEvents(brew)),
    'counting the edited brew': ({ brew }) => {
      for (const { category, action, name } of editedBrewEvents(brew)) {
        this.uiAnalytics.trackEvent(category, action, name);
      }
    },
  };

  /**
   * Each step runs whether or not another failed: first what needs no user,
   * then what the user is told and asked.
   */
  public async run(saved: SavedBrew, way: SaveWay): Promise<void> {
    const { steps, toast, asksAboutPackages } = FOLLOW_UPS[way];
    for (const name of steps) {
      const step = this.step(name, () => this.steps[name](saved));
      if (!NOT_AWAITED.has(name)) {
        await step;
      }
    }
    void this.uiToast.showInfoToast(toast);
    if (this.uiAlert.isLoadingSpinnerShown()) {
      // Before a message, which would wait behind it.
      await this.uiAlert.hideLoadingSpinner();
      await sleep(100);
    }
    if (saved.flowProfileLost) {
      await this.uiAlert.showMessage(
        'BREW_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
    }
    if (asksAboutPackages) {
      await this.step('asking about empty packages', () =>
        this.askAboutPackages(saved),
      );
    }
    if (saved.readMachineLog) {
      await this.step('keeping the log of the machine', () =>
        this.keepMachineLog(saved),
      );
    }
  }

  private step(name: string, run: () => unknown): Promise<void> {
    return afterSaving(this.uiLog, name, run);
  }

  /** Not with the former graph, where the new one could not be kept. */
  private async upload({ brew, flowProfileLost }: SavedBrew): Promise<void> {
    const { visualizer_active, visualizer_upload_automatic } = this.settings();
    if (
      visualizer_active &&
      visualizer_upload_automatic &&
      brew.flow_profile &&
      !flowProfileLost
    ) {
      await this.visualizerService.uploadToVisualizer(brew);
    }
  }

  private trackCaffeine({ brew, brewedAt }: SavedBrew): void {
    if (!this.settings().track_caffeine_consumption) {
      return;
    }
    const grams = brew.getCaffeinatedAmount();
    if (grams > 0) {
      this.uiHealthKit.trackCaffeineConsumption(grams, brewedAt ?? new Date());
    }
  }

  private async openPackages({ brew, brewedAt }: SavedBrew): Promise<void> {
    if (this.settings().bean_manage_parameters.openDate !== true) {
      return;
    }
    const openDate = (brewedAt ?? new Date()).toISOString();
    for (const bean of brew.getBeans()) {
      if (bean && !bean.openDate) {
        await this.beanCommands.setOpenDate(bean.config.uuid, openDate);
      }
    }
  }

  private async askAboutPackages({ brew }: SavedBrew): Promise<void> {
    for (const bean of brew.getBeans()) {
      await this.uiBrewHelper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive(
        bean,
      );
    }
  }

  /** The log goes into the note of the brew, with a second save. */
  private async keepMachineLog({
    brew,
    readMachineLog,
  }: SavedBrew): Promise<void> {
    try {
      const log = await readMachineLog();
      brew.note = brew.note + '\r\n' + JSON.stringify(log);
      await this.brewCommands.update(brew);
    } catch (error) {
      this.uiLog.log('We could not get the logs from xenia', error);
      void this.uiToast.showInfoToast(
        'PREPARATION_DEVICE.TYPE_XENIA.LOGS_COULD_NOT_BE_LOADED',
      );
    }
  }
}
