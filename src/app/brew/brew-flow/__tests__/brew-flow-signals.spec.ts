import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { Settings } from '../../../../classes/settings/settings';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { FakeLiveBrew } from '../../../../test-utils/fake-live-brew';
import { BrewFlowComponent } from '../brew-flow.component';
import { LiveViewControls } from '../live-view-sheet.component';

describe('BrewFlowComponent from signals', () => {
  let fixture: ComponentFixture<BrewFlowComponent>;
  let brew: FakeLiveBrew;
  let change: jasmine.Spy;
  let create: jasmine.Spy;
  let backButton: Subscription;
  let backHandler: () => void;
  let dismiss: jasmine.Spy;
  let error: jasmine.Spy;

  beforeEach(() => {
    brew = new FakeLiveBrew();
    change = jasmine.createSpy('change').and.resolveTo(true);
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: undefined, role: 'cancel' }),
    });
    backButton = new Subscription();
    dismiss = jasmine.createSpy('dismiss');
    error = jasmine.createSpy('error');
    const settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(new Settings());
    TestBed.configureTestingModule({
      imports: [BrewFlowComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ModalController,
          useValue: { dismiss, create },
        },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: UIAlert, useValue: {} },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: UILog, useValue: { error } },
        { provide: UIToast, useValue: {} },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (
                _priority: number,
                handler: () => void,
              ) => {
                backHandler = handler;
                return backButton;
              },
            },
            is: () => false,
          },
        },
      ],
    });
    // Plain elements instead of the Ionic components, which would load icons.
    TestBed.overrideComponent(BrewFlowComponent, {
      set: {
        imports: [TranslatePipe],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });

    fixture = TestBed.createComponent(BrewFlowComponent);
    fixture.componentRef.setInput('brew', brew);
    fixture.detectChanges();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (selector: string): string =>
    element()
      .querySelector(selector)
      ?.textContent?.replace(/\s+/g, ' ')
      .trim() ?? '';

  /** The names of the values in the measure row, in their order. */
  function values(): string[] {
    return Array.from(
      element().querySelectorAll<HTMLElement>('.measure [data-value]'),
    ).map((each) => each.dataset['value'] ?? '');
  }

  it('names the method and tells the graph in words', () => {
    const [head] = Array.from(element().querySelectorAll('app-header'));
    expect((head as HTMLElement).title).toBe('Lever');
    expect(
      element()
        .querySelector('.graph-host [role=img]')
        .getAttribute('aria-label'),
    ).toBe('Graph');
  });

  it('offers the first drip on its mark, to correct it', () => {
    expect(element().querySelector('app-graph-mark-button')).toBeNull();

    brew.firstDrip.button.set('First drip time 0:08, change');
    fixture.detectChanges();
    const mark = element().querySelector('app-graph-mark-button');
    const tap = new CustomEvent('pressed');
    mark.dispatchEvent(tap);

    expect(mark).toEqual(
      jasmine.objectContaining({
        name: 'First drip time 0:08, change',
        locate: brew.firstDrip.locate,
      }),
    );
    expect(brew.firstDrip.correct).toHaveBeenCalledOnceWith(tap);
  });

  it('shows the values of the devices that connect in one measure row', () => {
    expect(values()).toEqual([]);

    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'flow', 'pressure']);
  });

  it('sets the pressure of a pressure sensor to zero on a tap or a key', () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    brew.canZeroPressure.set(true);
    fixture.detectChanges();
    expect(element().querySelectorAll('[role=button]').length).toBe(1);
    const pressure = element().querySelector<HTMLElement>(
      '.side [role=button]',
    );
    expect(pressure?.textContent).toContain('BREW_PRESSURE_FLOW');

    pressure?.click();
    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    pressure?.dispatchEvent(space);

    expect(brew.zeroPressure).toHaveBeenCalledTimes(2);
    expect(space.defaultPrevented).toBeTrue();

    // Without a scale the pressure stands first.
    brew.supply({ weight: null });
    fixture.detectChanges();
    element().querySelector<HTMLElement>('.first [role=button]')?.click();
    expect(brew.zeroPressure).toHaveBeenCalledTimes(3);
  });

  it('names each smaller value above its number, so it is read first', () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();

    const cells = Array.from(
      element().querySelectorAll<HTMLElement>('.side .cell'),
    );
    expect(cells.length).toBe(2);
    for (const cell of cells) {
      expect(cell.firstElementChild?.classList).toContain('label');
    }
  });

  it('keeps a space between each number and its unit', () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();

    expect(text('.first .big')).toContain('– g');
    expect(text('.side .value')).toBe('– g/s');
  });

  it('writes the readings with one decimal', async () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();
    await fixture.componentInstance.ionViewDidEnter();

    brew.readings$.next({ weight: 18.25, flow: 1.64 });
    brew.readings$.next({ pressure: 12.42 });

    expect(text('[data-value=weight]')).toBe('18.3');
    expect(text('[data-value=flow]')).toBe('1.6');
    expect(text('[data-value=pressure]')).toBe('12.4');
  });

  it('paints a value again only where that is another one', async () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();
    await fixture.componentInstance.ionViewDidEnter();
    const write = spyOnProperty(
      element().querySelector('[data-value=weight]'),
      'textContent',
      'set',
    ).and.callThrough();

    brew.readings$.next({ weight: 18.25, pressure: 12.42 });
    brew.readings$.next({ weight: 18.25, pressure: 12.6 });
    expect(write).toHaveBeenCalledOnceWith('18.3');

    brew.readings$.next({ weight: 18.4, pressure: 12.6 });
    expect(text('[data-value=weight]')).toBe('18.4');
  });

  it('leaves the pressure alone when it is tapped, where nothing sets it to zero', () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    fixture.detectChanges();
    expect(values()).toEqual(['weight', 'flow', 'pressure']);
    expect(element().querySelector('[role=button]')).toBeNull();

    for (const cell of element().querySelectorAll<HTMLElement>('.cell')) {
      cell.click();
    }
    expect(brew.zeroPressure).not.toHaveBeenCalled();
  });

  it('names the devices before the start and says them with every value', () => {
    brew.supply({ weight: 'scale', pressure: 'pressureSensor' });
    brew.sources.set([
      { value: 'weight', name: 'Bookoo Themis' },
      { value: 'pressure', name: 'Sanremo YOU' },
    ]);
    fixture.detectChanges();

    expect(text('.sources')).toBe(
      'BREW_FLOW_WEIGHT: Bookoo Themis · BREW_PRESSURE_FLOW: Sanremo YOU',
    );
    expect(text('.first .cell')).toContain('LIVE.FROM');

    brew.bar.buttons.set({ phase: 'running', side: [], main: 'finish' });
    fixture.detectChanges();
    expect(element().querySelector('.sources')).toBeNull();
  });

  // The graph says the fault once through the announcer; a second live region would say it twice.
  it('shows a device that stopped sending in the place of the sources', () => {
    brew.supply({ weight: 'scale' });
    brew.bar.buttons.set({ phase: 'running', side: [], main: 'finish' });
    brew.faults.set(['SCALE_SILENT']);
    fixture.detectChanges();

    expect(text('.sources.fault')).toBe('SCALE_SILENT');
    expect(
      element().querySelector('.sources.fault')?.getAttribute('role'),
    ).toBeNull();
  });

  it('waits for the scale in the place of the time', () => {
    brew.supply({ weight: 'scale' });
    brew.bar.buttons.set({ phase: 'waiting', side: [], main: 'startNow' });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'waiting', 'flow']);
    expect(text('[data-value=waiting]')).toBe('LIVE.WAITING');
  });

  it('waits for the machine in the place of the time', () => {
    brew.supply({ weight: 'scale' });
    brew.bar.buttons.set({
      phase: 'waiting',
      side: ['timer'],
      main: 'stopWaiting',
    });
    fixture.detectChanges();

    expect(values()).toEqual(['weight', 'waiting', 'flow']);
    expect(text('[data-value=waiting]')).toBe('LIVE.WAITING_MACHINE');
  });

  it('counts no time since the first drip while it waits, as that is of the last brew', async () => {
    brew.firstDripAt = 6;
    brew.supply({ weight: 'scale' });
    brew.bar.buttons.set({
      phase: 'waiting',
      side: ['timer'],
      main: 'stopWaiting',
    });
    await fixture.componentInstance.ionViewDidEnter();
    fixture.detectChanges();
    expect(values()).toEqual(['weight', 'waiting', 'flow']);

    brew.bar.buttons.set({ phase: 'running', side: [], main: 'finish' });
    fixture.detectChanges();
    expect(values()).toEqual(['weight', 'flow', 'dripTime']);
  });

  it('shows the times at once when it waits no longer, although no tick tells them', async () => {
    const painted = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    brew.time = { seconds: 30, milliseconds: 0 };
    brew.firstDripAt = 6;
    brew.supply({ weight: 'scale' });
    brew.bar.buttons.set({
      phase: 'waiting',
      side: ['stopWaiting'],
      main: 'startNow',
    });
    fixture.detectChanges();
    await fixture.componentInstance.ionViewDidEnter();
    await painted();

    brew.bar.buttons.set({ phase: 'before', side: [], main: 'waitForScale' });
    fixture.detectChanges();
    await painted();

    expect(text('.time .num')).toBe('0:30');
    expect(text('[data-value=dripTime]')).toBe('0:24');
  });

  it('marks the weight while the scale weight is ignored', () => {
    brew.supply({ weight: 'scale' });
    brew.bar.ignored.set(true);
    fixture.detectChanges();

    expect(element().querySelector('.first .ignored')).not.toBeNull();
    expect(text('.first .ignored .note')).toBe('LIVE.IGNORED');
  });

  it('hands the bar to the brew and goes back to the form after "Done"', () => {
    brew.bar.clock.set('0:24');
    fixture.detectChanges();
    expect(element().querySelector('app-brew-bar')).toEqual(
      jasmine.objectContaining({
        buttons: brew.bar.buttons(),
        clock: '0:24',
        ignored: false,
      }),
    );
    const component = fixture.componentInstance as unknown as {
      barPressed(action: string): void;
    };

    component.barPressed('tare');
    expect(brew.bar.press).toHaveBeenCalledOnceWith('tare');
    expect(dismiss).not.toHaveBeenCalled();

    component.barPressed('finish');
    expect(brew.bar.press).toHaveBeenCalledWith('finish');
    expect(dismiss).toHaveBeenCalled();
  });

  describe('when a device ends the brew', () => {
    let announce: jasmine.Spy;
    /** Until everything that waited for a promise has gone on. */
    const turn = () => new Promise((resolve) => setTimeout(resolve));

    beforeEach(() => {
      announce = spyOn(TestBed.inject(Announcer), 'announce');
      dismiss.and.resolveTo(true);
      brew.bar.buttons.set({ phase: 'done', side: ['resume'], main: 'save' });
    });

    it('goes back to the form, but not before it has come in', async () => {
      brew.stopped$.next();
      await turn();
      expect(dismiss).not.toHaveBeenCalled();

      await fixture.componentInstance.ionViewDidEnter();
      await turn();

      // With the role that brings it back when the brew goes on.
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        BrewFlowComponent.STOPPED,
        BrewFlowComponent.COMPONENT_ID,
      );
    });

    it('says so once the form is there again', async () => {
      let gone: (value: boolean) => void;
      dismiss.and.returnValue(new Promise((resolve) => (gone = resolve)));
      await fixture.componentInstance.ionViewDidEnter();

      brew.stopped$.next();
      await turn();
      expect(announce).not.toHaveBeenCalled();

      gone(true);
      await turn();
      expect(announce).toHaveBeenCalledOnceWith('LIVE.STOPPED');
    });

    it('leaves the sheet "View" to the user first', async () => {
      let closeSheet: () => void;
      create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () =>
          new Promise(
            (resolve) => (closeSheet = () => resolve({ role: 'cancel' })),
          ),
      });
      const component = fixture.componentInstance as unknown as {
        openView(): Promise<void>;
      };
      await fixture.componentInstance.ionViewDidEnter();
      void component.openView();
      await turn();

      brew.stopped$.next();
      await turn();
      expect(dismiss).not.toHaveBeenCalled();

      closeSheet();
      await turn();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stays with a brew that runs again by then', async () => {
      brew.stopped$.next();
      brew.bar.buttons.set({ phase: 'running', side: [], main: 'finish' });

      await fixture.componentInstance.ionViewDidEnter();
      await turn();

      expect(dismiss).not.toHaveBeenCalled();
    });

    it('closes only once when it was "Done" that ended it', async () => {
      const component = fixture.componentInstance as unknown as {
        barPressed(action: string): void;
      };
      await fixture.componentInstance.ionViewDidEnter();
      brew.bar.press.and.callFake(
        () => void turn().then(() => brew.stopped$.next()),
      );

      component.barPressed('finish');
      await turn();
      await turn();

      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(announce).not.toHaveBeenCalled();
    });
  });

  it('listens to nothing of the brew once it is gone', async () => {
    const listens = () =>
      [brew.readings$, brew.timer.ticks$, brew.stopped$].map(
        ({ observed }) => observed,
      );
    await fixture.componentInstance.ionViewDidEnter();
    expect(listens()).toEqual([true, true, true]);

    fixture.destroy();

    expect(listens()).toEqual([false, false, false]);
    expect(brew.graph.close).toHaveBeenCalled();
  });

  it('opens the sheet "View" with the curves of the graph', async () => {
    const component = fixture.componentInstance as unknown as {
      openView(): Promise<void>;
      graphOnly(): boolean;
    };
    const curves = [
      {
        key: 'weight',
        name: 'Weight',
        color: '#000',
        visible: true,
        custom: false,
      },
    ];
    brew.graph.curves.set(curves);
    await component.openView();

    const [options] = create.calls.mostRecent().args as [
      { componentProps: { controls: LiveViewControls } },
    ];
    const { controls } = options.componentProps;
    expect(controls.curves()).toEqual(curves);
    expect(controls.camera()).toBeUndefined();

    controls.toggleCurve('weight');
    expect(brew.graph.toggleCurve).toHaveBeenCalledOnceWith('weight');

    controls.chooseReference();
    expect(brew.graph.chooseReference).toHaveBeenCalledTimes(1);

    controls.setGraphOnly(true);
    fixture.detectChanges();
    expect(component.graphOnly()).toBeTrue();
    expect(element().querySelector<HTMLElement>('.measure')?.hidden).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({
      maximize_hide_value_cards_on_maximize_screen: true,
    });
  });

  it('closes with the back button', () => {
    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    backHandler();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewFlowComponent.COMPONENT_ID,
    );
    expect(backButton.closed).toBeTrue();
  });

  it('starts the camera beside the graph and listens to its size', async () => {
    let resized: () => void = () => undefined;
    const camera = {
      start: jasmine.createSpy('start').and.resolveTo(),
      addListener: jasmine
        .createSpy('addListener')
        .and.callFake((_event: string, listener: () => void) => {
          resized = listener;
          return Promise.resolve({ remove: () => Promise.resolve() });
        }),
      stop: jasmine.createSpy('stop').and.resolveTo(),
    };
    const component = fixture.componentInstance;
    Object.assign(component, { camera });
    jasmine.clock().install();
    try {
      await component.toggleCamera();
      fixture.detectChanges();
      jasmine.clock().tick(1000);
    } finally {
      jasmine.clock().uninstall();
    }
    await new Promise((resolve) => setTimeout(resolve));

    expect(camera.start).toHaveBeenCalledWith(
      jasmine.objectContaining({ parent: 'cameraPreview' }),
    );
    expect(camera.addListener).toHaveBeenCalledWith(
      'screenResize',
      jasmine.any(Function),
    );
    expect(() => resized()).not.toThrow();
    expect(component.cameraVisible()).toBeTrue();
  });

  it('lets go of the back button when the view goes', () => {
    fixture.destroy();

    expect(backButton.closed).toBeTrue();
  });

  it('stops the camera and its resize listener when the view goes', async () => {
    const remove = jasmine.createSpy('remove').and.resolveTo();
    const stop = jasmine.createSpy('stop').and.resolveTo();
    const component = fixture.componentInstance;
    component.cameraVisible.set(true);
    Object.assign(component, { cameraResize: { remove }, camera: { stop } });

    component.ngOnDestroy();
    await new Promise((resolve) => setTimeout(resolve));

    expect(remove).toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
    expect(component.cameraVisible()).toBeFalse();
  });

  it('logs a camera that does not stop and hides its column', async () => {
    const stop = jasmine.createSpy('stop').and.rejectWith(new Error('busy'));
    const component = fixture.componentInstance;
    component.cameraVisible.set(true);
    Object.assign(component, { camera: { stop } });

    await component.toggleCamera();

    expect(error).toHaveBeenCalledWith(
      'Camera could not be stopped',
      jasmine.any(Error),
    );
    expect(component.cameraVisible()).toBeFalse();
  });
});
