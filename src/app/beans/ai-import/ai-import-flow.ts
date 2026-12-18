import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { CloudAIBeanImportService } from '../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../../services/aiBeanImport/on-device-ai-bean-import.service';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIImage } from '../../../services/uiImage';
import {
  aiImportProblemView,
  readinessProblem,
} from '../../../stores/beans/bean-ai-import-rules';
import { isCloudAiProvider } from '../../../stores/settings/ai-provider-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { AiImportProblemSheetComponent } from './ai-import-problem-sheet.component';
import { AiImportOutcome, AiImportPage } from './ai-import.page';

/**
 * "AI import" from "Scan pack" and from a new bean: what keeps it from
 * running is said first, then the camera opens at once and the photo page
 * follows, with the photo or, when the camera was closed, without one.
 */
@Service()
export class AiImportFlow {
  private readonly modalController = inject(ModalController);
  private readonly settings = inject(SettingsStore).settings;
  private readonly cloudImport = inject(CloudAIBeanImportService);
  private readonly deviceImport = inject(OnDeviceAIBeanImportService);
  private readonly uiImage = inject(UIImage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly text = appText();

  /** Resolves how the import ended; nothing when it was cancelled. */
  public async run(): Promise<AiImportOutcome | undefined> {
    const cloud = isCloudAiProvider(this.settings().ai_provider);
    this.track(
      cloud
        ? BEAN_TRACKING.ACTIONS.AI_IMPORT_CLOUD_START
        : BEAN_TRACKING.ACTIONS.AI_IMPORT_START,
    );
    const readiness = cloud
      ? this.cloudImport.checkReadiness()
      : await this.deviceImport.checkReadiness();
    if (!readiness.ready) {
      this.track(BEAN_TRACKING.ACTIONS.AI_IMPORT_NOT_AVAILABLE);
      const view = aiImportProblemView(readinessProblem(readiness.reason));
      const action = await AiImportProblemSheetComponent.ask(
        this.modalController,
        this.tabletLayout.tablet(),
        view,
        this.text(view.title),
      );
      return action === 'settings' && view.setting
        ? { kind: 'settings', setting: view.setting }
        : undefined;
    }
    let photos: string[] = [];
    try {
      photos = [await this.uiImage.takePhoto()];
    } catch (error) {
      // Closing the camera is no error: the page shows without a photo.
      this.uiImage.reportPhotoNotAdded(error);
    }
    return AiImportPage.open(this.modalController, photos);
  }

  /**
   * An import whose page closed before it ended, e.g. "Scan pack" closed
   * meanwhile: its photos go, as no form takes them any more.
   */
  public async discard(outcome: AiImportOutcome): Promise<void> {
    if (outcome.kind === 'settings') {
      return;
    }
    for (const path of outcome.photos) {
      await this.uiImage.deletePhoto(outcome, path);
    }
  }

  private track(action: string): void {
    this.uiAnalytics.trackEvent(BEAN_TRACKING.TITLE, action);
  }
}
