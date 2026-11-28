import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonIcon,
  IonInput,
  IonItem,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { listOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { CloudModelPickerComponent } from '../../../components/cloud-model-picker/cloud-model-picker.component';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import {
  aiProviderChange,
  modelPlaceholder,
} from '../../../stores/settings/settings-rules';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-ai',
  templateUrl: './settings-ai.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    SelectLabelDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonItem,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonTextarea,
    IonButton,
    IonIcon,
  ],
})
export class SettingsAiComponent {
  private readonly modalCtrl = inject(ModalController);
  private readonly platform = inject(Platform);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly aiProviderEnum = AI_PROVIDER_ENUM;
  protected readonly aiProviderChange = aiProviderChange;
  protected readonly isAppleIntelligenceAvailable =
    this.platform.is('ios') && this.platform.is('capacitor');
  protected readonly modelPlaceholder = computed(() =>
    modelPlaceholder(this.settings().ai_provider),
  );

  public constructor() {
    addIcons({ listOutline });
  }

  protected async openModelPicker(): Promise<void> {
    const settings = this.settings();
    const modal = await this.modalCtrl.create({
      component: CloudModelPickerComponent,
      id: CloudModelPickerComponent.COMPONENT_ID,
      componentProps: {
        provider: settings.ai_provider,
        apiKey: settings.cloud_ai_api_key,
        baseUrl: settings.cloud_ai_base_url,
      },
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<{ modelId?: string }>();
    if (data?.modelId) {
      void this.editor.change({ cloud_ai_model: data.modelId });
    }
  }
}
