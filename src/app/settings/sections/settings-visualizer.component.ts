import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, cloudUploadOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { VISUALIZER_SERVER_ENUM } from '../../../enums/settings/visualizerServer';
import { KeysPipe } from '../../../pipes/keys';
import { UIAlert } from '../../../services/uiAlert';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  normalizedVisualizerUrl,
  notUploadedToVisualizer,
  visualizerServerChange,
} from '../../../stores/settings/settings-rules';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-visualizer',
  templateUrl: './settings-visualizer.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    KeysPipe,
    ControlDescriptionDirective,
    SelectLabelDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonItem,
    IonLabel,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonButton,
    IonIcon,
    IonNote,
  ],
})
export class SettingsVisualizerComponent {
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly visualizerServerEnum = VISUALIZER_SERVER_ENUM;

  private readonly brewsChanged = toSignal(
    this.uiBrewStorage.attachOnEvent().pipe(map((_event, count) => count)),
    { initialValue: -1 },
  );
  protected readonly brewsToUpload = computed(() => {
    this.brewsChanged();
    return notUploadedToVisualizer(this.uiBrewStorage.getAllEntries()).length;
  });

  public constructor() {
    addIcons({ checkmarkCircleOutline, cloudUploadOutline });
  }

  protected changeServer(server: VISUALIZER_SERVER_ENUM): void {
    void this.editor.change(
      visualizerServerChange(server, this.settings().visualizer_url),
    );
  }

  protected normalizeUrl(): void {
    const url = this.settings().visualizer_url;
    const normalized = normalizedVisualizerUrl(url);
    if (normalized !== url) {
      void this.editor.change({ visualizer_url: normalized });
    }
  }

  protected async checkConnection(): Promise<void> {
    if (await this.visualizerService.checkConnection()) {
      void this.uiToast.showInfoToastBottom(
        'VISUALIZER.CONNECTION.SUCCESSFULLY',
      );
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
    await this.uiAlert.showLoadingSpinner();
    for (const brew of brews) {
      try {
        await this.visualizerService.uploadToVisualizer(brew, false);
      } catch {
        notAllUploaded = true;
      }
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
