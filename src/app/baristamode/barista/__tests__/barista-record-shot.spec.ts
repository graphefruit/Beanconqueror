import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { Shot } from '../../../../brew-session/brew-session';
import BaristamodeBrew from '../../../../classes/brew/baristamodeBrew';
import { BrewFlow, IBrewByWeight } from '../../../../classes/brew/brewFlow';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { UIAlert } from '../../../../services/uiAlert';
import { UILog } from '../../../../services/uiLog';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import {
  BaristamodeBrewCommands,
  RecordedShot,
} from '../../../../stores/baristamode/baristamode-brew-commands';
import { ingestShot } from '../../../../stores/baristamode/baristamode-brew.store';
import { tap } from '../../../../test-utils/tap';
import { BaristaPage } from '../barista.page';
import { configureBaristaPage, formOn } from './page-beside-form';

describe('The page of the barista mode, once a shot is over', () => {
  const LESSON = { used: 0.5, lag: 0.75, of: 'machine' } as const;
  let recordShot: jasmine.Spy<BaristamodeBrewCommands['recordShot']>;
  let upload: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let setLag: jasmine.Spy;
  let counted: number;
  let logError: jasmine.Spy;
  let settings: Settings;
  let page: ComponentFixture<BaristaPage>;
  let flow: BrewFlow;

  const recorded = (flowProfile: string, flowProfileLost = false) =>
    ({
      shot: ingestShot(
        JSON.stringify({
          config: { uuid: 'new', unix_timestamp: 1 },
          flow_profile: flowProfile,
        }),
      ),
      flowProfileLost,
    }) as RecordedShot;

  /** The session tells such a shot, and the page has done with it. */
  async function ends(differs: Partial<Shot> = {}): Promise<void> {
    formOn(page).tells.next({
      kind: 'stopped',
      shot: {
        measured: {
          time: { seconds: 27, milliseconds: 300 },
          beverage: 36.2,
          temperature: 93,
        },
        flow,
        averageFlow: 1.3456,
        stoppedBy: 'button',
        program: 'P1',
        machineNotes: [],
        ...differs,
      },
    });
    await new Promise((resolve) => setTimeout(resolve));
    page.detectChanges();
  }

  const stored = () => recordShot.calls.mostRecent().args[0];

  beforeEach(() => {
    flow = new BrewFlow();
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    recordShot = jasmine
      .createSpy<BaristamodeBrewCommands['recordShot']>('recordShot')
      .and.resolveTo(recorded('baristamode/new_flow_profile.json'));
    upload = jasmine.createSpy('upload').and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    counted = 41;
    setLag = jasmine.createSpy('setResidualLagTimeByProgram').and.resolveTo();
    logError = jasmine.createSpy('error');
    settings = new Settings();
    settings.brew_milliseconds = true;
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    configureBaristaPage([
      { provide: BaristamodeBrewCommands, useValue: { recordShot } },
      {
        provide: VisualizerService,
        useValue: { uploadBaristamodeBrewToVisualizer: upload },
      },
      { provide: UIAlert, useValue: { showMessage } },
      { provide: UILog, useValue: { log: () => undefined, error: logError } },
      { provide: UISettingsStorage, useValue: { getSettings: () => settings } },
    ]);
    page = TestBed.createComponent(BaristaPage);
    page.detectChanges();
    Object.assign(page.componentInstance.data.preparationDeviceBrew, {
      params: { stopAtWeightP1: 36 },
    });
    formOn(page).brewBrewingPreparationDeviceEl = {
      preparationDevice: {
        getActualShotData: () => ({ counterVol: counted }),
        getResidualLagTimeByProgram: (program: number) => program / 10,
        isConnected: () => true,
      },
      setResidualLagTimeByProgram: setLag,
      ngOnDestroy: () => undefined,
    };
  });

  it('records the values of the machine and the scale with the flow profile', async () => {
    await ends();

    const shot = stored();
    expect(recordShot.calls.mostRecent().args[1]).toBe(flow);
    expect([
      shot.brew_time,
      shot.brew_time_milliseconds,
      shot.brew_beverage_quantity,
      shot.brew_beverage_quantity_type,
      shot.pressure_profile,
      shot.desired_beverage_quantity,
      shot.brew_temperature,
      shot.water_volume_intake,
      shot.method_of_preparation,
    ]).toEqual([27, 300, 36.2, 'GR', 'P1', 36, 93, 41, 'you']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('records no milliseconds where they are turned off, and nothing of what was not measured', async () => {
    settings.brew_milliseconds = false;
    await ends({
      measured: { time: { seconds: 27, milliseconds: 300 } },
      program: undefined,
    });

    const shot = stored();
    expect([
      shot.brew_time_milliseconds,
      shot.brew_beverage_quantity,
      shot.brew_temperature,
      shot.pressure_profile,
      shot.desired_beverage_quantity,
    ]).toEqual([0, 0, 0, '', 0]);
  });

  it('records whether the weight stopped the shot, which only such a shot tells about the lag', async () => {
    await ends();
    expect(stored().stopped_by_weight)
      .withContext('stopped by hand')
      .toBeFalse();

    flow.brewbyweight.push(
      { calc_exceeds_weight: false, target_weight: 36 } as IBrewByWeight,
      { calc_exceeds_weight: true, target_weight: 36 } as IBrewByWeight,
    );
    await ends();
    expect(stored().stopped_by_weight)
      .withContext('stopped by weight')
      .toBeTrue();
  });

  it('shows it, with its mean flow to two decimals', async () => {
    const values = () =>
      [
        ...(page.nativeElement as HTMLElement).querySelectorAll(
          'app-last-shot h2 span, app-last-shot ion-card-header div',
        ),
      ].map(({ textContent }) => textContent);
    expect(values()).toEqual(['?', '? g', '? g/s', '? g', '? ml']);
    await ends();
    expect(values()).toEqual([
      'SANREMO_BREW.PROGRAM_P1',
      '36.2g',
      '1.35 g/s',
      '27s',
      '41ml',
    ]);
  });

  it('uploads the recorded shot when the automatic upload is on', async () => {
    await ends();

    const uploaded = upload.calls.mostRecent().args[0] as BaristamodeBrew;
    expect(uploaded).toBeInstanceOf(BaristamodeBrew);
    expect(uploaded.config.uuid).toBe('new');
    expect(uploaded.flow_profile).toBe('baristamode/new_flow_profile.json');
  });

  it('uploads nothing without the automatic upload or without a graph', async () => {
    settings.visualizer_upload_automatic = false;
    await ends();
    settings.visualizer_upload_automatic = true;
    recordShot.and.resolveTo(recorded(''));
    await ends();

    expect(upload).not.toHaveBeenCalled();
  });

  it('tells that saving failed when the shot was not stored', async () => {
    recordShot.and.resolveTo(undefined);

    await ends();

    expect(showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  it('tells that the graph was not saved with the shot, and uploads nothing', async () => {
    recordShot.and.resolveTo(recorded('', true));

    await ends();

    expect(showMessage.calls.allArgs()).toEqual([
      ['BARISTAMODE_SHOT_GRAPH_NOT_SAVED', 'CARE', undefined, true],
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  it('stores what it has taught of the lag of its program', async () => {
    await ends({ program: 'P2', lesson: LESSON });
    expect(setLag).toHaveBeenCalledOnceWith(2, LESSON);
  });

  it('stores nothing where it has taught nothing, or that the lag is right', async () => {
    await ends({ program: 'P2' });
    await ends({ program: 'P2', lesson: { ...LESSON, lag: LESSON.used } });
    expect(setLag).not.toHaveBeenCalled();
  });

  it('logs a lag that could not be saved, and stores the shot all the same', async () => {
    const failure = new Error('write failed');
    setLag.and.rejectWith(failure);

    await ends({ program: 'P2', lesson: LESSON });

    expect(logError).toHaveBeenCalledWith(
      'Sanremo lag time could not be learned',
      failure,
    );
    expect(recordShot).toHaveBeenCalledTimes(1);
  });

  describe('while the phone still stores the lag', () => {
    let storesLag: () => void;
    const settled = () => new Promise((resolve) => setTimeout(resolve));

    beforeEach(async () => {
      setLag.and.returnValue(
        new Promise<void>((resolve) => (storesLag = resolve)),
      );
      await ends({ program: 'P2', lesson: LESSON });
      expect(recordShot).not.toHaveBeenCalled();
    });

    it('keeps the water and the values of the shot, also where the next one is over by then', async () => {
      counted = 7;
      await ends({
        measured: { time: { seconds: 9, milliseconds: 0 }, beverage: 12 },
      });
      storesLag();
      await settled();

      expect(
        recordShot.calls
          .allArgs()
          .map(([shot]) => [
            shot.pressure_profile,
            shot.brew_time,
            shot.brew_beverage_quantity,
            shot.water_volume_intake,
          ]),
      ).toEqual([
        ['P1', 9, 12, 7],
        ['P2', 27, 36.2, 41],
      ]);
    });

    it('stores the shot once, also where the page is left by then', async () => {
      page.destroy();
      storesLag();
      await settled();

      expect(recordShot).toHaveBeenCalledTimes(1);
      expect(stored().water_volume_intake).toBe(41);
      expect(upload).toHaveBeenCalledTimes(1);
    });
  });

  it('stores a shot without a time as one of 0 seconds', async () => {
    await ends({ measured: { beverage: 36.2 } });
    expect(stored().brew_time).toBe(0);
    expect(stored().brew_beverage_quantity).toBe(36.2);
  });

  it('hears of no shot once it is left', async () => {
    const form = formOn(page);
    expect(form.tells.observed).toBeTrue();
    page.destroy();
    expect(form.tells.observed).toBeFalse();
  });

  describe('its graph', () => {
    const button = 'A11Y.BARISTA_GRAPH';
    let resize: jasmine.Spy;

    beforeEach(() => {
      resize = jasmine.createSpy('resize');
      spyOnProperty(
        page.componentInstance.ionContent.nativeElement as HTMLElement,
        'offsetHeight',
      ).and.returnValue(800);
    });

    it('is shown by a tap, sized to the room left below it, and goes with the next one', async () => {
      const form = formOn(page);
      const shownWhenSized: boolean[] = [];
      form.brewBrewingGraphEl = {
        graphBox: () => ({ top: 300, width: 320 }),
        resize: resize.and.callFake(() =>
          shownWhenSized.push(form.graphShown()),
        ),
      };
      expect(form.graphShown()).toBeFalse();

      tap(page.nativeElement as HTMLElement, button);
      page.detectChanges();
      await page.whenStable();
      expect(form.graphShown()).toBeTrue();
      expect(resize).toHaveBeenCalledOnceWith(320, 415);
      expect(shownWhenSized).toEqual([true]);

      tap(page.nativeElement as HTMLElement, button);
      page.detectChanges();
      await page.whenStable();
      expect(form.graphShown()).toBeFalse();
      expect(resize).toHaveBeenCalledTimes(1);
    });
  });
});
