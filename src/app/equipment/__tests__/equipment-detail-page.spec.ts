import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { NavController } from '@ionic/angular';

import { UIAnalytics } from '../../../services/uiAnalytics';
import {
  DetailEntry,
  DetailTracking,
  EquipmentDetailPage,
} from '../equipment-detail-page';

function entry(uuid: string): DetailEntry {
  return { config: { uuid } };
}

const entries = signal<readonly DetailEntry[]>([]);
const steps = {
  edit: jasmine.createSpy('edit'),
  pick: jasmine.createSpy('pick'),
  run: jasmine.createSpy('run'),
};

@Component({ selector: 'app-test-detail', template: '' })
class TestDetailComponent extends EquipmentDetailPage<DetailEntry> {
  protected readonly entries = entries;
  protected readonly listRoute = '/home/profile/things';

  public get shown(): DetailEntry | undefined {
    return this.entry();
  }

  public get open(): boolean {
    return this.menuOpen();
  }

  public showMenu(): Promise<void> {
    return this.more();
  }

  protected edit(): Promise<void> {
    return steps.edit() as Promise<void>;
  }

  protected pick(shown: DetailEntry): Promise<string | undefined> {
    return steps.pick(shown) as Promise<string | undefined>;
  }

  protected run(
    shown: DetailEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    return steps.run(shown, role, gone) as Promise<void>;
  }
}

const TRACKING: DetailTracking = {
  TITLE: 'THINGS',
  ACTIONS: { DETAIL: 'DETAIL' },
};

@Component({ selector: 'app-tracked-detail', template: '' })
class TrackedDetailComponent extends TestDetailComponent {
  protected override readonly tracking = TRACKING;
}

describe('EquipmentDetailPage', () => {
  let navigateBack: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    steps.edit.calls.reset();
    steps.edit.and.resolveTo();
    steps.pick.calls.reset();
    steps.pick.and.resolveTo('ARCHIVE');
    steps.run.calls.reset();
    steps.run.and.callFake(
      (_shown: DetailEntry, _role: string, gone: () => void) => {
        gone();
        return Promise.resolve();
      },
    );
    entries.set([entry('a'), entry('b')]);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: NavController, useValue: { navigateBack } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ uuid: 'b' }) },
          },
        },
      ],
    });
  });

  it('shows the entry of its route', () => {
    const page = TestBed.createComponent(TestDetailComponent).componentInstance;
    expect(page.shown).toEqual(entry('b'));
  });

  it('goes back to the list exactly once when the entry is gone', async () => {
    const fixture = TestBed.createComponent(TestDetailComponent);
    await fixture.whenStable();
    entries.set([entry('a')]);
    await fixture.whenStable();
    entries.set([]);
    await fixture.whenStable();
    expect(navigateBack.calls.allArgs()).toEqual([['/home/profile/things']]);
  });

  it('does not navigate for an entry that was never there', async () => {
    entries.set([entry('a')]);
    const fixture = TestBed.createComponent(TestDetailComponent);
    await fixture.whenStable();
    entries.set([]);
    await fixture.whenStable();
    expect(navigateBack).not.toHaveBeenCalled();
  });

  it('tracks the opening only where the kind sets the tracking', () => {
    TestBed.createComponent(
      TestDetailComponent,
    ).componentInstance.ionViewWillEnter();
    expect(trackEvent).not.toHaveBeenCalled();

    TestBed.createComponent(
      TrackedDetailComponent,
    ).componentInstance.ionViewWillEnter();
    expect(trackEvent.calls.allArgs()).toEqual([['THINGS', 'DETAIL']]);
  });

  it('edits from the sheet without running the menu', async () => {
    steps.pick.and.resolveTo('EDIT');
    const page = TestBed.createComponent(TestDetailComponent).componentInstance;
    await page.showMenu();
    expect(steps.pick.calls.allArgs()).toEqual([[entry('b')]]);
    expect(steps.edit).toHaveBeenCalledTimes(1);
    expect(steps.run).not.toHaveBeenCalled();
  });

  it('runs the role picked and goes back once the entry has left the list', async () => {
    const page = TestBed.createComponent(TestDetailComponent).componentInstance;
    const shown = page.showMenu();
    expect(page.open).toBeTrue();
    await shown;
    expect(page.open).toBeFalse();
    expect(steps.run.calls.count()).toBe(1);
    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/things');
  });

  it('opens no sheet without an entry', async () => {
    entries.set([]);
    await TestBed.createComponent(
      TestDetailComponent,
    ).componentInstance.showMenu();
    expect(steps.pick).not.toHaveBeenCalled();
  });
});
