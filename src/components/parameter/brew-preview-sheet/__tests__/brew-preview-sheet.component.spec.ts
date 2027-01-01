import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { takeOver } from '../../../../stores/brews/brew-takeover-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewPreviewSheetComponent } from '../brew-preview-sheet.component';

describe('BrewPreviewSheetComponent', () => {
  it('is named as the page of the fields, which names the form in it', async () => {
    const settings = new Settings();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    const method = new Preparation();
    for (const [data, name] of [
      [method, 'V60'],
      [settings, 'Vorlage'],
    ] as const) {
      const fixture = TestBed.createComponent(BrewPreviewSheetComponent);
      fixture.componentRef.setInput('name', name);
      fixture.componentRef.setInput('data', data);
      fixture.componentRef.setInput('takes', takeOver(undefined, settings));
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('h1')?.textContent?.trim()).toBe(
        `Vorschau · ${name}`,
      );
      // So that the keys can roll it.
      expect(
        element.querySelector<HTMLElement>('app-brew-field-preview').tabIndex,
      ).toBe(0);
      expect(
        element
          .querySelector('app-brew-field-preview [aria-labelledby]')
          ?.getAttribute('aria-labelledby'),
      ).toBe(element.querySelector('h1')?.id);
    }
  });
});
