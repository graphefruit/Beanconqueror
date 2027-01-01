import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonSpinner,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, cloudUploadOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { HeldKeyDirective } from '../../../directive/held-key.directive';
import { VISUALIZER_SERVER_ENUM } from '../../../enums/settings/visualizerServer';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  normalizedVisualizerUrl,
  notUploadedToVisualizer,
  visualizerServerChange,
} from '../../../stores/settings/settings-rules';
import { openChoice } from '../group/open-choice';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

const SERVERS: readonly ChoiceOption<VISUALIZER_SERVER_ENUM>[] = Object.values(
  VISUALIZER_SERVER_ENUM,
).map((server) => ({ value: server, label: `VISUALIZER.SERVER.${server}` }));

@Component({
  selector: 'app-settings-visualizer',
  templateUrl: './settings-visualizer.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    HeldKeyDirective,
    ChoiceRowComponent,
    SectionTitleComponent,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonInput,
    IonButton,
    IonIcon,
    IonNote,
    IonSpinner,
  ],
})
export class SettingsVisualizerComponent {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly network = inject(LocalNetworkAccess);
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly visualizerServerEnum = VISUALIZER_SERVER_ENUM;

  private readonly brewsChanged = toSignal(
    this.uiBrewStorage.attachOnEvent().pipe(map((_event, count) => count)),
    { initialValue: -1 },
  );
  protected readonly brewsToUpload = computed(() => {
    this.brewsChanged();
    return notUploadedToVisualizer(this.uiBrewStorage.getRawEntries()).length;
  });

  /** The server is asked whether it answers. */
  protected readonly checking = signal(false);

  public constructor() {
    addIcons({ checkmarkCircleOutline, cloudUploadOutline });
  }

  protected readonly serverLabel = computed(() =>
    choiceLabel(SERVERS, this.settings().visualizer_server),
  );

  protected async chooseServer(): Promise<void> {
    const current = this.settings().visualizer_server;
    const server = await this.openChoice(
      this.translate.instant('VISUALIZER.CHOOSE_SERVER'),
      SERVERS,
      current,
    );
    if (server !== undefined && server !== current) {
      await this.editor.change(
        visualizerServerChange(server, this.settings().visualizer_url),
      );
    }
  }

  protected normalizeUrl(): void {
    const url = this.settings().visualizer_url;
    const normalized = normalizedVisualizerUrl(url);
    if (normalized !== url) {
      void this.editor.change({ visualizer_url: normalized });
    }
  }

  protected async checkConnection(): Promise<void> {
    // Not switched off meanwhile: that would drop the focus to the page.
    if (this.checking()) {
      return;
    }
    this.checking.set(true);
    let reached: boolean;
    try {
      const url = this.settings().visualizer_url;
      if (!(await this.network.allowedOrTold(url, 'always'))) {
        return;
      }
      reached = await this.visualizerService.checkConnection();
    } finally {
      this.checking.set(false);
    }
    if (reached) {
      void this.uiToast.showInfoToast('VISUALIZER.CONNECTION.SUCCESSFULLY');
    } else {
      void this.uiAlert.showMessage(
        'VISUALIZER.CONNECTION.UNSUCCESSFULLY',
        undefined,
        undefined,
        true,
      );
    }
  }

  protected async uploadBrews(): Promise<void> {
    const brews = notUploadedToVisualizer(this.uiBrewStorage.getAllEntries());
    let notAllUploaded = false;
    await this.uiAlert.showLoadingCount(
      'WAIT.UPLOAD',
      brews.length,
      'WAIT.UPLOAD_ONE',
    );
    for (const [at, brew] of brews.entries()) {
      try {
        await this.visualizerService.uploadToVisualizer(brew, false);
      } catch {
        notAllUploaded = true;
      }
      this.uiAlert.setLoadingCount('WAIT.UPLOAD', at + 1, brews.length);
    }
    await this.uiAlert.hideLoadingSpinner();
    void this.uiAlert.showMessage(
      notAllUploaded
        ? 'VISUALIZER.NOT_ALL_SHOTS_UPLOADED'
        : 'VISUALIZER.ALL_SHOTS_UPLOADED',
      undefined,
      undefined,
      true,
    );
  }
}
