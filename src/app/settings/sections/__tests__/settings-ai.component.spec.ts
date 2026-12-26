import { TestBed } from '@angular/core/testing';

import { CapgoLLM } from '@capgo/capacitor-llm';
import { CapgoLLMWeb } from '@capgo/capacitor-llm/dist/esm/web';

import { CloudModelPickerComponent } from '../../../../components/cloud-model-picker/cloud-model-picker.component';
import { AI_PROVIDER_ENUM } from '../../../../enums/settings/aiProvider';
import {
  GEMINI_NANO,
  GeminiNano,
} from '../../../../services/aiBeanImport/gemini-nano';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import {
  nameOf,
  SectionHarness,
} from '../../../../test-utils/settings-section-harness';
import { AiPromptSheetComponent } from '../ai-prompt-sheet.component';
import { SettingsAiComponent } from '../settings-ai.component';

describe('SettingsAiComponent', () => {
  let harness: SectionHarness<SettingsAiComponent>;
  let nano: jasmine.SpyObj<GeminiNano>;
  let appleReadiness: jasmine.Spy;

  // The plugin loads its web part on the first call, which takes longer than rendering waits.
  beforeAll(() => CapgoLLM.getReadiness());

  beforeEach(() => {
    nano = jasmine.createSpyObj<GeminiNano>('GeminiNano', {
      status: Promise.resolve('available'),
      download: Promise.resolve(),
    });
    appleReadiness = spyOn(CapgoLLMWeb.prototype, 'getReadiness').and.resolveTo(
      { readiness: 'ready' },
    );
    harness = new SectionHarness(SettingsAiComponent, [
      { provide: GEMINI_NANO, useValue: nano },
    ]);
    harness.configure();
    harness.given({
      ai_provider: AI_PROVIDER_ENUM.ANTHROPIC,
      cloud_ai_api_key: 'sk-ant-4fTq9xV27Qx2',
    });
  });

  function keyField(): HTMLIonInputElement | null {
    return harness.element.querySelector<HTMLIonInputElement>(
      'ion-input[name="cloud_ai_api_key"]',
    );
  }

  function keyToggle(): HTMLButtonElement {
    return harness.element.querySelector<HTMLButtonElement>(
      '.key-row > button',
    );
  }

  function rowName(label: string): string {
    return nameOf(harness.choiceRow(harness.t(label)));
  }

  describe('the provider', () => {
    async function offered(): Promise<
      { value: unknown; head?: string; hint?: string }[]
    > {
      await harness.render();
      await harness.choose(harness.t('AI_PROVIDER'));
      return harness.offered().options;
    }

    async function offeredProviders(): Promise<unknown[]> {
      return (await offered()).map(({ value }) => value);
    }

    it('offers no on-device model outside the app', async () => {
      const providers = await offeredProviders();

      expect(providers.length).toBe(7);
      expect(providers).not.toContain(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);
      expect(providers).not.toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
    });

    it('groups the services reached with the own key below their head', async () => {
      const options = await offered();

      expect(options[0].value).toBe(AI_PROVIDER_ENUM.NO_PROVIDER);
      expect(options[1]).toEqual(
        jasmine.objectContaining({
          value: AI_PROVIDER_ENUM.OPENAI,
          head: 'AI_PROVIDER_GROUP_OWN_KEY',
        }),
      );
    });

    it('offers Apple Intelligence on an iPhone that has it, also while it is off, in a group of its own', async () => {
      harness.platforms = ['ios', 'capacitor'];
      appleReadiness.and.resolveTo({
        readiness: 'Apple Intelligence is not enabled',
      });

      const options = await offered();

      expect(options.length).toBe(8);
      expect(options[1]).toEqual(
        jasmine.objectContaining({
          value: AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
          head: 'AI_PROVIDER_GROUP_DEVICE',
          hint: 'AI_PROVIDER_WITHOUT_KEY',
        }),
      );
    });

    it('hides Apple Intelligence on iPhones without it', async () => {
      harness.platforms = ['ios', 'capacitor'];
      appleReadiness.and.resolveTo({
        readiness: 'Device is not eligible for Apple Intelligence',
      });

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
      );
    });

    it('offers Gemini Nano in the Android app where the device has it', async () => {
      harness.platforms = ['android', 'capacitor'];

      const providers = await offeredProviders();

      expect(providers).toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
      expect(providers).not.toContain(AI_PROVIDER_ENUM.APPLE_INTELLIGENCE);
    });

    it('offers Gemini Nano while its model still has to be downloaded', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.resolveTo('downloadable');

      expect(await offeredProviders()).toContain(AI_PROVIDER_ENUM.GEMINI_NANO);
    });

    it('hides Gemini Nano on Android devices without it, such as a Pixel 2 XL', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.resolveTo('unavailable');

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
    });

    it('hides Gemini Nano when the device cannot tell', async () => {
      harness.platforms = ['android', 'capacitor'];
      nano.status.and.rejectWith(new Error('AICore not installed'));

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
    });

    it('never asks for Gemini Nano outside the Android app', async () => {
      harness.platforms = ['ios', 'capacitor'];

      expect(await offeredProviders()).not.toContain(
        AI_PROVIDER_ENUM.GEMINI_NANO,
      );
      expect(nano.status).not.toHaveBeenCalled();
    });

    it('names a chosen Gemini Nano, also where the device cannot run it, and asks for no key', async () => {
      harness.given({ ai_provider: AI_PROVIDER_ENUM.GEMINI_NANO });

      await harness.render();

      expect(rowName('AI_PROVIDER')).toBe('Provider, Gemini Nano');
      expect(keyField()).toBeNull();
      expect(harness.choiceRow(harness.t('CLOUD_AI_MODEL'))).toBeUndefined();
    });

    it('empties key, model and address when the provider changes', async () => {
      harness.given({
        ai_provider: AI_PROVIDER_ENUM.ANTHROPIC,
        cloud_ai_api_key: 'key',
        cloud_ai_model: 'claude',
      });
      await harness.render();

      await harness.choose(harness.t('AI_PROVIDER'), AI_PROVIDER_ENUM.OPENAI);

      expect(harness.stored()).toEqual(
        jasmine.objectContaining({
          ai_provider: AI_PROVIDER_ENUM.OPENAI,
          cloud_ai_api_key: '',
          cloud_ai_model: '',
        }),
      );
    });
  });

  describe('the API key', () => {
    /** Anything of the hidden key shown beside its dots. */
    function keyEnd(): Element | null {
      return harness.element.querySelector('ion-input [slot="end"]');
    }

    function keySaid(): string {
      return harness.element
        .querySelector('ion-input [slot="label"]')
        .textContent.replace(/\s+/g, ' ')
        .trim();
    }

    async function focusKey(): Promise<void> {
      keyField().dispatchEvent(new CustomEvent('ionFocus'));
      await harness.settle();
    }

    it('is hidden as a password, nothing of it shown beside its dots', async () => {
      await harness.render();

      expect(keyField().type).toBe('password');
      expect(keyField().value).toBe('sk-ant-4fTq9xV27Qx2');
      expect(keyEnd()).toBeNull();
      expect(keySaid()).toBe('API key, hidden');
    });

    it('is not said hidden while there is no key', async () => {
      harness.given({ ai_provider: AI_PROVIDER_ENUM.OPENAI });
      await harness.render();

      expect(keySaid()).toBe('API key');
    });

    it('keeps what is typed on the first key press: the field is not emptied', async () => {
      await harness.render();

      expect(keyField().clearOnEdit).toBeFalse();
    });

    it('stays a password field while it is typed in', async () => {
      await harness.render();

      await focusKey();

      expect(keyField().type).toBe('password');
      expect(keyField().value).toBe('sk-ant-4fTq9xV27Qx2');
      expect(keySaid()).toBe('API key, hidden');
    });

    it('is shown whole with "Show", which says what it shows', async () => {
      await harness.render();
      expect(keyToggle().textContent.trim()).toBe('Show');
      expect(keyToggle().getAttribute('aria-label')).toBe('Show API key');
      expect(keyToggle().hasAttribute('aria-pressed')).toBeFalse();

      keyToggle().click();
      await harness.settle();

      expect(keyField().type).toBe('text');
      expect(keySaid()).toBe('API key');
      expect(keyToggle().textContent.trim()).toBe('Hide');
      expect(keyToggle().getAttribute('aria-label')).toBe('Hide API key');
    });

    it('keeps what is being typed when other settings arrive meanwhile', async () => {
      await harness.render();
      await focusKey();

      await TestBed.inject(SettingsCommands).change({
        cloud_ai_api_key: 'sk-from-elsewhere',
      });
      await harness.settle();
      expect(keyField().value).toBe('sk-ant-4fTq9xV27Qx2');

      keyField().dispatchEvent(new CustomEvent('ionBlur'));
      await harness.settle();
      expect(keyField().value).toBe('sk-from-elsewhere');
    });

    it('stores the key typed once the field is left', async () => {
      await harness.render();
      await focusKey();

      keyField().dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'sk-new-key' } }),
      );
      keyField().dispatchEvent(new CustomEvent('ionBlur'));
      await harness.settle();

      expect(harness.stored().cloud_ai_api_key).toBe('sk-new-key');
      expect(keyEnd()).toBeNull();
    });
  });

  describe('the model', () => {
    it('says that none is chosen yet', async () => {
      await harness.render();

      expect(rowName('CLOUD_AI_MODEL')).toBe('Model, Not chosen');
    });

    it('shows the stored model in a monospace font, also one no list has', async () => {
      harness.given({
        ai_provider: AI_PROVIDER_ENUM.OPENAI,
        cloud_ai_api_key: 'key',
        cloud_ai_model: 'gpt-4-old',
      });
      await harness.render();

      const row = harness.choiceRow(harness.t('CLOUD_AI_MODEL'));
      expect(nameOf(row)).toBe('Model, gpt-4-old');
      expect(row.querySelector('.value').classList).toContain('code');
    });

    it('stores the model chosen in its sheet', async () => {
      harness.given({
        ai_provider: AI_PROVIDER_ENUM.ANTHROPIC,
        cloud_ai_api_key: 'key',
        cloud_ai_model: 'claude-old',
      });
      await harness.render();

      await harness.choose(harness.t('CLOUD_AI_MODEL'), 'claude-new');

      expect(harness.modalCtrl.create.calls.mostRecent().args).toEqual([
        jasmine.objectContaining({
          component: CloudModelPickerComponent,
          componentProps: {
            provider: AI_PROVIDER_ENUM.ANTHROPIC,
            providerName: 'Anthropic Claude',
            apiKey: 'key',
            baseUrl: harness.initial.cloud_ai_base_url,
            value: 'claude-old',
            tablet: false,
          },
        }),
      ]);
      expect(harness.stored().cloud_ai_model).toBe('claude-new');
    });

    it('asks an own server for its models only with access to it', async () => {
      harness.given({ cloud_ai_base_url: 'http://10.0.0.9/v1' });
      await harness.render();
      const told = spyOn(
        TestBed.inject(LocalNetworkAccess),
        'allowedOrTold',
      ).and.resolveTo(false);
      await harness.call('chooseModel');

      expect(told).toHaveBeenCalledOnceWith('http://10.0.0.9/v1', 'always');
      expect(harness.modalCtrl.create).not.toHaveBeenCalled();
    });

    it('keeps the model when its sheet is closed', async () => {
      await harness.render();
      const writes = harness.db.writes('SETTINGS');

      await harness.choose(harness.t('CLOUD_AI_MODEL'));

      expect(harness.db.writes('SETTINGS')).toBe(writes);
    });
  });

  it('asks for no address for a known service', async () => {
    await harness.render();

    expect(harness.element.querySelector('#ai\\.baseUrl')).toBeNull();
  });

  it('asks for the address of an own endpoint before its model', async () => {
    harness.given({ ai_provider: AI_PROVIDER_ENUM.CUSTOM });
    await harness.render();

    const ids = [...harness.element.querySelectorAll('[id^="ai."]')].map(
      (control) => control.id,
    );
    expect(ids).toEqual([
      'ai.provider',
      'ai.apiKey',
      'ai.baseUrl',
      'ai.model',
      'ai.promptAppendix',
    ]);
  });

  describe('the prompt appendix', () => {
    it('is advanced and says when it is empty', async () => {
      await harness.render();

      expect(
        [...harness.element.querySelectorAll('.bq-section-title')].map(
          (title) => title.textContent.trim(),
        ),
      ).toEqual(['AI bean import', 'Advanced']);
      expect(rowName('CLOUD_AI_PROMPT_APPENDIX')).toBe(
        'Prompt appendix, Empty',
      );
    });

    it('shows the start of its text', async () => {
      harness.given({
        ai_provider: AI_PROVIDER_ENUM.OPENAI,
        cloud_ai_prompt_appendix: 'Roast date as DD.MM.YY\nMore',
      });
      await harness.render();

      expect(rowName('CLOUD_AI_PROMPT_APPENDIX')).toBe(
        'Prompt appendix, Roast date as DD.MM.YY…',
      );
    });

    it('opens its sheet', async () => {
      await harness.render();

      await harness.choose(harness.t('CLOUD_AI_PROMPT_APPENDIX'));

      expect(harness.modalCtrl.create).toHaveBeenCalledWith(
        jasmine.objectContaining({ component: AiPromptSheetComponent }),
      );
    });

    it('is not offered while switched off', async () => {
      harness.given({ ai_provider: AI_PROVIDER_ENUM.NO_PROVIDER });
      await harness.render();

      expect(
        harness.choiceRow(harness.t('CLOUD_AI_PROMPT_APPENDIX')),
      ).toBeUndefined();
      expect(harness.element.querySelectorAll('.bq-section-title').length).toBe(
        1,
      );
    });
  });
});

describe('AiPromptSheetComponent', () => {
  let harness: SectionHarness<AiPromptSheetComponent>;

  beforeEach(() => {
    harness = new SectionHarness(AiPromptSheetComponent);
    harness.configure();
    harness.given({ cloud_ai_prompt_appendix: 'Old' });
  });

  function field(): HTMLIonTextareaElement {
    return harness.element.querySelector('ion-textarea');
  }

  async function type(text: string): Promise<void> {
    field().dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: text } }),
    );
    await harness.settle();
  }

  it('starts with the stored text and says where it goes', async () => {
    await harness.render();

    expect(field().value).toBe('Old');
    // Shown above the field; Ionic gives the field its helper text as its
    // description, hidden below it.
    const shown = harness.element.querySelector('p.hint');
    expect(shown.textContent.trim()).toBe(
      'Added to every request that reads a bean label.',
    );
    expect(shown.getAttribute('aria-hidden')).toBe('true');
    expect(field().helperText).toBe(shown.textContent.trim());
    expect(field().classList).toContain('bq-hint-said');
  });

  it('saves what is typed once it closes, however it is closed', async () => {
    await harness.render();
    await type('Roast date as DD.MM.YY');
    expect(harness.stored().cloud_ai_prompt_appendix).toBe('Old');

    harness.fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(harness.stored().cloud_ai_prompt_appendix).toBe(
      'Roast date as DD.MM.YY',
    );
  });

  it('writes nothing when the text is unchanged', async () => {
    await harness.render();
    const writes = harness.db.writes('SETTINGS');
    await type('Old');

    harness.fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(harness.db.writes('SETTINGS')).toBe(writes);
  });

  it('closes the sheet it sits in with "Done"', async () => {
    await harness.render();
    const modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(harness.element);
    document.body.append(modal);

    harness.element
      .querySelector<HTMLElement>('app-save-line ion-button')
      .click();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    modal.remove();
  });
});
