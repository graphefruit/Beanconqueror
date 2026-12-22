import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Water } from '../../../../../classes/water/water';
import { DetailBarComponent } from '../../../../../components/ui/detail/detail-bar.component';
import WATER_TRACKING from '../../../../../data/tracking/waterTracking';
import { IWater } from '../../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { WaterStore } from '../../../../../stores/waters/water.store';
import { WaterFormComponent } from '../../water-form/water-form.component';
import { WaterMenu } from '../../water-menu';
import { WaterDetailComponent } from '../water-detail.component';
import { WaterDetailPage } from '../water-detail.page';

function water(uuid: string): DeepReadonly<IWater> {
  const entry = new Water();
  entry.name = `Water ${uuid}`;
  entry.config.uuid = uuid;
  return JSON.parse(JSON.stringify(entry)) as IWater;
}

/** What the tests reach of the page beyond its template. */
interface PageView {
  ionViewWillEnter(): void;
  water(): DeepReadonly<IWater> | undefined;
  menuOpen(): boolean;
  edit(focus?: string): Promise<void>;
  more(): Promise<void>;
}

function view(page: WaterDetailPage): PageView {
  return page as unknown as PageView;
}

/** The bar of the details the page renders. */
function barOf(fixture: ComponentFixture<unknown>): DetailBarComponent {
  return fixture.debugElement.query(By.directive(DetailBarComponent))
    .componentInstance as DetailBarComponent;
}

/** A part of the bar of the details the page renders. */
function bar(fixture: ComponentFixture<unknown>, part: string): HTMLElement {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
    `app-detail-bar ${part}`,
  );
}

describe('WaterDetailPage', () => {
  const entries = signal<readonly DeepReadonly<IWater>[]>([]);
  let navigateBack: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let menu: jasmine.SpyObj<WaterMenu>;
  let open: jasmine.Spy;

  beforeEach(() => {
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    menu = jasmine.createSpyObj<WaterMenu>('WaterMenu', ['pick', 'run']);
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake((_water, _role, gone) => {
      gone();
      return Promise.resolve();
    });
    open = spyOn(WaterFormComponent, 'open').and.resolveTo();
    entries.set([water('a'), water('b')]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: WaterStore, useValue: { entries } },
        { provide: NavController, useValue: { navigateBack } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: WaterMenu, useValue: menu },
        { provide: ModalController, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ uuid: 'b' }) },
          },
        },
      ],
    });
    // The detail itself is tested on its own; the page renders its bar.
    TestBed.overrideComponent(WaterDetailPage, {
      remove: { imports: [WaterDetailComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
  });

  it('shows the water of its route and tracks the opening', () => {
    const page = view(
      TestBed.createComponent(WaterDetailPage).componentInstance,
    );
    page.ionViewWillEnter();
    expect(page.water()?.name).toBe('Water b');
    expect(trackEvent).toHaveBeenCalledOnceWith(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.DETAIL,
    );
  });

  it('opens the form of the water', async () => {
    const page = view(
      TestBed.createComponent(WaterDetailPage).componentInstance,
    );
    await page.edit();
    expect(open.calls.allArgs().map((args): unknown => args[1])).toEqual([
      { water: entries()[1] },
    ]);
  });

  it('opens the sheet without details and edits from it', async () => {
    menu.pick.and.resolveTo('EDIT');
    const page = view(
      TestBed.createComponent(WaterDetailPage).componentInstance,
    );
    await page.more();
    expect(menu.pick.calls.allArgs()).toEqual([[entries()[1], true]]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(menu.run.calls.count()).toBe(0);
  });

  it('goes back to the list once the water has left it', async () => {
    const fixture = TestBed.createComponent(WaterDetailPage);
    await view(fixture.componentInstance).more();
    expect(menu.run.calls.count()).toBe(1);
    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/water');
    expect(view(fixture.componentInstance).menuOpen()).toBeFalse();
  });

  it('has the bar of the details: the kind, Edit named with it, Back to the list', async () => {
    const fixture = TestBed.createComponent(WaterDetailPage);
    await fixture.whenStable();

    expect(bar(fixture, '.title').textContent).toBe('BREW_DATA_WATER');
    expect(barOf(fixture).editLabel()).toBe('WATER_FORM_EDIT');
    bar(fixture, '.edit').click();
    bar(fixture, '.back').click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledTimes(1);
    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/water');
  });

  it('goes back when the water is deleted elsewhere', async () => {
    const fixture = TestBed.createComponent(WaterDetailPage);
    await fixture.whenStable();
    entries.set([water('a')]);
    await fixture.whenStable();
    expect(navigateBack).toHaveBeenCalledTimes(1);
  });
});
