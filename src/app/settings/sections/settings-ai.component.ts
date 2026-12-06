import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { listOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { CloudModelPickerComponent } from '../../../components/cloud-model-picker/cloud-model-picker.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { GEMINI_NANO } from '../../../services/aiBeanImport/gemini-nano';
import {
  isAiProviderOffered,
  isCloudAiProvider,
} from '../../../stores/settings/ai-provider-rules';
import {
  aiProviderChange,
  modelPlaceholder,
} from '../../../stores/settings/settings-rules';
import { openChoice } from '../group/open-choice';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

const PROVIDERS: readonly ChoiceOption<AI_PROVIDER_ENUM>[] = [
  { value: AI_PROVIDER_ENUM.NO_PROVIDER, label: 'AI_PROVIDER_DISABLED' },
  {
    value: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
    label: 'AI_PROVIDER_APPLE_INTELLIGENCE',
  },
  { value: AI_PROVIDER_ENUM.GEMINI_NANO, label: 'AI_PROVIDER_GEMINI_NANO' },
  { value: AI_PROVIDER_ENUM.OPENAI, label: 'AI_PROVIDER_OPENAI' },
  { value: AI_PROVIDER_ENUM.GOOGLE, label: 'AI_PROVIDER_GOOGLE' },
  { value: AI_PROVIDER_ENUM.ANTHROPIC, label: 'AI_PROVIDER_ANTHROPIC' },
  { value: AI_PROVIDER_ENUM.MISTRAL, label: 'AI_PROVIDER_MISTRAL' },
  { value: AI_PROVIDER_ENUM.OPENROUTER, label: 'AI_PROVIDER_OPENROUTER' },
  { value: AI_PROVIDER_ENUM.CUSTOM, label: 'AI_PROVIDER_CUSTOM' },
];

@Component({
  selector: 'app-settings-ai',
  templateUrl: './settings-ai.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ChoiceRowComponent,
    SectionTitleComponent,
    IonList,
    IonItem,
    IonInput,
    IonTextarea,
    IonButton,
    IonIcon,
  ],
})
export class SettingsAiComponent {
  private readonly modalCtrl = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly aiProviderEnum = AI_PROVIDER_ENUM;
  private readonly geminiNano = inject(GEMINI_NANO);
  private readonly hasGeminiNano = signal(false);
  /** On-device models only where the device has them; a stored choice still shows its name. */
  private readonly providers = computed(() => {
    const onDevice = {
      appleIntelligence:
        this.platform.is('ios') && this.platform.is('capacitor'),
      geminiNano: this.hasGeminiNano(),
    };
    return PROVIDERS.filter(({ value }) =>
      isAiProviderOffered(value, onDevice),
    );
  });
  protected readonly providerLabel = computed(() =>
    choiceLabel(PROVIDERS, this.settings().ai_provider),
  );
  protected readonly cloudAi = computed(() =>
    isCloudAiProvider(this.settings().ai_provider),
  );
  protected readonly modelPlaceholder = computed(() =>
    modelPlaceholder(this.settings().ai_provider),
  );

  public constructor() {
    addIcons({ listOutline });
    if (this.platform.is('android') && this.platform.is('capacitor')) {
      this.geminiNano.status().then(
        (status) => this.hasGeminiNano.set(status !== 'unavailable'),
        () => this.hasGeminiNano.set(false),
      );
    }
  }

  protected async chooseProvider(): Promise<void> {
    const current = this.settings().ai_provider;
    const provider = await this.openChoice(
      this.translate.instant('AI_PROVIDER'),
      this.providers(),
      current,
    );
    if (provider !== undefined && provider !== current) {
      await this.editor.change(aiProviderChange(provider));
    }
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
