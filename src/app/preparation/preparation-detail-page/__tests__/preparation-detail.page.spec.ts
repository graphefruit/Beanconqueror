import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';

import { IonModalToken, NavController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import PREPARATION_TRACKING from '../../../../data/tracking/preparationTracking';
import { PREPARATION_ACTION } from '../../../../enums/preparations/preparationAction';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationActionEntry } from '../../../../stores/preparations/preparation-action-rules';
import { MachinePower } from '../../../../stores/preparations/preparation-device-rules';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { PreparationMenu } from '../../preparation-menu';
import { PreparationDetailViewComponent } from '../preparation-detail-view.component';
import { PreparationDetailPage } from '../preparation-detail.page';

/** What the tests reach of the page beyond its template. */
interface PageView {
  ionViewWillEnter(): void;
  preparation(): DeepReadonly<IPreparation> | undefined;
  main(): PreparationActionEntry | undefined;
  power(): MachinePower;
  menuOpen(): boolean;
  act(role: string): Promise<void>;
  more(event: MouseEvent): Promise<void>;
  switchOn(): Promise<void>;
  machineSettings(): Promise<void>;
  fields(): Promise<void>;
  leave(): Promise<void>;
}

const SANREMO = {
  type: PreparationDeviceType.SANREMO_YOU,
  url: 'http://sanremo',
  customParams: {},
} as IPreparation['connectedPreparationDevice'];

describe('PreparationDetailPage', () => {
  const entries = signal<readonly DeepReadonly<IPreparation>[]>([]);
  let navigateBack: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let navigateForward: jasmine.Spy;
  let connectDevice: jasmine.Spy;
  let editCustomParameters: jasmine.Spy;
  let actions: jasmine.SpyObj<PreparationMenu>;

  function configure(providers: unknown[]) {
    navigateBack = jasmine.createSpy('navigateBack').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    connectDevice = jasmine.createSpy('connectDevice').and.resolveTo();
    editCustomParameters = jasmine
      .createSpy('editCustomParameters')
      .and.resolveTo();
    actions = jasmine.createSpyObj<PreparationMenu>('PreparationMenu', [
      'pick',
      'run',
      'readPower',
      'switchPower',
    ]);
    actions.readPower.and.resolveTo('off');
    actions.run.and.resolveTo(false);
    entries.set([
      storedPreparation('a', { name: 'V60 02' }),
      storedPreparation('b', {
        name: 'Espresso Sanremo',
        connectedPreparationDevice: SANREMO,
      }),
      storedPreparation('c', { name: 'Chemex', finished: true }),
    ]);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: PreparationStore, useValue: { entries } },
        { provide: NavController, useValue: { navigateBack, navigateForward } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        {
          provide: UIPreparationHelper,
          useValue: { connectDevice, editCustomParameters },
        },
        { provide: PreparationMenu, useValue: actions },
        ...(providers as never[]),
      ],
    });
    // The detail itself is tested on its own.
    TestBed.overrideComponent(PreparationDetailPage, {
      remove: { imports: [PreparationDetailViewComponent] },
    });
    TestBed.overrideTemplate(PreparationDetailPage, '');
  }

  const route = (uuid: string) => ({
    provide: ActivatedRoute,
    useValue: { snapshot: { paramMap: convertToParamMap({ uuid }) } },
  });

  async function open(uuid = 'a'): Promise<PageView> {
    configure([route(uuid)]);
    const fixture = TestBed.createComponent(PreparationDetailPage);
    await fixture.whenStable();
    return fixture.componentInstance as unknown as PageView;
  }

  it('shows the method of its route, tracks the opening and asks its machine', async () => {
    const page = await open('b');
    page.ionViewWillEnter();

    expect(page.preparation()?.name).toBe('Espresso Sanremo');
    expect(trackEvent).toHaveBeenCalledOnceWith(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.DETAIL,
    );
    expect(actions.readPower.calls.count()).toBe(1);
    expect(page.power()).toBe('off');
  });

  it('has Brew in its foot, Barista with a Sanremo YOU, nothing when archived', async () => {
    expect((await open('a')).main()?.role).toBe('BREW');
    TestBed.resetTestingModule();
    expect((await open('b')).main()?.role).toBe('BARISTA');
    TestBed.resetTestingModule();
    expect((await open('c')).main()).toBeUndefined();
  });

  it('carries out the action of the foot and the one picked in the menu', async () => {
    const page = await open();
    actions.pick.and.resolveTo(PREPARATION_ACTION.TURN_MACHINE_ON);
    actions.run.and.resolveTo(true);

    await page.act('BREW');
    await page.more(new MouseEvent('click'));

    expect(actions.pick.calls.first().args.slice(2)).toEqual(['more', true]);
    expect(actions.run.calls.allArgs().map((args) => args[1])).toEqual([
      'BREW',
      PREPARATION_ACTION.TURN_MACHINE_ON,
    ]);
    // Switched: the machine is asked again.
    expect(actions.readPower.calls.count()).toBe(3);
    expect(page.menuOpen()).toBeFalse();
  });

  it('goes back to the list once the method has left it', async () => {
    const page = await open();
    actions.run.and.callFake((_preparation, _role, gone) => {
      gone();
      return Promise.resolve(false);
    });

    await page.act(PREPARATION_ACTION.ARCHIVE);

    expect(navigateBack).toHaveBeenCalledOnceWith('/home/profile/preparations');
  });

  it('goes back when the method is deleted elsewhere', async () => {
    await open();
    entries.set([]);
    TestBed.tick();
    await Promise.resolve();

    expect(navigateBack).toHaveBeenCalledTimes(1);
  });

  it('goes back once when the deleted method leaves the store and reports it gone', async () => {
    const page = await open();
    actions.run.and.callFake((_preparation, _role, gone) => {
      entries.set(entries().slice(1));
      TestBed.tick();
      gone();
      return Promise.resolve(false);
    });

    await page.act(PREPARATION_ACTION.DELETE);
    TestBed.tick();
    await Promise.resolve();

    expect(navigateBack).toHaveBeenCalledTimes(1);
  });

  it('asks the machine again only when the method or its machine changes', async () => {
    await open('b');
    const [a, b, c] = entries();
    entries.set([a, { ...b, note: 'Descaled' }, c]);
    TestBed.tick();
    expect(actions.readPower.calls.count()).toBe(1);

    entries.set([
      a,
      {
        ...b,
        connectedPreparationDevice: { ...SANREMO, url: 'http://other' },
      },
      c,
    ]);
    TestBed.tick();
    expect(actions.readPower.calls.count()).toBe(2);
  });

  it('keeps the answer of the newest question to the machine', async () => {
    let answerFirst: (power: MachinePower) => void = () => undefined;
    configure([route('b')]);
    actions.readPower.and.returnValues(
      new Promise<MachinePower>((resolve) => (answerFirst = resolve)),
      Promise.resolve('on'),
    );
    const fixture = TestBed.createComponent(PreparationDetailPage);
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as PageView;

    await page.switchOn();
    answerFirst('offline');
    await Promise.resolve();

    expect(page.power()).toBe('on');
  });

  it('switches the machine on, opens its page and the fields', async () => {
    const page = await open('b');

    await page.switchOn();
    await page.machineSettings();
    await page.fields();

    expect(actions.switchPower.calls.allArgs()).toEqual([[entries()[1], 'on']]);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'b',
      'machine',
    ]);
    expect(connectDevice).not.toHaveBeenCalled();
    expect(editCustomParameters.calls.allArgs()).toEqual([[entries()[1]]]);
  });

  it('connects a method without machine in the wizard, and any over a brew', async () => {
    await (await open('a')).machineSettings();
    expect(connectDevice).toHaveBeenCalledOnceWith(entries()[0]);

    TestBed.resetTestingModule();
    configure([
      { provide: IonModalToken, useValue: { dismiss: () => undefined } },
    ]);
    const fixture = TestBed.createComponent(PreparationDetailPage);
    fixture.componentRef.setInput('uuid', 'b');
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as PageView).machineSettings();

    expect(connectDevice).toHaveBeenCalledOnceWith(entries()[1]);
    expect(navigateForward).not.toHaveBeenCalled();
  });

  it('does nothing for a method that is not there', async () => {
    const page = await open('gone');

    await page.act('BREW');
    await page.more(new MouseEvent('click'));
    await page.switchOn();
    await page.machineSettings();
    await page.fields();

    expect(actions.pick.calls.count()).toBe(0);
    expect(actions.run.calls.count()).toBe(0);
    expect(actions.readPower.calls.count()).toBe(0);
  });

  it('closes as a modal over a brew', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    configure([{ provide: IonModalToken, useValue: { dismiss } }]);
    const fixture = TestBed.createComponent(PreparationDetailPage);
    fixture.componentRef.setInput('uuid', 'a');
    await fixture.whenStable();
    const page = fixture.componentInstance as unknown as PageView;

    expect(page.preparation()?.name).toBe('V60 02');
    await page.leave();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
  });
});
