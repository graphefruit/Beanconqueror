import { inject, Service } from '@angular/core';

import type { Suppliers } from '../../brew-session/rules/measure-sources';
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
import type { PhotoOwner } from '../photo-rules';
import { SettingsStore } from '../settings/settings.store';
import { addedBrewEvents, editedBrewEvents } from './brew-save-events';
import { OpenQuestions } from './open-questions';

/** A brew that was stored. */
export interface SavedBrew {
  /** Without the log of the machine that its stored note can have. */
  readonly brew: Brew;
  /** The brew had a graph, and it could not be kept with the brew. */
  readonly flowProfileLost: boolean;
  /** The user wants the log of the machine in the note, and it could not be read. */
  readonly machineLogLost?: boolean;
  /** Who has measured a new one, where it comes from its form. */
  readonly suppliers?: Suppliers;
  /** Whose photos the form of an edited one has changed, where that is not `brew` itself. */
  readonly photos?: PhotoOwner;
}

/** The key of the message that it was, which is over once the next form is open. */
export const BREW_SAVED = 'brew-saved';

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
  /** What the form that is built anew says of it, where the user can go on to the brew. */
  readonly said: string;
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
  said: 'BREW_AFTER.SAVED',
};

const FOLLOW_UPS: Readonly<Record<SaveWay, FollowUps>> = {
  byHand: { ...AFTER_THE_FORM_OF_A_NEW_BREW, asksAboutPackages: true },
  automatic: { ...AFTER_THE_FORM_OF_A_NEW_BREW, asksAboutPackages: false },
  quickRepeat: {
    steps: [
      'telling the machine',
      'tracking the caffeine',
      'setting the opening dates',
      'telling the roaster',
    ],
    toast: 'TOAST_BREW_REPEATED_SUCCESSFULLY',
    said: 'TOAST_BREW_REPEATED_SUCCESSFULLY',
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
    said: 'BREW_AFTER.CHANGES_SAVED',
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

/** The time a brew is stored with counts for its caffeine and its packages too. */
function brewedAt(brew: Brew): Date {
  return new Date(brew.config.unix_timestamp * 1000);
}

/**
 * Runs what follows a stored brew. Which steps follow which way of saving is
 * decided only here.
 */
@Service()
export class BrewFollowUps {
  private readonly settings = inject(SettingsStore).settings;
  private readonly beanCommands = inject(BeanCommands);
  private readonly questions = inject(OpenQuestions);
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
    'deleting the removed photos': ({ brew, photos = brew }) =>
      this.uiImage.deleteRemovedPhotos(photos),
    'telling the machine': ({ brew }) =>
      this.uiPreparationHelper.doMachineSpecificSyncs(brew),
    'uploading to Visualizer': (saved) => this.upload(saved),
    'tracking the caffeine': (saved) => this.trackCaffeine(saved),
    'setting the opening dates': (saved) => this.openPackages(saved),
    'telling the roaster': ({ brew }) => this.brewTracking.trackBrew(brew),
    'counting the fields used': ({ brew, suppliers }) =>
      this.uiBrewHelper.logUsedBrewParameters(brew, suppliers),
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
   * then what the user is told and asked, which waits until a form that closes
   * first is gone, `closed`. The next brew waits for the answers.
   */
  public run(
    saved: SavedBrew,
    way: SaveWay,
    closed?: Promise<unknown>,
  ): Promise<void> {
    const followUps = FOLLOW_UPS[way];
    const followed = this.follow(saved, followUps, closed);
    if (followUps.asksAboutPackages) {
      this.questions.hold(followed);
    }
    return followed;
  }

  private async follow(
    saved: SavedBrew,
    { steps, toast, said, asksAboutPackages }: FollowUps,
    closed: Promise<unknown> | undefined,
  ): Promise<void> {
    for (const name of steps) {
      const step = this.step(name, () => this.steps[name](saved));
      if (!NOT_AWAITED.has(name)) {
        await step;
      }
    }
    await closed;
    if (closed === undefined) {
      void this.uiToast.showInfoToast(toast);
    }
    if (saved.machineLogLost) {
      void this.uiToast.showErrorToast(
        'PREPARATION_DEVICE.TYPE_XENIA.LOGS_COULD_NOT_BE_LOADED',
      );
    }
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
    let isAsked = false;
    if (asksAboutPackages) {
      await this.step('asking about empty packages', async () => {
        isAsked = await this.uiBrewHelper.askAboutEmptiedBags(
          saved.brew.getBeans(),
        );
      });
    }
    // The question says enough, and the message would lie over the name of the bean.
    if (closed !== undefined && !isAsked) {
      void this.tellSaved(saved, said);
    }
  }

  /** Over the list, once its form is gone. */
  private async tellSaved(saved: SavedBrew, said: string): Promise<void> {
    if (said !== 'BREW_AFTER.SAVED') {
      void this.uiToast.showInfoToast(said, true, undefined, {
        key: BREW_SAVED,
      });
      return;
    }
    const message = this.isUploaded(saved) ? 'BREW_AFTER.SAVED_UPLOADS' : said;
    const isToBeSeen = await this.uiToast.showActionToast(
      message,
      'BREW_AFTER.LOOK',
      { key: BREW_SAVED, icon: 'checkmark-circle-outline' },
    );
    if (isToBeSeen) {
      await this.step('opening it', () =>
        this.uiBrewHelper.detailBrew(saved.brew),
      );
    }
  }

  private step(name: string, run: () => unknown): Promise<void> {
    return afterSaving(this.uiLog, name, run);
  }

  /** Not with the former graph, where the new one could not be kept. */
  private async upload(saved: SavedBrew): Promise<void> {
    if (this.isUploaded(saved)) {
      await this.visualizerService.uploadToVisualizer(saved.brew);
    }
  }

  private isUploaded({ brew, flowProfileLost }: SavedBrew): boolean {
    const { visualizer_active, visualizer_upload_automatic } = this.settings();
    return (
      visualizer_active &&
      visualizer_upload_automatic &&
      !!brew.flow_profile &&
      !flowProfileLost
    );
  }

  private trackCaffeine({ brew }: SavedBrew): void {
    if (!this.settings().track_caffeine_consumption) {
      return;
    }
    const grams = brew.getCaffeinatedAmount();
    if (grams > 0) {
      this.uiHealthKit.trackCaffeineConsumption(grams, brewedAt(brew));
    }
  }

  private async openPackages({ brew }: SavedBrew): Promise<void> {
    if (this.settings().bean_manage_parameters.openDate !== true) {
      return;
    }
    const openDate = brewedAt(brew).toISOString();
    for (const bean of brew.getBeans()) {
      if (bean && !bean.openDate) {
        await this.beanCommands.setOpenDate(bean.config.uuid, openDate);
      }
    }
  }
}
