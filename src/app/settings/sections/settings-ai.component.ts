import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonInput, IonItem, IonList, ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { CloudModelPickerComponent } from '../../../components/cloud-model-picker/cloud-model-picker.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { OnDeviceAiCapability } from '../../../services/aiBeanImport/on-device-ai-capability';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  aiProviderChoices,
  aiProviderLabel,
  apiKeyEnd,
  isCloudAiProvider,
  promptAppendixText,
} from '../../../stores/settings/ai-provider-rules';
import { aiProviderChange } from '../../../stores/settings/settings-rules';
import { openChoice } from '../group/open-choice';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';
import { AiPromptSheetComponent } from './ai-prompt-sheet.component';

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
  ],
})
export class SettingsAiComponent {
  private readonly modalCtrl = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly network = inject(LocalNetworkAccess);
  private readonly onDeviceAi = inject(OnDeviceAiCapability);
  private readonly openChoice = openChoice();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly aiProviderEnum = AI_PROVIDER_ENUM;
  /** A stored on-device choice the device cannot run still shows its name. */
  protected readonly providerLabel = computed(() =>
    aiProviderLabel(this.settings().ai_provider),
  );
  protected readonly cloudAi = computed(() =>
    isCloudAiProvider(this.settings().ai_provider),
  );
  protected readonly promptAppendix = computed(() =>
    promptAppendixText(this.settings().cloud_ai_prompt_appendix),
  );

  /** "Show" pressed: the key in full. */
  protected readonly keyShown = signal(false);
  /** The key field has focus. */
  protected readonly keyEditing = signal(false);
  /**
   * The key in the field: while it is typed in, a settings change arriving
   * meanwhile does not replace what is being typed.
   */
  protected readonly keyValue = linkedSignal<
    { key: string; editing: boolean },
    string
  >({
    source: () => ({
      key: this.settings().cloud_ai_api_key,
      editing: this.keyEditing(),
    }),
    computation: ({ key, editing }, previous) =>
      editing && previous ? previous.value : key,
  });
  /** The end shown beside the hidden key, while it is not typed in. */
  protected readonly keyEnd = computed(() =>
    this.keyShown() || this.keyEditing()
      ? ''
      : apiKeyEnd(this.settings().cloud_ai_api_key),
  );
  /** The end said character by character: "7 Q x 2". */
  protected readonly keyEndSaid = computed(() => [...this.keyEnd()].join(' '));

  protected async chooseProvider(): Promise<void> {
    const current = this.settings().ai_provider;
    const provider = await this.openChoice(
      this.translate.instant('AI_PROVIDER'),
      aiProviderChoices(this.onDeviceAi.onDevice()),
      current,
    );
    if (provider !== undefined && provider !== current) {
      await this.editor.change(aiProviderChange(provider));
    }
  }

  protected async chooseModel(): Promise<void> {
    const settings = this.settings();
    if (
      !(await this.network.allowedOrTold(settings.cloud_ai_base_url, 'always'))
    ) {
      return;
    }
    const model = await CloudModelPickerComponent.choose(
      this.modalCtrl,
      this.tabletLayout.tablet(),
      {
        provider: settings.ai_provider,
        providerName: this.translate.instant(this.providerLabel()),
        apiKey: settings.cloud_ai_api_key,
        baseUrl: settings.cloud_ai_base_url,
        value: settings.cloud_ai_model,
      },
    );
    if (model !== undefined && model !== settings.cloud_ai_model) {
      await this.editor.change({ cloud_ai_model: model });
    }
  }

  protected async editPromptAppendix(): Promise<void> {
    await openSheet(this.modalCtrl, {
      component: AiPromptSheetComponent,
      props: {},
      tablet: this.tabletLayout.tablet(),
    });
  }

  protected saveKey(key: string | null | undefined): void {
    void this.editor.change({ cloud_ai_api_key: key ?? '' });
  }
}
