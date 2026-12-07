import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Water } from '../../../../../classes/water/water';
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
      imports: [TranslateModule.forRoot()],
      providers: [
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
    // The detail itself is tested on its own.
    TestBed.overrideComponent(WaterDetailPage, {
      remove: { imports: [WaterDetailComponent] },
    });
    TestBed.overrideTemplate(WaterDetailPage, '');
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

  it('opens the form at a value', async () => {
    const page = view(
      TestBed.createComponent(WaterDetailPage).componentInstance,
    );
    await page.edit('calcium');
    await page.edit();
    expect(open.calls.allArgs().map((args): unknown => args[1])).toEqual([
      { water: entries()[1], focus: 'calcium' },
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

  it('goes back when the water is deleted elsewhere', async () => {
    const fixture = TestBed.createComponent(WaterDetailPage);
    await fixture.whenStable();
    entries.set([water('a')]);
    await fixture.whenStable();
    expect(navigateBack).toHaveBeenCalledTimes(1);
  });
});
