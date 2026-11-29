import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PreparationSortFilterHelperService } from '../../../../services/preparationSortFilterHelper/preparation-sort-filter-helper.service';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { PreparationModalSelectComponent } from '../preparation-modal-select.component';

function method(name: string, device: PreparationDeviceType): Preparation {
  const preparation = new Preparation();
  preparation.name = name;
  preparation.config.uuid = name;
  preparation.connectedPreparationDevice.type = device;
  return preparation;
}

function render(methods: Preparation[]): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: ModalController, useValue: {} },
      { provide: UIPreparationStorage, useValue: { getAllEntries: () => [] } },
      {
        provide: UIPreparationHelper,
        useValue: { getAllBrewsForThisPreparation: () => [] },
      },
      {
        provide: UISettingsStorage,
        useValue: { getSettings: () => new Settings() },
      },
      {
        provide: PreparationSortFilterHelperService,
        useValue: { initializePreparationsView: () => methods },
      },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', {
    PREPARATION_CONNECTED_TO: '{{name}}, connected to {{device}}',
    PREPARATION_DEVICE: { TYPE: { SANREMO_YOU: 'Sanremo YOU' } },
  });
  translate.use('en');
  const fixture = TestBed.createComponent(PreparationModalSelectComponent);
  Object.assign(fixture.componentInstance, {
    multiple: false,
    selectedValues: [],
  });
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PreparationModalSelectComponent', () => {
  it('names a method with a machine after the method and the machine, with a decorative icon', () => {
    const host = render([
      method('Espresso', PreparationDeviceType.SANREMO_YOU),
      method('V60', PreparationDeviceType.NONE),
    ]);
    const [espresso, v60] = Array.from(
      host.querySelectorAll<HTMLElement>('ion-radio .choice-label'),
    );

    expect(espresso.querySelector('.visually-hidden').textContent).toBe(
      'Espresso, connected to Sanremo YOU',
    );
    expect(
      espresso.querySelector('[aria-hidden="true"]:not(ion-icon)').textContent,
    ).toBe(' Espresso');
    expect(espresso.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(v60.textContent.trim()).toBe('V60');
    expect(v60.querySelector('ion-icon')).toBeNull();
  });
});
