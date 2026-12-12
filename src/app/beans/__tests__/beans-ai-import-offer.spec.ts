import { signal } from '@angular/core';

import { Settings } from '../../../classes/settings/settings';
import { PopoverAction } from '../../../components/actions-popover/actions-popover.component';
import { BEAN_IMPORT_ACTION } from '../../../enums/beans/beanImportAction';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { OnDeviceAi } from '../../../stores/settings/ai-provider-rules';
import { BeansPage } from '../beans.page';

interface ImportMenu {
  buildImportActions(): PopoverAction[];
}

describe('BeansPage AI import in the import menu', () => {
  const NOWHERE: OnDeviceAi = { appleIntelligence: false, geminiNano: false };

  function offersAiImport(
    provider: AI_PROVIDER_ENUM,
    platforms: string[],
    onDevice: OnDeviceAi,
  ): boolean[] {
    const settings = Object.assign(new Settings(), { ai_provider: provider });
    const page = Object.assign(Object.create(BeansPage.prototype), {
      platform: { is: (name: string) => platforms.includes(name) },
      uiSettingsStorage: { getSettings: () => settings },
      onDeviceAi: { onDevice: signal(onDevice) },
    }) as ImportMenu;
    return page
      .buildImportActions()
      .filter(({ role }) =>
        [
          BEAN_IMPORT_ACTION.AI_IMPORT,
          BEAN_IMPORT_ACTION.AI_IMPORT_MULTI,
        ].includes(role as BEAN_IMPORT_ACTION),
      )
      .map(({ visible }) => visible === true);
  }

  it('offers it with Gemini Nano on a phone that has it', () => {
    expect(
      offersAiImport(AI_PROVIDER_ENUM.GEMINI_NANO, ['android', 'capacitor'], {
        ...NOWHERE,
        geminiNano: true,
      }),
    ).toEqual([true, true]);
  });

  it('hides it with Gemini Nano restored onto a phone without it, such as a Pixel 2 XL', () => {
    expect(
      offersAiImport(
        AI_PROVIDER_ENUM.GEMINI_NANO,
        ['android', 'capacitor'],
        NOWHERE,
      ),
    ).toEqual([false, false]);
  });

  it('hides it with Apple Intelligence on an iPhone without it', () => {
    expect(
      offersAiImport(
        AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
        ['ios', 'capacitor'],
        NOWHERE,
      ),
    ).toEqual([false, false]);
  });

  it('offers it with Apple Intelligence on an iPhone that has it', () => {
    expect(
      offersAiImport(
        AI_PROVIDER_ENUM.APPLE_INTELLIGENCE,
        ['ios', 'capacitor'],
        { ...NOWHERE, appleIntelligence: true },
      ),
    ).toEqual([true, true]);
  });
});
