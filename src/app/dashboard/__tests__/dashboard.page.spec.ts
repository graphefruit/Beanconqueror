import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Settings } from '../../../classes/settings/settings';
import { environment } from '../../../environments/environment';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIStatistic } from '../../../services/uiStatistic';
import {
  UnwrappedService,
  UnwrappedStats,
} from '../../../services/unwrapped/unwrapped.service';
import { DashboardPage } from '../dashboard.page';

describe('DashboardPage - Unwrapped visibility', () => {
  let component: DashboardPage;
  let getUnwrappedData: jasmine.Spy<UnwrappedService['getUnwrappedData']>;
  let hasUnwrappedData: jasmine.Spy<UnwrappedService['hasUnwrappedData']>;
  let originalFlag: boolean;

  const stats: UnwrappedStats = {
    year: 2026,
    totalBeans: 1,
    totalWeight: 250,
    topCountries: [],
    topRoasters: [],
    favoriteRoast: '',
    averageRating: 0,
    mostExpensiveBean: null,
    topProcessingMethods: [],
    topVarieties: [],
    topPreparations: [],
    topGrinders: [],
    totalCost: 0,
    totalBrews: 0,
    totalCaffeine: 0,
    averageBrewsPerDay: 0,
    mostActiveDay: { date: '', count: 0 },
    mostActiveHour: { hour: 0, count: 0 },
    mostUsedBean: null,
    bestRatedBean: null,
  };

  beforeEach(() => {
    originalFlag = environment.SHOW_UNWRAPPED;
    environment.SHOW_UNWRAPPED = false;
    jasmine.clock().install();

    getUnwrappedData = jasmine
      .createSpy('getUnwrappedData')
      .and.returnValue(stats);
    hasUnwrappedData = jasmine
      .createSpy('hasUnwrappedData')
      .and.returnValue(true);

    TestBed.configureTestingModule({
      providers: [
        DashboardPage,
        {
          provide: UnwrappedService,
          useValue: { getUnwrappedData, hasUnwrappedData },
        },
        ...[
          UIStatistic,
          UIBrewStorage,
          UIBrewHelper,
          ChangeDetectorRef,
          Router,
          UIBeanStorage,
          UIBeanHelper,
          UISettingsStorage,
          UIPreparationStorage,
          UIMillStorage,
          ModalController,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    component = TestBed.inject(DashboardPage);
  });

  afterEach(() => {
    environment.SHOW_UNWRAPPED = originalFlag;
    jasmine.clock().uninstall();
  });

  for (let month = 0; month < 11; month++) {
    it(`should hide Unwrapped in month ${month + 1} even with 2026 data`, () => {
      jasmine.clock().mockDate(new Date(2026, month, 15));

      expect(component.showUnwrapped).toBeFalse();
      expect(hasUnwrappedData).not.toHaveBeenCalled();
    });
  }

  it('should show Unwrapped from the start of December with 2026 data', () => {
    jasmine.clock().mockDate(new Date(2026, 11, 1));

    expect(component.showUnwrapped).toBeTrue();
    expect(hasUnwrappedData).toHaveBeenCalledWith(2026);
  });

  it('should not build the recap to decide on the button', () => {
    jasmine.clock().mockDate(new Date(2026, 11, 15));

    expect(component.showUnwrapped).toBeTrue();
    expect(getUnwrappedData).not.toHaveBeenCalled();
  });

  it('should hide Unwrapped in December without 2026 data', () => {
    jasmine.clock().mockDate(new Date(2026, 11, 15));
    hasUnwrappedData.and.returnValue(false);

    expect(component.showUnwrapped).toBeFalse();
  });

  it('should show the 2026 recap at the start of January 2027', () => {
    jasmine.clock().mockDate(new Date(2027, 0, 1));

    expect(component.showUnwrapped).toBeTrue();
    expect(hasUnwrappedData).toHaveBeenCalledWith(2026);
  });

  it('should show the 2026 recap through the end of January 2027', () => {
    jasmine.clock().mockDate(new Date(2027, 0, 31, 23, 59, 59));

    expect(component.showUnwrapped).toBeTrue();
    expect(hasUnwrappedData).toHaveBeenCalledWith(2026);
  });

  it('should hide Unwrapped in January without 2026 data', () => {
    jasmine.clock().mockDate(new Date(2027, 0, 15));
    hasUnwrappedData.and.returnValue(false);

    expect(component.showUnwrapped).toBeFalse();
  });

  it('should hide Unwrapped again at the start of February 2027', () => {
    jasmine.clock().mockDate(new Date(2027, 1, 1));

    expect(component.showUnwrapped).toBeFalse();
  });

  it('should not show the 2026 recap in December of another year', () => {
    jasmine.clock().mockDate(new Date(2027, 11, 1));

    expect(component.showUnwrapped).toBeFalse();
  });

  it('should allow the flag to override the date and missing data', () => {
    jasmine.clock().mockDate(new Date(2026, 9, 26));
    environment.SHOW_UNWRAPPED = true;
    hasUnwrappedData.and.returnValue(false);

    expect(component.showUnwrapped).toBeTrue();
    expect(hasUnwrappedData).not.toHaveBeenCalled();
  });
});

describe('DashboardPage - adding a brew', () => {
  let component: DashboardPage;
  let addBrew: jasmine.Spy;
  let navigate: jasmine.Spy;
  let loadBrews: jasmine.Spy;

  beforeEach(() => {
    addBrew = jasmine.createSpy('addBrew');
    navigate = jasmine.createSpy('navigate');
    TestBed.configureTestingModule({
      providers: [
        DashboardPage,
        { provide: UIBrewHelper, useValue: { addBrew } },
        { provide: Router, useValue: { navigate } },
        ...[
          UnwrappedService,
          UIStatistic,
          UIBrewStorage,
          ChangeDetectorRef,
          UIBeanStorage,
          UIBeanHelper,
          UISettingsStorage,
          UIPreparationStorage,
          UIMillStorage,
          ModalController,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    component = TestBed.inject(DashboardPage);
    loadBrews = spyOn(component, 'loadBrews');
  });

  it('shows the brews once the brew form is closed', async () => {
    addBrew.and.resolveTo(true);

    await component.addBrew();

    expect(loadBrews).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledOnceWith(['/home/brews']);
  });

  it('stays on the dashboard when the brew form was not opened', async () => {
    addBrew.and.resolveTo(false);

    await component.addBrew();

    expect(navigate).not.toHaveBeenCalled();
  });
});

/** Headings a screen reader lists: role="none" takes the h4 out. */
function headings(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      '[role="heading"], h1, h2, h3, h4, h5, h6',
    ),
  ].filter((heading) => heading.getAttribute('role') !== 'none');
}

describe('DashboardPage - headings', () => {
  it('has "Last brews" as a level-2 heading and no figure as a heading', () => {
    const none = () => new Subject<unknown>();
    TestBed.configureTestingModule({
      imports: [DashboardPage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: UIStatistic,
          useValue: {
            getBeansCount: () => 4,
            getBrewsDrunk: () => 12,
            getTimePassedSinceLastBrew: () => '3',
            getTimePassedSinceLastBrewMessage: () => 'DAYS',
          },
        },
        {
          provide: UIBrewStorage,
          useValue: { getAllEntries: () => [], attachOnEvent: none },
        },
        {
          provide: UIBeanStorage,
          useValue: { getAllEntries: () => [], attachOnEvent: none },
        },
        { provide: UIPreparationStorage, useValue: { attachOnEvent: none } },
        { provide: UIMillStorage, useValue: { attachOnEvent: none } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
        {
          provide: UnwrappedService,
          useValue: {
            getUnwrappedData: () => null,
            hasUnwrappedData: () => false,
          },
        },
        ...[UIBrewHelper, UIBeanHelper, ModalController].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    const content = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-content',
    );

    expect(
      headings(content).map((heading) => [
        heading.getAttribute('aria-level'),
        heading.textContent.trim(),
      ]),
    ).toEqual([['2', 'PAGE_HOME_LAST_BREWS']]);
    // The figures are shown, as text.
    expect(content.textContent).toContain('PAGE_HOME_TOTAL_BREWS');
    expect(content.textContent).toContain('PAGE_HOME_BEANS_EXPLORED');
  });
});
