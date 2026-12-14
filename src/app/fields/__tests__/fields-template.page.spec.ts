import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Settings } from '../../../classes/settings/settings';
import { BrewFieldListComponent } from '../../../components/parameter/brew-field-list/brew-field-list.component';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsTemplatePage } from '../fields-template.page';

describe('FieldsTemplatePage', () => {
  let change: jasmine.Spy;

  beforeEach(() => {
    change = jasmine.createSpy('change').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [FieldsTemplatePage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: SettingsCommands, useValue: { change } },
        { provide: ModalController, useValue: {} },
        { provide: PreparationCommands, useValue: {} },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  it('is named "Template" and changes the settings in the editor of every method', async () => {
    const fixture = TestBed.createComponent(FieldsTemplatePage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(de.FIELDS_TEMPLATE);
    // The template has no own sentence: it is followed, it follows nothing.
    expect(element.querySelector('.follows')).toBeNull();
    const list = fixture.debugElement.query(
      By.directive(BrewFieldListComponent),
    ).componentInstance as BrewFieldListComponent;

    await list.toggle('tds', 'manage_parameters', false);

    expect(change).toHaveBeenCalledOnceWith({
      manage_parameters: { tds: false },
    });
  });
});
