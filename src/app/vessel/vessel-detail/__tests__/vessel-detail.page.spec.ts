import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Vessel } from '../../../../classes/vessel/vessel';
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
      imports: [TranslateModule.forRoot()],
      providers: [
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
    // The detail itself is tested on its own.
    TestBed.overrideComponent(VesselDetailPage, {
      remove: { imports: [VesselDetailComponent] },
    });
    TestBed.overrideTemplate(VesselDetailPage, '');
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
