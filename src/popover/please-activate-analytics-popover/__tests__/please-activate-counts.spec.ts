import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { PleaseActivateAnalyticsPopoverComponent } from '../please-activate-analytics-popover.component';

/** A storage that only counts: building the instances is not allowed. */
function countOnlyStorage(_count: number) {
  return {
    getRawEntries: () => new Array<unknown>(_count).fill({}),
    getAllEntries: jasmine
      .createSpy('getAllEntries')
      .and.throwError('builds every instance'),
  };
}

describe('PleaseActivateAnalyticsPopoverComponent counts', () => {
  it('counts beans and brews from the stored entries', () => {
    const beans = countOnlyStorage(3);
    const brews = countOnlyStorage(30000);
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: {} },
        { provide: Platform, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        { provide: SettingsStore, useValue: new FakeSettingsStore() },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIBrewStorage, useValue: brews },
      ],
    });

    const component = TestBed.runInInjectionContext(
      () => new PleaseActivateAnalyticsPopoverComponent(),
    );

    expect(component.beansCount).toBe(3);
    expect(component.brewsCount).toBe(30000);
    expect(beans.getAllEntries).not.toHaveBeenCalled();
    expect(brews.getAllEntries).not.toHaveBeenCalled();
  });
});
