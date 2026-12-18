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

import { Vessel } from '../../../../classes/vessel/vessel';
import { DetailBarComponent } from '../../../../components/ui/detail/detail-bar.component';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { VesselFormComponent } from '../../vessel-form/vessel-form.component';
import { VesselMenu } from '../../vessel-menu';
import { VesselDetailComponent } from '../vessel-detail.component';
import { VesselDetailPage } from '../vessel-detail.page';

function vessel(uuid: string): DeepReadonly<IVessel> {
  const entry = new Vessel();
  entry.name = `Vessel ${uuid}`;
  entry.config.uuid = uuid;
  return JSON.parse(JSON.stringify(entry)) as IVessel;
}

/** What the tests reach of the page beyond its template. */
interface PageView {
  vessel(): DeepReadonly<IVessel> | undefined;
  menuOpen(): boolean;
  edit(focus?: string): Promise<void>;
  more(): Promise<void>;
}

function view(page: VesselDetailPage): PageView {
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

describe('VesselDetailPage', () => {
  const entries = signal<readonly DeepReadonly<IVessel>[]>([]);
  let navigateBack: jasmine.Spy;
  let navigateForward: jasmine.Spy;
  let menu: jasmine.SpyObj<VesselMenu>;
  let open: jasmine.Spy;

  beforeEach(() => {
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    menu = jasmine.createSpyObj<VesselMenu>('VesselMenu', ['pick', 'run']);
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake((_vessel, _role, gone) => {
      gone();
      return Promise.resolve();
    });
    open = spyOn(VesselFormComponent, 'open').and.resolveTo();
    entries.set([vessel('a'), vessel('b')]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: VesselStore, useValue: { entries } },
        {
          provide: NavController,
          useValue: { navigateBack, navigateForward },
        },
        { provide: VesselMenu, useValue: menu },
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
    TestBed.overrideComponent(VesselDetailPage, {
      remove: { imports: [VesselDetailComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
  });

  it('shows the vessel of its route', () => {
    const page = view(
      TestBed.createComponent(VesselDetailPage).componentInstance,
    );
    expect(page.vessel()?.name).toBe('Vessel b');
  });

  it('opens the form of the vessel', async () => {
    const page = view(
      TestBed.createComponent(VesselDetailPage).componentInstance,
    );
    await page.edit();
    expect(open.calls.allArgs().map((args): unknown => args[1])).toEqual([
      { vessel: entries()[1] },
    ]);
  });

  it('opens the detail of the vessel chosen in the form as already in the list', async () => {
    const page = view(
      TestBed.createComponent(VesselDetailPage).componentInstance,
    );
    open.and.resolveTo({ uuid: 'a', picked: true });
    await page.edit();
    open.and.resolveTo({ uuid: 'b', picked: false });
    await page.edit();

    expect(navigateForward.calls.allArgs()).toEqual([
      [['/home/profile/vessels', 'a']],
    ]);
  });

  it('opens the sheet without details and edits from it', async () => {
    menu.pick.and.resolveTo('EDIT');
    const page = view(
      TestBed.createComponent(VesselDetailPage).componentInstance,
    );
    await page.more();
    expect(menu.pick.calls.allArgs()).toEqual([[entries()[1], true]]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(menu.run.calls.count()).toBe(0);
  });

  it('goes back to the list once the vessel has left it', async () => {
    const fixture = TestBed.createComponent(VesselDetailPage);
    await view(fixture.componentInstance).more();
    expect(menu.run.calls.count()).toBe(1);
    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/vessels');
    expect(view(fixture.componentInstance).menuOpen()).toBeFalse();
  });

  it('has the bar of the details: the kind, Edit named with it, Back to the list', async () => {
    const fixture = TestBed.createComponent(VesselDetailPage);
    await fixture.whenStable();

    expect(bar(fixture, '.title').textContent).toBe('BREW_DATA_VESSEL');
    expect(barOf(fixture).editLabel()).toBe('VESSEL.FORM_EDIT');
    bar(fixture, '.edit').click();
    bar(fixture, '.back').click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledTimes(1);
    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/vessels');
  });

  it('goes back when the vessel is deleted elsewhere', async () => {
    const fixture = TestBed.createComponent(VesselDetailPage);
    await fixture.whenStable();
    entries.set([vessel('a')]);
    await fixture.whenStable();
    expect(navigateBack).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a vessel that is not there', async () => {
    entries.set([vessel('a')]);
    const fixture = TestBed.createComponent(VesselDetailPage);
    const page = view(fixture.componentInstance);
    await fixture.whenStable();

    await page.edit();
    await page.more();

    expect(open).not.toHaveBeenCalled();
    expect(menu.pick.calls.count()).toBe(0);
    // Never shown, so nothing to leave.
    expect(navigateBack).not.toHaveBeenCalled();
  });
});
