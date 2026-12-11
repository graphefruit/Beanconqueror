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
import { ServerBean } from '../../models/bean/serverBean';
import { pluralKey } from '../../stores/core/plural-key';
import { isSanremoProfileLink } from '../../stores/sanremo/own-profile-rules';
import {
  BrewImportRollbackError,
  BrewImportService,
} from '../brewImport/brew-import.service';
import {
  beanCodeLink,
  internalLinkFromNfcTagLink,
} from '../nfcService/nfc-tag-link';
import {
  QuickActionService,
  type QuickActionType,
} from '../quickAction/quick-action.service';
import { ServerCommunicationService } from '../serverCommunication/server-communication.service';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { VisualizerService } from '../visualizerService/visualizer-service.service';
import {
  collectHandoffPayload,
  decodeHandoffBatchPayload,
  decodeHandoffPayload,
} from './brew-handoff.decoder';

/** Each link opens the form or page of the same quick action. */
const QUICK_ACTION_LINKS: readonly (readonly [string, QuickActionType])[] = [
  ['START_BREW', 'Brew'],
  ['NEW_BEAN', 'Bean'],
  ['NEW_PREPARATION', 'Preparation'],
  ['NEW_MILL', 'Mill'],
  ['OPEN_BREWS', 'Brews'],
];

// The OS hands every link below /app/ to the app, also the website pages
// themselves; without query or fragment there is nothing to import.
const WEBSITE_PAGE_WITHOUT_DATA =
  /^https:\/\/(?:www\.)?beanconqueror\.com\/app\/[^?#]*$/i;

export function isWebsitePageWithoutData(url: string): boolean {
  return WEBSITE_PAGE_WITHOUT_DATA.test(url);
}

interface ICreatedHandoffBean {
  uuid: string;
  beanName: string;
}

interface ICreatedHandoffPreparation {
  uuid: string;
  preparationType: string;
}

interface ICreatedHandoffMill {
  uuid: string;
  millName: string;
}

interface IBrewImportRollbackErrorLike {
  brewUuid: string;
  rolledBack: boolean;
  beanUuid: string;
  preparationUuid?: string;
  millUuid?: string;
  isBrewImportRollbackError: true;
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
  private readonly millStorage = inject(UIMillStorage);
  private readonly preparationStorage = inject(UIPreparationStorage);
  private readonly translate = inject(TranslateService);
  private readonly visualizerService = inject(VisualizerService);
  private readonly brewImportService = inject(BrewImportService);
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

  public static SUPPORTED_INTENTS = {
    ADD_BEAN_ONLINE: 'ADD_BEAN_ONLINE',
    ADD_USER_BEAN: 'ADD_USER_BEAN',
    ADD_BREW: 'ADD_BREW',
    ADD_BREWS: 'ADD_BREWS',
  };

  public attachOnHandleOpenUrl() {
    // Only the native apps receive links from the OS.
    if (!this.platform.is('capacitor')) {
      return;
    }
    App.addListener('appUrlOpen', (event: URLOpenListenerEvent) => {
      const matchedHandoff = this.handoffIntentName(event.url);
      if (matchedHandoff !== undefined) {
        this.uiLog.log('Deeplink matched', {
          intent: matchedHandoff,
          length: event.url.length,
        });
      } else {
        this.uiLog.log('Deeplink matched', event);
      }
      if (isWebsitePageWithoutData(event.url)) {
        return;
      }
      this.openLink(event.url);
    });
  }

  /** Opens a link that a native callback hands over, see `openedLinks`. */
  public openLink(url: string): void {
    this.openedLinks.update((links) => [...links, url]);
  }

  public async handleQRCodeLink(_url) {
    await this.uiHelper.isBeanconqurorAppReady().then(async () => {
      const url: string = _url;
      const matchedHandoff = this.handoffIntentName(url);
      if (matchedHandoff !== undefined) {
        this.uiLog.log(
          `Handle QR Code Link: ${matchedHandoff} (${url.length} chars)`,
        );
      } else {
        this.uiLog.log('Handle QR Code Link: ' + url);
      }
      await this.handleDeepLink(_url);
    });
  }

  public async handleDeepLink(_url) {
    try {
      if (_url) {
        await this.uiHelper.isBeanconqurorAppReady().then(async () => {
          const url: string = internalLinkFromNfcTagLink(_url) ?? _url;
          const matchedHandoff = this.handoffIntentName(url);
          if (matchedHandoff !== undefined) {
            this.uiLog.log(
              `Handle deeplink: ${matchedHandoff} (${url.length} chars)`,
            );
          } else {
            this.uiLog.log('Handle deeplink: ' + url);
          }
          // Before the other links: its data can hold "?qr=", "int/" or "bean.html".
          if (isSanremoProfileLink(url)) {
            await this.openSanremoProfile(url);
            return;
          }
          const urlParams = new URLSearchParams(url.split('?')[1]);
          const quickAction = this.quickActionOfLink(url);
          if (
            url.indexOf('https://beanconqueror.com/?qr=') === 0 ||
            url.indexOf('https://beanconqueror.com?qr=') === 0 ||
            url.indexOf('?qr=') >= 0
          ) {
            const qrCodeId: string = urlParams.get('qr');
            await this.addBeanFromServer(qrCodeId);
          } else if (
            url
              .toLowerCase()
              .indexOf('beanconqueror://ADD_BEAN_ONLINE'.toLowerCase()) === 0
          ) {
            const qrCodeId: string = urlParams.get('id');
            await this.addBeanFromServer(qrCodeId);
          } else if (
            url.indexOf('https://beanconqueror.com/?shareUserBean0=') === 0 ||
            url.indexOf('https://beanconqueror.com?shareUserBean0=') === 0 ||
            url.indexOf('?shareUserBean0=') >= 0
          ) {
            let userBeanJSON: string = '';

            const regex = /((shareUserBean)[0-9]+(?=\=))/gi;
            const foundJSONParams = url.match(regex);
            try {
              for (const param of foundJSONParams) {
                userBeanJSON += String(urlParams.get(param));
              }
            } catch (ex) {}
            this.uiLog.log(`Found shared bean (${userBeanJSON.length} chars)`);
            if (userBeanJSON) {
              /*
               * Android import is replacing the "+" with spaces when using the params, therefore we need to revert it.
               */
              userBeanJSON = userBeanJSON.replace(/ /g, '+');
              await this.addBeanFromUser(userBeanJSON);
            }
          } else if (
            url
              .toLowerCase()
              .indexOf('beanconqueror://ADD_USER_BEAN'.toLowerCase()) === 0
          ) {
            let userBeanJSON: string = '';

            const regex = /((shareUserBean)[0-9]+(?=\=))/gi;
            const foundJSONParams = url.match(regex);
            for (const param of foundJSONParams) {
              userBeanJSON += String(urlParams.get(param));
            }
            if (userBeanJSON) {
              /*
               * Android import is replacing the "+" with spaces when using the params, therefore we need to revert it.
               */
              userBeanJSON = userBeanJSON.replace(/ /g, '+');
              await this.addBeanFromUser(userBeanJSON);
            }
          } else if (this.matchesIntent(url, 'ADD_BREWS')) {
            await this.addBrewsFromHandoff(url);
          } else if (this.matchesIntent(url, 'ADD_BREW')) {
            await this.addBrewFromHandoff(url);
          } else if (quickAction !== undefined) {
            await this.quickActions.open(quickAction);
          } else if (
            url
              .toLowerCase()
              .indexOf('beanconqueror://VISUALIZER_SHARE'.toLowerCase()) === 0
          ) {
            const visualizerShareCode = String(urlParams.get('code'));

            this.importVisualizerShot(visualizerShareCode);
          } else if (
            url.indexOf('https://beanconqueror.com/?visualizerShare=') === 0 ||
            url.indexOf('https://beanconqueror.com?visualizerShare=') === 0 ||
            url.indexOf('?visualizerShare=') >= 0
          ) {
            /*e.g: "https://beanconqueror.com/app/visualizer/importVisualizer.html?visualizerShare=JRKJ"*/
            const visualizerShareCode = String(
              urlParams.get('visualizerShare'),
            );

            this.importVisualizerShot(visualizerShareCode);
          } else if (url.indexOf('bean.html') >= 0) {
            /**
             * On Android the whole path is directly resolved, therefore its the new url used**/
            const qrCodeId: string = urlParams.get('id');
            await this.addBeanFromServer(qrCodeId);
          } else if (url.indexOf('int/') > 0) {
            const link = beanCodeLink(url);
            try {
              this.uiAnalytics.trackEvent(
                IntentHandlerTracking.TITLE,
                IntentHandlerTracking.ACTIONS.INTERNAL_CALL,
                link?.action,
              );
            } catch (ex) {}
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
            } else {
              const id = link.code;
              let action: string = link.action;
              if (
                (action as BEAN_CODE_ACTION) === BEAN_CODE_ACTION.CHOOSE_ACTION
              ) {
                //We overwrite action here :)
                action = await this.uiBeanHelper.chooseNFCTagAction();
              }

              if ((action as BEAN_CODE_ACTION) === BEAN_CODE_ACTION.DETAIL) {
                await this.uiBeanHelper.detailBeanByInternalShareCode(id);
              } else if (
                (action as BEAN_CODE_ACTION) === BEAN_CODE_ACTION.EDIT
              ) {
                await this.uiBeanHelper.editBeanByInternalShareCode(id);
              } else if (
                (action as BEAN_CODE_ACTION) === BEAN_CODE_ACTION.START_BREW
              ) {
                await this.uiBrewHelper.startBrewForBeanByInternalShareCode(id);
              } else if (
                (action as BEAN_CODE_ACTION) ===
                BEAN_CODE_ACTION.START_BREW_CHOOSE_PREPARATION
              ) {
                await this.uiBrewHelper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
                  id,
                );
              } else if (
                (action as BEAN_CODE_ACTION) ===
                BEAN_CODE_ACTION.REPEAT_LAST_BREW
              ) {
                await this.uiBrewHelper.repeatLastBrewForBeanByInternalShareCode(
                  id,
                );
              }
            }
          } else {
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

  /** The links of the Android shortcuts and of the widget. */
  private quickActionOfLink(url: string): QuickActionType | undefined {
    return QUICK_ACTION_LINKS.find(([intent]) =>
      this.matchesIntent(url, intent),
    )?.[1];
  }

  private matchesIntent(url: string, intent: string): boolean {
    return (
      url.split('?')[0].replace(/\/$/, '').toLowerCase() ===
      `beanconqueror://${intent}`.toLowerCase()
    );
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

    let createdBeanUuid: string | undefined;
    let createdPreparationUuid: string | undefined;
    let createdMillUuid: string | undefined;
    try {
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREW,
      );
      const envelope = await decodeHandoffPayload(collectHandoffPayload(_url));
      createdBeanUuid =
        await this.brewImportService.ensureBeanFromHandoff(envelope);
      createdPreparationUuid =
        await this.brewImportService.ensurePreparationFromHandoff(envelope);
      createdMillUuid =
        await this.brewImportService.ensureMillFromHandoff(envelope);

      // A finished import only needs the fallback links that BrewImportService
      // cannot create itself, so a grinder hint may stay unlinked. The check
      // runs after the pod bean is created, because that bean is one of the
      // links it is looking for.
      if (this.uiBrewHelper.canImportBrewIfNotShowMessage() === false) {
        this.uiLog.log(
          'Import brew from handoff link skipped: cannot import yet',
        );
        await this.removeCreatedHandoffMill(createdMillUuid);
        await this.removeCreatedHandoffPreparation(createdPreparationUuid);
        await this.removeCreatedHandoffBean(createdBeanUuid);
        return;
      }

      await this.uiAlert.showLoadingSpinner();
      const imported = await this.brewImportService.import(envelope);
      if (imported.brew.method_of_preparation === createdPreparationUuid) {
        createdPreparationUuid = undefined;
      }
      if (imported.brew.mill === createdMillUuid) {
        createdMillUuid = undefined;
      }
      createdBeanUuid = undefined;
      await this.uiAlert.hideLoadingSpinner();
      this.uiAlert.showMessage(
        'BREW_IMPORT_SUCCESSFUL',
        undefined,
        undefined,
        true,
      );
    } catch (ex) {
      this.uiLog.error('Import brew from handoff link failed: ' + ex.message);
      if (
        this.shouldKeepCreatedHandoffPreparationAfterFailedImport(
          ex,
          createdPreparationUuid,
        )
      ) {
        createdPreparationUuid = undefined;
      }
      if (
        createdBeanUuid !== undefined &&
        this.shouldKeepCreatedBeanAfterImportFailure(ex, createdBeanUuid)
      ) {
        this.uiLog.error(
          `Import brew from handoff link kept bean ${createdBeanUuid} because imported brew ${ex.brewUuid} could not be rolled back.`,
        );
        createdBeanUuid = undefined;
      } else {
        await this.removeCreatedHandoffBean(createdBeanUuid);
      }
      if (
        this.shouldKeepCreatedHandoffMillAfterFailedImport(ex, createdMillUuid)
      ) {
        createdMillUuid = undefined;
      }
      await this.removeCreatedHandoffMill(createdMillUuid);
      await this.removeCreatedHandoffPreparation(createdPreparationUuid);
      await this.uiAlert.hideLoadingSpinner();
      this.uiAlert.showMessage(
        this.brewImportFailureMessage(ex),
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  private shouldKeepCreatedBeanAfterImportFailure(
    ex: unknown,
    createdBeanUuid: string,
  ): ex is {
    isBrewImportRollbackError: true;
    brewUuid: string;
    rolledBack: false;
    beanUuid?: string;
  } {
    if (
      !!ex &&
      typeof ex === 'object' &&
      'isBrewImportRollbackError' in ex &&
      ex.isBrewImportRollbackError === true &&
      'rolledBack' in ex &&
      ex.rolledBack === false &&
      'brewUuid' in ex &&
      typeof ex.brewUuid === 'string'
    ) {
      return (
        !('beanUuid' in ex) ||
        ex.beanUuid === undefined ||
        ex.beanUuid === createdBeanUuid
      );
    }

    return false;
  }

  /**
   * The handoff intent this URL carries, if it carries one.
   *
   * A handoff URL holds a whole brew and runs to hundreds of kilobytes, so the
   * log records the intent and the length rather than the URL itself. Naming
   * the intent that actually matched keeps a batch from being logged as a
   * single brew.
   */
  private handoffIntentName(url: string): string | undefined {
    // A profile of the Sanremo YOU; its name can be a person's name.
    if (isSanremoProfileLink(url)) {
      return 'SANREMO_PROFILE';
    }
    if (
      this.matchesIntent(url, IntentHandlerService.SUPPORTED_INTENTS.ADD_BREWS)
    ) {
      return IntentHandlerService.SUPPORTED_INTENTS.ADD_BREWS;
    }
    if (
      this.matchesIntent(url, IntentHandlerService.SUPPORTED_INTENTS.ADD_BREW)
    ) {
      return IntentHandlerService.SUPPORTED_INTENTS.ADD_BREW;
    }
    // A shared bean carries the whole bean, encoded, in its parameters.
    if (/[?&]shareUserBean0=/.test(url)) {
      return IntentHandlerService.SUPPORTED_INTENTS.ADD_USER_BEAN;
    }
    // The bean code of a tag stays out of the log.
    if (/int\/bean\//i.test(url) || internalLinkFromNfcTagLink(url)) {
      return 'INTERNAL_BEAN';
    }
    return undefined;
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

  private async removeCreatedHandoffBean(
    uuid: string | undefined,
  ): Promise<boolean> {
    if (uuid === undefined) {
      return true;
    }
    try {
      const didRemove = await this.beanStorage.removeByUUID(uuid);
      if (didRemove) {
        return true;
      }
      this.uiLog.error(
        'Import brew from handoff link failed to roll back bean: ' + uuid,
      );
      return false;
    } catch (ex) {
      this.uiLog.error(
        'Import brew from handoff link failed to roll back bean: ' +
          uuid +
          ' (' +
          ex.message +
          ')',
      );
      return false;
    }
  }

  private shouldKeepCreatedHandoffPreparationAfterFailedImport(
    error: unknown,
    uuid: string | undefined,
  ): boolean {
    if (
      uuid === undefined ||
      !this.isNonDurableBrewImportRollbackError(error)
    ) {
      return false;
    }

    // Keep what the stuck brew actually points at, which is not always what
    // this import created: an untyped envelope can resolve onto a preparation
    // by name. If it points somewhere else, this one is unreferenced and
    // should go, the same rule the bean and the mill follow.
    if (
      error.preparationUuid !== undefined &&
      error.preparationUuid !== '' &&
      error.preparationUuid !== uuid
    ) {
      return false;
    }

    this.uiLog.error(
      'Import brew from handoff link kept handoff-created preparation after non-durable brew rollback: ' +
        uuid +
        ' (brew: ' +
        error.brewUuid +
        ')',
    );
    return true;
  }

  private shouldKeepCreatedHandoffMillAfterFailedImport(
    error: unknown,
    uuid: string | undefined,
  ): boolean {
    if (
      uuid === undefined ||
      !this.isNonDurableBrewImportRollbackError(error)
    ) {
      return false;
    }

    if (
      error.millUuid !== undefined &&
      error.millUuid !== '' &&
      error.millUuid !== uuid
    ) {
      return false;
    }

    this.uiLog.error(
      'Import brew from handoff link kept handoff-created mill after non-durable brew rollback: ' +
        uuid +
        ' (brew: ' +
        error.brewUuid +
        ')',
    );
    return true;
  }

  private isNonDurableBrewImportRollbackError(
    error: unknown,
  ): error is BrewImportRollbackError | IBrewImportRollbackErrorLike {
    if (error instanceof BrewImportRollbackError) {
      return error.rolledBack === false;
    }
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const candidate = error as Partial<IBrewImportRollbackErrorLike>;
    return (
      candidate.isBrewImportRollbackError === true &&
      candidate.rolledBack === false &&
      typeof candidate.brewUuid === 'string' &&
      typeof candidate.beanUuid === 'string'
    );
  }

  private async removeCreatedHandoffPreparation(
    uuid: string | undefined,
  ): Promise<boolean> {
    if (uuid === undefined) {
      return true;
    }
    try {
      const didRemove = await this.preparationStorage.removeByUUID(uuid);
      if (didRemove) {
        return true;
      }
      this.uiLog.error(
        'Import brew from handoff link failed to roll back preparation: ' +
          uuid,
      );
      return false;
    } catch (ex) {
      this.uiLog.error(
        'Import brew from handoff link failed to roll back preparation: ' +
          uuid +
          ' (' +
          ex.message +
          ')',
      );
      return false;
    }
  }

  private async removeCreatedHandoffMill(
    uuid: string | undefined,
  ): Promise<boolean> {
    if (uuid === undefined) {
      return true;
    }
    try {
      const didRemove = await this.millStorage.removeByUUID(uuid);
      if (didRemove) {
        return true;
      }
      this.uiLog.error(
        'Import brew from handoff link failed to roll back mill: ' + uuid,
      );
      return false;
    } catch (ex) {
      this.uiLog.error(
        'Import brew from handoff link failed to roll back mill: ' +
          uuid +
          ' (' +
          ex.message +
          ')',
      );
      return false;
    }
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

    const createdBeanUuids: string[] = [];
    const retainedBeanUuids = new Set<string>();
    const createdPreparationUuids: string[] = [];
    const retainedPreparationUuids = new Set<string>();
    const createdPreparationUuidsByType = new Map<string, string>();
    const createdMillUuids: string[] = [];
    const retainedMillUuids = new Set<string>();
    const createdMillUuidsByName = new Map<string, string>();
    try {
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREWS,
      );
      const envelopes = await decodeHandoffBatchPayload(
        collectHandoffPayload(_url),
      );
      await this.ensureDistinctBeansFromHandoff(envelopes, createdBeanUuids);
      await this.ensureDistinctPreparationsFromHandoff(
        envelopes,
        createdPreparationUuids,
        createdPreparationUuidsByType,
      );
      await this.ensureDistinctMillsFromHandoff(
        envelopes,
        createdMillUuids,
        createdMillUuidsByName,
      );

      // Same rule as the single import: a batch only needs the fallback links
      // BrewImportService cannot create itself, and a grinder hint may stay
      // unlinked. The check runs after any batch beans are created, because
      // those beans are among the links it is looking for.
      if (this.uiBrewHelper.canImportBrewIfNotShowMessage() === false) {
        this.uiLog.log(
          'Import brews from handoff link skipped: cannot import yet',
        );
        await this.removeUnretainedCreatedHandoffPreparations(
          createdPreparationUuids,
          retainedPreparationUuids,
        );
        await this.removeUnretainedCreatedHandoffMills(
          createdMillUuids,
          retainedMillUuids,
        );
        await this.removeUnretainedCreatedHandoffBeans(
          createdBeanUuids,
          retainedBeanUuids,
        );
        return;
      }

      await this.uiAlert.showLoadingSpinner();
      let importedCount = 0;
      const createdBeanUuidSet = new Set(createdBeanUuids);
      const createdPreparationUuidSet = new Set(createdPreparationUuids);
      const createdMillUuidSet = new Set(createdMillUuids);
      for (let index = 0; index < envelopes.length; index++) {
        const envelope = envelopes[index];
        this.uiAlert.setLoadingSpinnerMessage(
          this.translate.instant('BREW_IMPORT_BATCH_PROGRESS', {
            current: index + 1,
            total: envelopes.length,
          }),
        );
        try {
          const imported = await this.brewImportService.import(envelope);
          if (createdBeanUuidSet.has(imported.brew.bean)) {
            retainedBeanUuids.add(imported.brew.bean);
          }
          if (
            createdPreparationUuidSet.has(imported.brew.method_of_preparation)
          ) {
            retainedPreparationUuids.add(imported.brew.method_of_preparation);
          }
          if (createdMillUuidSet.has(imported.brew.mill)) {
            retainedMillUuids.add(imported.brew.mill);
          }
          importedCount++;
        } catch (ex) {
          this.uiLog.error(
            'Import brew from batch handoff link failed: ' + ex.message,
          );
          this.keepBatchBeanAfterNonDurableRollback(
            ex,
            createdBeanUuidSet,
            retainedBeanUuids,
          );
          this.keepBatchPreparationAfterNonDurableRollback(
            ex,
            envelope,
            createdPreparationUuidsByType,
            retainedPreparationUuids,
          );
          this.keepBatchMillAfterNonDurableRollback(
            ex,
            envelope,
            createdMillUuidsByName,
            retainedMillUuids,
          );
        }
      }
      await this.uiAlert.hideLoadingSpinner();
      await this.removeUnretainedCreatedHandoffPreparations(
        createdPreparationUuids,
        retainedPreparationUuids,
      );
      await this.removeUnretainedCreatedHandoffMills(
        createdMillUuids,
        retainedMillUuids,
      );
      await this.removeUnretainedCreatedHandoffBeans(
        createdBeanUuids,
        retainedBeanUuids,
      );

      if (importedCount === 0) {
        this.uiAlert.showMessage(
          'BREW_IMPORT_FAILED',
          'ERROR_OCCURED',
          undefined,
          true,
        );
        return;
      }

      const language = this.translate.getCurrentLang() ?? 'en';
      this.uiAlert.showMessage(
        this.translate.instant(
          pluralKey('BREW_IMPORT_BATCH_RESULT', envelopes.length, language),
          { imported: importedCount, count: envelopes.length },
        ),
        undefined,
        undefined,
        false,
      );
    } catch (ex) {
      this.uiLog.error('Import brews from handoff link failed: ' + ex.message);
      await this.removeUnretainedCreatedHandoffPreparations(
        createdPreparationUuids,
        retainedPreparationUuids,
      );
      await this.removeUnretainedCreatedHandoffMills(
        createdMillUuids,
        retainedMillUuids,
      );
      await this.removeUnretainedCreatedHandoffBeans(
        createdBeanUuids,
        retainedBeanUuids,
      );
      await this.uiAlert.hideLoadingSpinner();
      this.uiAlert.showMessage(
        this.brewImportFailureMessage(ex),
        'ERROR_OCCURED',
        undefined,
        true,
      );
    }
  }

  private keepBatchBeanAfterNonDurableRollback(
    error: unknown,
    createdBeanUuidSet: Set<string>,
    retainedBeanUuids: Set<string>,
  ): void {
    if (!this.isNonDurableBrewImportRollbackError(error)) {
      return;
    }

    if (!createdBeanUuidSet.has(error.beanUuid)) {
      return;
    }

    retainedBeanUuids.add(error.beanUuid);
    this.uiLog.error(
      'Import brew from batch handoff link kept handoff-created bean after non-durable brew rollback: ' +
        error.beanUuid +
        ' (brew: ' +
        error.brewUuid +
        ')',
    );
  }

  private async removeUnretainedCreatedHandoffBeans(
    createdBeanUuids: string[],
    retainedBeanUuids: Set<string>,
  ): Promise<void> {
    let cleanupComplete = true;
    try {
      for (const uuid of createdBeanUuids) {
        if (!retainedBeanUuids.has(uuid)) {
          const removed = await this.removeCreatedHandoffBean(uuid);
          cleanupComplete = cleanupComplete && removed;
        }
      }
    } catch (ex) {
      cleanupComplete = false;
      this.uiLog.error(
        'Import brew from handoff link failed while cleaning up beans: ' +
          ex.message,
      );
    }
    if (!cleanupComplete) {
      this.uiLog.error(
        'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
      );
    }
  }

  /**
   * The preparation the failed brew actually points at. A batch entry can
   * resolve to a preparation created for another entry through the name
   * fallback, so the envelope's own type is not enough to find it.
   */
  private resolvedPreparationUuidForRollback(
    error: BrewImportRollbackError | IBrewImportRollbackErrorLike,
    envelope: IHandoffEnvelope,
    createdPreparationUuidsByType: Map<string, string>,
  ): string | undefined {
    if (error.preparationUuid !== undefined && error.preparationUuid !== '') {
      return error.preparationUuid;
    }

    const preparationType = this.handoffPreparationType(envelope);
    return preparationType === undefined
      ? undefined
      : createdPreparationUuidsByType.get(preparationType);
  }

  private keepBatchPreparationAfterNonDurableRollback(
    error: unknown,
    envelope: IHandoffEnvelope,
    createdPreparationUuidsByType: Map<string, string>,
    retainedPreparationUuids: Set<string>,
  ): void {
    if (!this.isNonDurableBrewImportRollbackError(error)) {
      return;
    }

    const uuid = this.resolvedPreparationUuidForRollback(
      error,
      envelope,
      createdPreparationUuidsByType,
    );
    if (uuid === undefined) {
      return;
    }

    retainedPreparationUuids.add(uuid);
    this.uiLog.error(
      'Import brew from batch handoff link kept handoff-created preparation after non-durable brew rollback: ' +
        uuid +
        ' (brew: ' +
        error.brewUuid +
        ')',
    );
  }

  private resolvedMillUuidForRollback(
    error: BrewImportRollbackError | IBrewImportRollbackErrorLike,
    envelope: IHandoffEnvelope,
    createdMillUuidsByName: Map<string, string>,
  ): string | undefined {
    if (error.millUuid !== undefined && error.millUuid !== '') {
      return error.millUuid;
    }

    const millName = this.handoffMillName(envelope);
    return millName === undefined
      ? undefined
      : createdMillUuidsByName.get(millName);
  }

  private keepBatchMillAfterNonDurableRollback(
    error: unknown,
    envelope: IHandoffEnvelope,
    createdMillUuidsByName: Map<string, string>,
    retainedMillUuids: Set<string>,
  ): void {
    if (!this.isNonDurableBrewImportRollbackError(error)) {
      return;
    }

    const uuid = this.resolvedMillUuidForRollback(
      error,
      envelope,
      createdMillUuidsByName,
    );
    if (uuid === undefined) {
      return;
    }

    retainedMillUuids.add(uuid);
    this.uiLog.error(
      'Import brew from batch handoff link kept handoff-created mill after non-durable brew rollback: ' +
        uuid +
        ' (brew: ' +
        error.brewUuid +
        ')',
    );
  }

  private async removeUnretainedCreatedHandoffPreparations(
    createdPreparationUuids: string[],
    retainedPreparationUuids: Set<string>,
  ): Promise<void> {
    let cleanupComplete = true;
    try {
      for (const uuid of createdPreparationUuids) {
        if (!retainedPreparationUuids.has(uuid)) {
          const removed = await this.removeCreatedHandoffPreparation(uuid);
          cleanupComplete = cleanupComplete && removed;
        }
      }
    } catch (ex) {
      cleanupComplete = false;
      this.uiLog.error(
        'Import brew from handoff link failed while cleaning up preparations: ' +
          ex.message,
      );
    }
    if (!cleanupComplete) {
      this.uiLog.error(
        'Import brews from handoff link cleanup incomplete; some handoff-created preparations may remain on disk.',
      );
    }
  }

  private async removeUnretainedCreatedHandoffMills(
    createdMillUuids: string[],
    retainedMillUuids: Set<string>,
  ): Promise<void> {
    let cleanupComplete = true;
    try {
      for (const uuid of createdMillUuids) {
        if (!retainedMillUuids.has(uuid)) {
          const removed = await this.removeCreatedHandoffMill(uuid);
          cleanupComplete = cleanupComplete && removed;
        }
      }
    } catch (ex) {
      cleanupComplete = false;
      this.uiLog.error(
        'Import brew from handoff link failed while cleaning up mills: ' +
          ex.message,
      );
    }
    if (!cleanupComplete) {
      this.uiLog.error(
        'Import brews from handoff link cleanup incomplete; some handoff-created mills may remain on disk.',
      );
    }
  }

  /**
   * Offer to create the coffees a batch mentions, asking once rather than once
   * per brew.
   *
   * Returns the beans this call created, so a batch that then cannot proceed
   * can take them back. A bean the user already had is not in that list and is
   * never touched.
   */
  private async ensureDistinctBeansFromHandoff(
    envelopes: IHandoffEnvelope[],
    createdBeanUuids: string[] = [],
  ): Promise<ICreatedHandoffBean[]> {
    const envelopesByBeanName = new Map<string, IHandoffEnvelope[]>();
    for (const envelope of envelopes) {
      const beanName = this.handoffBeanName(envelope);
      if (beanName === undefined) {
        continue;
      }

      const groupedEnvelopes = envelopesByBeanName.get(beanName) ?? [];
      groupedEnvelopes.push(envelope);
      envelopesByBeanName.set(beanName, groupedEnvelopes);
    }

    const creatableEnvelopes: IHandoffEnvelope[] = [];
    for (const groupedEnvelopes of envelopesByBeanName.values()) {
      const creatableEnvelope = groupedEnvelopes.find((envelope) =>
        this.brewImportService.canCreateBeanFromHandoff(envelope, 'exact'),
      );
      if (creatableEnvelope !== undefined) {
        creatableEnvelopes.push(creatableEnvelope);
      }
    }

    if (creatableEnvelopes.length === 0) {
      return [];
    }

    if (creatableEnvelopes.length === 1) {
      const created = await this.brewImportService.ensureBeanFromHandoff(
        creatableEnvelopes[0],
        'exact',
      );
      const beanName = this.handoffBeanName(creatableEnvelopes[0]);
      if (created === undefined || beanName === undefined) {
        return [];
      }
      createdBeanUuids.push(created);
      return [{ uuid: created, beanName }];
    }

    const count = creatableEnvelopes.length;
    const language = this.translate.getCurrentLang() ?? 'en';
    const choice = await this.uiAlert.showConfirm(
      this.translate.instant(
        pluralKey('BREW_IMPORT_CREATE_BEANS_DESCRIPTION', count, language),
        { count },
      ),
      this.translate.instant(
        pluralKey('BREW_IMPORT_CREATE_BEANS_TITLE', count, language),
        { count },
      ),
      false,
    );
    if (choice !== 'YES') {
      return [];
    }

    const created: ICreatedHandoffBean[] = [];
    try {
      for (const envelope of creatableEnvelopes) {
        const uuid = await this.brewImportService.createBeanFromHandoff(
          envelope,
          'exact',
        );
        const beanName = this.handoffBeanName(envelope);
        if (uuid !== undefined && beanName !== undefined) {
          createdBeanUuids.push(uuid);
          created.push({ uuid, beanName });
        }
      }
    } catch (ex) {
      for (const bean of created) {
        const removed = await this.removeCreatedHandoffBean(bean.uuid);
        if (removed) {
          this.removeCreatedBeanUuid(createdBeanUuids, bean.uuid);
        }
      }
      throw ex;
    }
    return created;
  }

  private removeCreatedBeanUuid(
    createdBeanUuids: string[],
    uuid: string,
  ): void {
    const index = createdBeanUuids.indexOf(uuid);
    if (index >= 0) {
      createdBeanUuids.splice(index, 1);
    }
  }

  /**
   * Offer to create preparation methods a batch names by stable type, asking
   * once for each missing type rather than once per brew.
   */
  private async ensureDistinctPreparationsFromHandoff(
    envelopes: IHandoffEnvelope[],
    createdPreparationUuids: string[] = [],
    createdPreparationUuidsByType: Map<string, string> = new Map(),
  ): Promise<ICreatedHandoffPreparation[]> {
    const envelopesByPreparationType = new Map<string, IHandoffEnvelope[]>();
    for (const envelope of envelopes) {
      const preparationType = this.handoffPreparationType(envelope);
      if (preparationType === undefined) {
        continue;
      }

      const groupedEnvelopes =
        envelopesByPreparationType.get(preparationType) ?? [];
      groupedEnvelopes.push(envelope);
      envelopesByPreparationType.set(preparationType, groupedEnvelopes);
    }

    const creatableEnvelopes: IHandoffEnvelope[] = [];
    for (const groupedEnvelopes of envelopesByPreparationType.values()) {
      const creatableEnvelope = groupedEnvelopes.find((envelope) =>
        this.brewImportService.canCreatePreparationFromHandoff(envelope),
      );
      if (creatableEnvelope !== undefined) {
        creatableEnvelopes.push(creatableEnvelope);
      }
    }

    if (creatableEnvelopes.length === 0) {
      return [];
    }

    const created: ICreatedHandoffPreparation[] = [];
    try {
      for (const envelope of creatableEnvelopes) {
        const uuid =
          await this.brewImportService.ensurePreparationFromHandoff(envelope);
        const preparationType = this.handoffPreparationType(envelope);
        if (uuid !== undefined && preparationType !== undefined) {
          createdPreparationUuids.push(uuid);
          createdPreparationUuidsByType.set(preparationType, uuid);
          created.push({ uuid, preparationType });
        }
      }
    } catch (ex) {
      for (const preparation of created) {
        const removed = await this.removeCreatedHandoffPreparation(
          preparation.uuid,
        );
        if (removed) {
          this.removeCreatedPreparationUuid(
            createdPreparationUuids,
            createdPreparationUuidsByType,
            preparation,
          );
        }
      }
      throw ex;
    }
    return created;
  }

  private removeCreatedPreparationUuid(
    createdPreparationUuids: string[],
    createdPreparationUuidsByType: Map<string, string>,
    preparation: ICreatedHandoffPreparation,
  ): void {
    const index = createdPreparationUuids.indexOf(preparation.uuid);
    if (index >= 0) {
      createdPreparationUuids.splice(index, 1);
    }
    if (
      createdPreparationUuidsByType.get(preparation.preparationType) ===
      preparation.uuid
    ) {
      createdPreparationUuidsByType.delete(preparation.preparationType);
    }
  }

  private async ensureDistinctMillsFromHandoff(
    envelopes: IHandoffEnvelope[],
    createdMillUuids: string[] = [],
    createdMillUuidsByName: Map<string, string> = new Map(),
  ): Promise<ICreatedHandoffMill[]> {
    const envelopesByMillName = new Map<string, IHandoffEnvelope[]>();
    for (const envelope of envelopes) {
      const millName = this.handoffMillName(envelope);
      if (millName === undefined) {
        continue;
      }

      const groupedEnvelopes = envelopesByMillName.get(millName) ?? [];
      groupedEnvelopes.push(envelope);
      envelopesByMillName.set(millName, groupedEnvelopes);
    }

    const creatableEnvelopes: IHandoffEnvelope[] = [];
    for (const groupedEnvelopes of envelopesByMillName.values()) {
      const creatableEnvelope = groupedEnvelopes.find((envelope) =>
        this.brewImportService.canCreateMillFromHandoff(envelope),
      );
      if (creatableEnvelope !== undefined) {
        creatableEnvelopes.push(creatableEnvelope);
      }
    }

    if (creatableEnvelopes.length === 0) {
      return [];
    }

    if (creatableEnvelopes.length === 1) {
      const created = await this.brewImportService.ensureMillFromHandoff(
        creatableEnvelopes[0],
      );
      const millName = this.handoffMillName(creatableEnvelopes[0]);
      if (created === undefined || millName === undefined) {
        return [];
      }
      createdMillUuids.push(created);
      createdMillUuidsByName.set(millName, created);
      return [{ uuid: created, millName }];
    }

    const count = creatableEnvelopes.length;
    const language = this.translate.getCurrentLang() ?? 'en';
    const choice = await this.uiAlert.showConfirm(
      this.translate.instant(
        pluralKey('BREW_IMPORT_CREATE_MILLS_DESCRIPTION', count, language),
        { count },
      ),
      this.translate.instant(
        pluralKey('BREW_IMPORT_CREATE_MILLS_TITLE', count, language),
        { count },
      ),
      false,
    );
    if (choice !== 'YES') {
      return [];
    }

    const created: ICreatedHandoffMill[] = [];
    try {
      for (const envelope of creatableEnvelopes) {
        const uuid =
          await this.brewImportService.createMillFromHandoff(envelope);
        const millName = this.handoffMillName(envelope);
        if (uuid !== undefined && millName !== undefined) {
          createdMillUuids.push(uuid);
          createdMillUuidsByName.set(millName, uuid);
          created.push({ uuid, millName });
        }
      }
    } catch (ex) {
      for (const mill of created) {
        const removed = await this.removeCreatedHandoffMill(mill.uuid);
        if (removed) {
          this.removeCreatedMillUuid(
            createdMillUuids,
            createdMillUuidsByName,
            mill,
          );
        }
      }
      throw ex;
    }
    return created;
  }

  private removeCreatedMillUuid(
    createdMillUuids: string[],
    createdMillUuidsByName: Map<string, string>,
    mill: ICreatedHandoffMill,
  ): void {
    const index = createdMillUuids.indexOf(mill.uuid);
    if (index >= 0) {
      createdMillUuids.splice(index, 1);
    }
    if (createdMillUuidsByName.get(mill.millName) === mill.uuid) {
      createdMillUuidsByName.delete(mill.millName);
    }
  }

  private handoffBeanName(envelope: IHandoffEnvelope): string | undefined {
    const beanName = envelope.bean?.name;
    if (typeof beanName !== 'string') {
      return undefined;
    }
    return beanName.normalize('NFC').trim().toLocaleLowerCase();
  }

  private handoffPreparationType(
    envelope: IHandoffEnvelope,
  ): string | undefined {
    const preparationType = envelope.brew.preparationType;
    if (typeof preparationType !== 'string') {
      return undefined;
    }
    const trimmed = preparationType.trim();
    return trimmed === '' ? undefined : trimmed;
  }

  private handoffMillName(envelope: IHandoffEnvelope): string | undefined {
    const millName = envelope.brew.grinderName;
    if (typeof millName !== 'string') {
      return undefined;
    }
    const normalized = millName.normalize('NFC').trim().toLocaleLowerCase();
    return normalized === '' ? undefined : normalized;
  }

  private brewImportFailureMessage(error: unknown): string {
    if (
      error instanceof Error &&
      error.message.startsWith('Inflated payload exceeds')
    ) {
      return 'BREW_IMPORT_TOO_LARGE';
    }

    return 'BREW_IMPORT_FAILED';
  }

  private importVisualizerShot(_shareCode) {
    this.uiAnalytics.trackEvent(
      IntentHandlerTracking.TITLE,
      IntentHandlerTracking.ACTIONS.VISUALIZER_IMPORT,
    );
    this.visualizerService.importShotWithSharedCode(_shareCode);
  }
  public async addBeanFromServer(_qrCodeId: string) {
    this.uiLog.log('Load bean information from server: ' + _qrCodeId);

    try {
      await this.uiAlert.showLoadingSpinner();
      this.uiAnalytics.trackEvent(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.IMPORT_ROASTER_BEAN,
        _qrCodeId,
      );
      const beanData: ServerBean =
        await this.serverCommunicationService.getBeanInformation(_qrCodeId);
      await this.uiBeanHelper.addScannedQRBean(beanData);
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
