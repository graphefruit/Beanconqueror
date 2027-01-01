import {
  effect,
  inject,
  Injector,
  Service,
  signal,
  untracked,
} from '@angular/core';

import { Platform } from '@ionic/angular';

import { App, URLOpenListenerEvent } from '@capacitor/app';
import { TranslateService } from '@ngx-translate/core';

import IntentHandlerTracking from '../../data/tracking/intentHandlerTracking';
import QR_TRACKING from '../../data/tracking/qrTracking';
import { BEAN_CODE_ACTION } from '../../enums/beans/beanCodeAction';
import type { IHandoffEnvelope } from '../../interfaces/brew/IHandoff';
import type { AppText } from '../../interfaces/i18n/appText';
import { sentenceOf } from '../../interfaces/i18n/sentence';
import { ServerBean } from '../../models/bean/serverBean';
import {
  classifyCode,
  reportedCode,
  type BeanLoadProblem,
} from '../../stores/beans/bean-scan-rules';
import type {
  DefaultTakeover,
  NameRule,
} from '../../stores/brews/brew-handoff-default-rules';
import {
  HandoffTooMuchError,
  waitsForChoice,
} from '../../stores/brews/brew-handoff-rules';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import {
  BrewImportService,
  type HandoffOutcome,
} from '../brewImport/brew-import.service';
import { HandoffQuestions } from '../brewImport/handoff-questions.service';
import {
  internalLinkFromNfcTagLink,
  type IBeanCodeLink,
} from '../nfcService/nfc-tag-link';
import { QuickActionService } from '../quickAction/quick-action.service';
import {
  ServerCommunicationService,
  type BeanLoad,
} from '../serverCommunication/server-communication.service';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { VisualizerService } from '../visualizerService/visualizer-service.service';
import {
  collectHandoffPayload,
  decodeHandoffBatchPayload,
  decodeHandoffPayload,
} from './brew-handoff.decoder';

// The OS hands every link below /app/ to the app, also the website pages
// themselves; without query or fragment there is nothing to import.
const WEBSITE_PAGE_WITHOUT_DATA =
  /^https:\/\/(?:www\.)?beanconqueror\.com\/app\/[^?#]*$/i;

export function isWebsitePageWithoutData(url: string): boolean {
  return WEBSITE_PAGE_WITHOUT_DATA.test(url);
}

/** The length instead of the content: a brew handed over runs to hundreds of kilobytes. */
function loggedLink(url: string): string {
  return `${reportedCode(url)} (${url.length} chars)`;
}

@Service()
export class IntentHandlerService {
  private readonly uiHelper = inject(UIHelper);
  private readonly uiLog = inject(UILog);
  private readonly serverCommunicationService = inject(
    ServerCommunicationService,
  );
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly beanStorage = inject(UIBeanStorage);
  private readonly translate = inject(TranslateService);
  private readonly visualizerService = inject(VisualizerService);
  private readonly brewImportService = inject(BrewImportService);
  private readonly handoffQuestions = inject(HandoffQuestions);
  private readonly quickActions = inject(QuickActionService);
  private readonly platform = inject(Platform);
  private readonly injector = inject(Injector);

  /**
   * Links from the OS and from NFC tags arrive in native callbacks. The
   * effect handles them within a change detection run, so the pages and
   * dialogs they open update. A queue
   * rather than the last link, so two links before the next run both count.
   */
  private readonly openedLinks = signal<readonly string[]>([]);
  private linkCame = false;

  constructor() {
    effect(() => {
      const links = this.openedLinks();
      if (links.length === 0) {
        return;
      }
      untracked(() => {
        this.openedLinks.set([]);
        for (const link of links) {
          void this.handleDeepLink(link);
        }
      });
    });
  }

  public attachOnHandleOpenUrl() {
    // Only the native apps receive links from the OS.
    if (!this.platform.is('capacitor')) {
      return;
    }
    App.addListener('appUrlOpen', (event: URLOpenListenerEvent) => {
      this.uiLog.log('Deeplink matched: ' + loggedLink(event.url));
      if (isWebsitePageWithoutData(event.url)) {
        return;
      }
      this.openLink(event.url);
    });
  }

  /** Opens a link that a native callback hands over, see `openedLinks`. */
  public openLink(url: string): void {
    this.linkCame = true;
    this.openedLinks.update((links) => [...links, url]);
  }

  /** Whether a link came since the app started, so also the one that opened it. */
  public hadLink(): boolean {
    return this.linkCame;
  }

  public async handleQRCodeLink(_url) {
    await this.uiHelper.isBeanconqurorAppReady().then(async () => {
      this.uiLog.log('Handle QR Code Link: ' + loggedLink(_url));
      await this.handleDeepLink(_url);
    });
  }

  public async handleDeepLink(_url) {
    try {
      if (_url) {
        await this.uiHelper.isBeanconqurorAppReady().then(async () => {
          const url: string = internalLinkFromNfcTagLink(_url) ?? _url;
          this.uiLog.log('Handle deeplink: ' + loggedLink(url));
          const code = classifyCode(url);
          switch (code.kind) {
            case 'sanremoProfile':
              await this.openSanremoProfile(url);
              return;
            case 'roasterBean':
              await this.addBeanFromServer(code.id);
              return;
            case 'sharedBean':
              await this.addBeanFromSharedLink(url);
              return;
            case 'brews':
              await this.addBrewsFromHandoff(url);
              return;
            case 'brew':
              await this.addBrewFromHandoff(url);
              return;
            case 'quickAction':
              await this.quickActions.open(code.action);
              return;
            case 'visualizer':
              this.importVisualizerShot(code.code);
              return;
            case 'beanCode':
              await this.openBeanCode(code.link);
              return;
            default:
              this.uiAlert.showMessage(
                'QR.WRONG_QRCODE_DESCRIPTION',
                'QR.WRONG_QRCODE_TITLE',
                undefined,
                true,
              );
          }
        });
      }
    } catch (ex) {
      if (this.uiAlert.isLoadingSpinnerShown()) {
        this.uiAlert.hideLoadingSpinner();
      }
      this.uiLog.error('Handle Deep link failed: ' + ex.message);
    }
  }

  private async addBeanFromSharedLink(url: string): Promise<void> {
    const urlParams = new URLSearchParams(url.split('?')[1]);
    let userBeanJSON = '';
    for (const param of url.match(/((shareUserBean)[0-9]+(?=\=))/gi) ?? []) {
      userBeanJSON += String(urlParams.get(param));
    }
    this.uiLog.log(`Found shared bean (${userBeanJSON.length} chars)`);
    if (userBeanJSON) {
      // Android turns "+" into spaces when it reads the parameters.
      await this.addBeanFromUser(userBeanJSON.replace(/ /g, '+'));
    }
  }

  private async openBeanCode(link: IBeanCodeLink | undefined): Promise<void> {
    try {
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.INTERNAL_CALL,
        link?.action,
      );
    } catch {
      // Tracking never stops the code.
    }
    // An old chip or code can point to a bean deleted since or created on another device.
    if (
      !link ||
      !this.beanStorage
        .getAllEntries()
        .some((bean) => bean.internal_share_code === link.code)
    ) {
      void this.uiAlert.showMessage(
        'BEAN_CODE_NOT_FOUND_DESCRIPTION',
        'BEAN_CODE_NOT_FOUND_TITLE',
        undefined,
        true,
      );
      return;
    }
    const id = link.code;
    let action: string = link.action;
    if ((action as BEAN_CODE_ACTION) === BEAN_CODE_ACTION.CHOOSE_ACTION) {
      action = await this.uiBeanHelper.chooseNFCTagAction();
    }
    switch (action as BEAN_CODE_ACTION) {
      case BEAN_CODE_ACTION.DETAIL:
        await this.uiBeanHelper.detailBeanByInternalShareCode(id);
        break;
      case BEAN_CODE_ACTION.EDIT:
        await this.uiBeanHelper.editBeanByInternalShareCode(id);
        break;
      case BEAN_CODE_ACTION.START_BREW:
        await this.uiBrewHelper.startBrewForBeanByInternalShareCode(id);
        break;
      case BEAN_CODE_ACTION.START_BREW_CHOOSE_PREPARATION:
        await this.uiBrewHelper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
          id,
        );
        break;
      case BEAN_CODE_ACTION.REPEAT_LAST_BREW:
        await this.uiBrewHelper.repeatLastBrewForBeanByInternalShareCode(id);
        break;
    }
  }

  /**
   * Receive a brew handed over from another app.
   *
   * The payload arrives split across numbered `shareBrew` parameters, exactly
   * as the bean share does, because a single parameter long enough to hold a
   * whole brew is truncated by the OS. The decoder is the trust boundary: it
   * validates before anything reaches storage, and every rejection carries a
   * specific reason, so the log says what was wrong rather than only that
   * something was.
   */
  private async addBrewFromHandoff(_url: string) {
    this.uiLog.log('Import brew from handoff link');

    try {
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREW,
      );
      const envelope = await decodeHandoffPayload(collectHandoffPayload(_url));
      const outcomes = await this.takeOver([envelope], 'single');
      if (!outcomes) {
        return;
      }
      const [outcome] = outcomes;
      if (outcome === 'failed') {
        this.showBrewImportFailure();
        return;
      }
      const graphLost = outcome === 'storedWithoutGraph';
      this.uiAlert.showMessage(
        graphLost ? 'BREW_GRAPH_NOT_SAVED' : 'BREW_IMPORT_SUCCESSFUL',
        graphLost ? 'CARE' : undefined,
        undefined,
        true,
      );
    } catch (ex) {
      this.uiLog.error('Import brew from handoff link failed: ' + ex.message);
      await this.uiAlert.hideLoadingSpinner();
      this.showBrewImportFailure(ex);
    }
  }

  /**
   * Asks for what is missing and stores the brews, see `BrewImportService.take`.
   * Undefined when they cannot be stored at all, and the user was told so.
   */
  private async takeOver(
    envelopes: readonly IHandoffEnvelope[],
    nameRule: NameRule,
    beforeBrew?: (at: number) => void,
  ): Promise<readonly HandoffOutcome[] | undefined> {
    const choose = await this.handoffQuestions.ask(envelopes, nameRule);
    const chosen = choose();
    // A grinder may stay unlinked; a bean and a method are needed, and what
    // the user agreed to create counts.
    if (chosen.choices.some(waitsForChoice)) {
      this.uiLog.log(
        'Import brew from handoff link skipped: cannot import yet',
      );
      this.uiBrewHelper.canImportBrewIfNotShowMessage();
      return undefined;
    }
    await this.uiAlert.showLoadingSpinner();
    const take = ({ envelopes: brews, choices }: DefaultTakeover) =>
      this.brewImportService.take(brews, choices, beforeBrew);
    let taken = await take(chosen);
    if ('choose' in taken) {
      // Another link took back what it had created, or the user deleted it.
      taken = await take(choose());
    }
    await this.uiAlert.hideLoadingSpinner();
    if ('choose' in taken) {
      throw new Error(`nothing to link for ${taken.choose.join(', ')}`);
    }
    return taken.brews;
  }

  private showBrewImportFailure(error?: unknown): void {
    const message =
      error instanceof HandoffTooMuchError && error.limit === 'bytes'
        ? 'BREW_IMPORT_TOO_LARGE'
        : 'BREW_IMPORT_FAILED';
    this.uiAlert.showMessage(message, 'ERROR_OCCURED', undefined, true);
  }

  /**
   * The profile screens load with the first profile link; the service that
   * shows the link is created then, through the injector.
   */
  private async openSanremoProfile(url: string): Promise<void> {
    const { SanremoProfileLinks } =
      await import('../../app/sanremo/sanremo-profile-links.service');
    await this.injector.get(SanremoProfileLinks).open(url);
  }

  /**
   * Receive several brews handed over from another app.
   *
   * Each batch entry is a complete single-brew envelope. The batch decoder only
   * validates the wrapper; the entries go through the same validator and import
   * service used by `ADD_BREW`, so the single and batch paths cannot drift.
   */
  private async addBrewsFromHandoff(_url: string) {
    this.uiLog.log('Import brews from handoff link');

    try {
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREWS,
      );
      const envelopes = await decodeHandoffBatchPayload(
        collectHandoffPayload(_url),
      );
      const outcomes = await this.takeOver(envelopes, 'exact', (at) =>
        this.showBatchProgress(at, envelopes.length),
      );
      if (!outcomes) {
        return;
      }
      const importedCount = outcomes.filter(
        (outcome) => outcome !== 'failed',
      ).length;
      const graphsLost = outcomes.filter(
        (outcome) => outcome === 'storedWithoutGraph',
      ).length;
      if (importedCount === 0) {
        this.showBrewImportFailure();
        return;
      }

      const language = this.translate.getCurrentLang() ?? 'en';
      await this.uiAlert.showMessage(
        this.translate.instant(
          pluralKey('BREW_IMPORT_BATCH_RESULT', envelopes.length, language),
          { imported: importedCount, count: envelopes.length },
        ),
        undefined,
        undefined,
        false,
      );
      if (graphsLost > 0) {
        await this.uiAlert.showMessage(
          this.translate.instant(
            // The first text says that everything else was transferred.
            importedCount === envelopes.length
              ? 'FILES_NOT_COPIED'
              : 'BREW_GRAPH_NOT_SAVED',
            { count: graphsLost },
          ),
          this.translate.instant('CARE'),
        );
      }
    } catch (ex) {
      this.uiLog.error('Import brews from handoff link failed: ' + ex.message);
      await this.uiAlert.hideLoadingSpinner();
      this.showBrewImportFailure(ex);
    }
  }

  /** Names the brew that is on its way, the one after the `done` ones. */
  private showBatchProgress(done: number, total: number): void {
    const text: AppText = (key, params) =>
      this.translate.instant(key, params) as string;
    const figure = (count: number) => ({
      number: numberText(count, this.translate.getCurrentLang() ?? 'en', {
        max: 0,
      }),
      unit: '',
    });
    this.uiAlert.setLoadingProgress(
      sentenceOf(text, 'BREW_IMPORT_BATCH_PROGRESS', {
        current: figure(done + 1),
        total: figure(total),
      }),
      done,
      total,
    );
  }

  private importVisualizerShot(_shareCode) {
    this.uiAnalytics.trackEvent(
      IntentHandlerTracking.TITLE,
      IntentHandlerTracking.ACTIONS.VISUALIZER_IMPORT,
    );
    this.visualizerService.importShotWithSharedCode(_shareCode);
  }
  public async addBeanFromServer(qrCodeId: string | null): Promise<void> {
    this.uiLog.log('Load bean information from server: ' + qrCodeId);
    await this.uiAlert.showLoadingSpinner();
    const loaded = await this.loadRoasterBean(qrCodeId);
    if (loaded.ok === false) {
      await this.showRoasterBeanError(loaded.reason);
    } else {
      await this.addRoasterBean(loaded.bean);
    }
  }

  /** Loads the bean of a roaster's code; a failure is tracked. */
  public async loadRoasterBean(qrCodeId: string | null): Promise<BeanLoad> {
    this.uiAnalytics.trackEvent(
      IntentHandlerTracking.TITLE,
      IntentHandlerTracking.ACTIONS.IMPORT_ROASTER_BEAN,
      qrCodeId,
    );
    const loaded =
      await this.serverCommunicationService.getBeanInformation(qrCodeId);
    if (!loaded.ok) {
      this.trackScanFailed();
    }
    return loaded;
  }

  /** Opens a loaded roaster's bean to be added. */
  public async addRoasterBean(bean: ServerBean): Promise<void> {
    try {
      await this.uiBeanHelper.addScannedQRBean(bean);
    } catch {
      this.trackScanFailed();
      await this.showRoasterBeanError();
    }
  }

  public async showRoasterBeanError(
    reason: BeanLoadProblem = 'failed',
  ): Promise<void> {
    await this.uiAlert.hideLoadingSpinner();
    void this.uiAlert.showMessage(
      reason === 'notApproved'
        ? 'QR.SERVER.BEAN_NOT_APPROVED'
        : 'QR.SERVER.ERROR_OCCURED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  }

  private trackScanFailed(): void {
    this.uiAnalytics.trackEvent(
      QR_TRACKING.TITLE,
      QR_TRACKING.ACTIONS.SCAN_FAILED,
    );
  }

  public async addBeanFromUser(_userBeanJSON: string) {
    this.uiLog.log(
      `Load bean information from shared user context (${_userBeanJSON.length} chars)`,
    );

    try {
      await this.uiAlert.showLoadingSpinner();
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_USER_SHARED_BEAN,
      );
      await this.uiBeanHelper.addUserSharedBean(_userBeanJSON);
    } catch (ex) {
      this.uiAnalytics.trackEvent(
        QR_TRACKING.TITLE,
        QR_TRACKING.ACTIONS.SCAN_FAILED,
      );
      await this.uiAlert.hideLoadingSpinner();
      this.uiAlert.showMessage(
        'QR.SERVER.ERROR_OCCURED',
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }
}
