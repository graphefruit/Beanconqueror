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
import {
  classifyCode,
  matchesIntent,
  type BeanLoadProblem,
} from '../../stores/beans/bean-scan-rules';
import { pluralKey } from '../../stores/core/plural-key';
import { isSanremoProfileLink } from '../../stores/sanremo/own-profile-rules';
import {
  BrewImportService,
  type IImportedBrew,
} from '../brewImport/brew-import.service';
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
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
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

interface ICreatedHandoffBean {
  uuid: string;
  beanName: string;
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
      const imported: IImportedBrew =
        await this.brewImportService.import(envelope);
      if (imported.brew.method_of_preparation === createdPreparationUuid) {
        createdPreparationUuid = undefined;
      }
      if (imported.brew.mill === createdMillUuid) {
        createdMillUuid = undefined;
      }
      createdBeanUuid = undefined;
      await this.uiAlert.hideLoadingSpinner();
      const { flowProfileLost } = imported;
      this.uiAlert.showMessage(
        flowProfileLost
          ? 'BARISTAMODE_SHOT_GRAPH_NOT_SAVED'
          : 'BREW_IMPORT_SUCCESSFUL',
        flowProfileLost ? 'CARE' : undefined,
        undefined,
        true,
      );
    } catch (ex) {
      this.uiLog.error('Import brew from handoff link failed: ' + ex.message);
      // No brew was stored, so nothing uses what was created for it.
      await this.removeCreatedHandoffBean(createdBeanUuid);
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
    if (matchesIntent(url, IntentHandlerService.SUPPORTED_INTENTS.ADD_BREWS)) {
      return IntentHandlerService.SUPPORTED_INTENTS.ADD_BREWS;
    }
    if (matchesIntent(url, IntentHandlerService.SUPPORTED_INTENTS.ADD_BREW)) {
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
    const createdMillUuids: string[] = [];
    const retainedMillUuids = new Set<string>();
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
      );
      await this.ensureDistinctMillsFromHandoff(envelopes, createdMillUuids);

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
      let graphsLost = 0;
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
          if (imported.flowProfileLost) {
            graphsLost++;
          }
        } catch (ex) {
          this.uiLog.error(
            'Import brew from batch handoff link failed: ' + ex.message,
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
              : 'BARISTAMODE_SHOT_GRAPH_NOT_SAVED',
            { count: graphsLost },
          ),
          this.translate.instant('CARE'),
        );
      }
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
          this.removeUuid(createdBeanUuids, bean.uuid);
        }
      }
      throw ex;
    }
    return created;
  }

  private removeUuid(uuids: string[], uuid: string): void {
    const index = uuids.indexOf(uuid);
    if (index >= 0) {
      uuids.splice(index, 1);
    }
  }

  /**
   * Offer to create preparation methods a batch names by stable type, asking
   * once for each missing type rather than once per brew.
   */
  private async ensureDistinctPreparationsFromHandoff(
    envelopes: IHandoffEnvelope[],
    createdPreparationUuids: string[],
  ): Promise<void> {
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

    try {
      for (const envelope of creatableEnvelopes) {
        const uuid =
          await this.brewImportService.ensurePreparationFromHandoff(envelope);
        if (uuid !== undefined) {
          createdPreparationUuids.push(uuid);
        }
      }
    } catch (ex) {
      for (const uuid of [...createdPreparationUuids]) {
        if (await this.removeCreatedHandoffPreparation(uuid)) {
          this.removeUuid(createdPreparationUuids, uuid);
        }
      }
      throw ex;
    }
  }

  private async ensureDistinctMillsFromHandoff(
    envelopes: IHandoffEnvelope[],
    createdMillUuids: string[],
  ): Promise<void> {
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
      return;
    }

    if (creatableEnvelopes.length === 1) {
      const created = await this.brewImportService.ensureMillFromHandoff(
        creatableEnvelopes[0],
      );
      if (created !== undefined) {
        createdMillUuids.push(created);
      }
      return;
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
      return;
    }

    try {
      for (const envelope of creatableEnvelopes) {
        const uuid =
          await this.brewImportService.createMillFromHandoff(envelope);
        if (uuid !== undefined) {
          createdMillUuids.push(uuid);
        }
      }
    } catch (ex) {
      for (const uuid of [...createdMillUuids]) {
        if (await this.removeCreatedHandoffMill(uuid)) {
          this.removeUuid(createdMillUuids, uuid);
        }
      }
      throw ex;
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
