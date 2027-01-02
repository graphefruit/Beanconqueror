import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, ModalController, NavController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Mill } from '../../../../classes/mill/mill';
import { DetailBarComponent } from '../../../../components/ui/detail/detail-bar.component';
import MILL_TRACKING from '../../../../data/tracking/millTracking';
import { MILL_ACTION } from '../../../../enums/mills/millActions';
import { IMill } from '../../../../interfaces/mill/iMill';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MillStore } from '../../../../stores/mills/mill.store';
import { GrinderWay } from '../../mill-connection/grinder-way';
import { MillFormComponent } from '../../mill-form/mill-form.component';
import { MillMenu } from '../../mill-menu';
import { MillDetailComponent } from '../mill-detail.component';
import { MillDetailPage } from '../mill-detail.page';

function mill(uuid: string): DeepReadonly<IMill> {
  const entry = new Mill();
  entry.name = `Grinder ${uuid}`;
  entry.config.uuid = uuid;
  return JSON.parse(JSON.stringify(entry)) as IMill;
}

/** What the tests reach of the page beyond its template. */
interface PageView {
  ionViewWillEnter(): void;
  mill(): DeepReadonly<IMill> | undefined;
  menuOpen(): boolean;
  edit(focus?: string): Promise<void>;
  more(event: MouseEvent): Promise<void>;
  leave(): Promise<void>;
}

function view(page: MillDetailPage): PageView {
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

describe('MillDetailPage', () => {
  const entries = signal<readonly DeepReadonly<IMill>[]>([]);
  let navigateBack: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let menu: jasmine.SpyObj<MillMenu>;
  let open: jasmine.Spy;

  function configure(providers: unknown[]) {
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    menu = jasmine.createSpyObj<MillMenu>('MillMenu', ['pick', 'run']);
    menu.pick.and.resolveTo('ARCHIVE');
    menu.run.and.callFake(async (_mill, _role, gone) => gone());
    open = spyOn(MillFormComponent, 'open').and.resolveTo();
    entries.set([mill('a'), mill('b')]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: MillStore, useValue: { entries } },
        { provide: NavController, useValue: { navigateBack } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: MillMenu, useValue: menu },
        { provide: ModalController, useValue: {} },
        ...(providers as never[]),
      ],
    });
    // The detail itself is tested on its own; the page renders its bar.
    TestBed.overrideComponent(MillDetailPage, {
      remove: { imports: [MillDetailComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
  }

  describe('as a page', () => {
    beforeEach(() =>
      configure([
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ uuid: 'b' }) },
          },
        },
      ]),
    );

    it('shows the grinder of its route and tracks the opening', () => {
      const page = view(
        TestBed.createComponent(MillDetailPage).componentInstance,
      );
      page.ionViewWillEnter();
      expect(page.mill()?.name).toBe('Grinder b');
      expect(trackEvent).toHaveBeenCalledOnceWith(
        MILL_TRACKING.TITLE,
        MILL_TRACKING.ACTIONS.DETAIL,
      );
    });

    it('opens the form at a field', async () => {
      const page = view(
        TestBed.createComponent(MillDetailPage).componentInstance,
      );
      await page.edit('timer');
      await page.edit();
      expect(open.calls.allArgs().map((args): unknown => args[1])).toEqual([
        { mill: entries()[1], focus: 'timer' },
        { mill: entries()[1] },
      ]);
    });

    it('leads from its sheet to its Bluetooth grinder, back to where it was', async () => {
      const go = spyOn(TestBed.inject(GrinderWay), 'go').and.resolveTo();
      const fixture = TestBed.createComponent(MillDetailPage);
      menu.pick.and.resolveTo('GRINDER_SETTINGS');
      await view(fixture.componentInstance).more(new MouseEvent('click'));
      expect(go).toHaveBeenCalledOnceWith('b', MILL_ACTION.GRINDER_SETTINGS, {
        from: 'mill',
        pageOverBrew: undefined,
      });
    });

    it('goes back to the list once the grinder has left it', async () => {
      const fixture = TestBed.createComponent(MillDetailPage);
      await view(fixture.componentInstance).more(new MouseEvent('click'));
      expect(menu.run.calls.count()).toBe(1);
      expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/mills');
      expect(view(fixture.componentInstance).menuOpen()).toBeFalse();
    });

    it('has the bar of the details: the kind, Edit named with it, Back to the list', async () => {
      const fixture = TestBed.createComponent(MillDetailPage);
      await fixture.whenStable();

      expect(bar(fixture, 'h1').textContent).toBe('BREW_DATA_MILL');
      expect(barOf(fixture).editLabel()).toBe('EDIT_MILL');
      expect(barOf(fixture).name()).toBe('Grinder b');
      bar(fixture, '.edit').click();
      bar(fixture, '.back').click();
      await fixture.whenStable();
      expect(open.calls.mostRecent().args[1]).toEqual({ mill: entries()[1] });
      expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/mills');
    });

    it('goes back when the grinder is deleted elsewhere', async () => {
      const fixture = TestBed.createComponent(MillDetailPage);
      await fixture.whenStable();
      entries.set([mill('a')]);
      await fixture.whenStable();
      expect(navigateBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('as a modal over a brew', () => {
    let dismiss: jasmine.Spy;

    beforeEach(() => {
      dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
      configure([{ provide: IonModalToken, useValue: { dismiss } }]);
    });

    it('takes its grinder from the modal and closes the modal', async () => {
      const fixture = TestBed.createComponent(MillDetailPage);
      fixture.componentRef.setInput('uuid', 'a');
      expect(view(fixture.componentInstance).mill()?.name).toBe('Grinder a');
      await view(fixture.componentInstance).leave();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
      expect(navigateBack).not.toHaveBeenCalled();
    });

    it('lays the page of its Bluetooth grinder over the brew as well', async () => {
      const go = spyOn(TestBed.inject(GrinderWay), 'go').and.resolveTo();
      const fixture = TestBed.createComponent(MillDetailPage);
      fixture.componentRef.setInput('uuid', 'a');
      menu.pick.and.resolveTo('RECONNECT_GRINDER');
      await view(fixture.componentInstance).more(new MouseEvent('click'));
      const [uuid, , { pageOverBrew }] = go.calls.mostRecent().args;
      expect(uuid).toBe('a');
      expect((await pageOverBrew()).GrinderPage.COMPONENT_ID).toBe(
        'grinder-page',
      );
    });

    it('closes the modal by Back of its bar', async () => {
      const fixture = TestBed.createComponent(MillDetailPage);
      fixture.componentRef.setInput('uuid', 'a');
      await fixture.whenStable();

      bar(fixture, '.back').click();
      await fixture.whenStable();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
      expect(navigateBack).not.toHaveBeenCalled();
    });
  });
});
