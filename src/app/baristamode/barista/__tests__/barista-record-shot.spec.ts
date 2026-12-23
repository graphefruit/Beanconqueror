import BaristamodeBrew from '../../../../classes/brew/baristamodeBrew';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow, IBrewByWeight } from '../../../../classes/brew/brewFlow';
import { SanremoShotData } from '../../../../classes/preparationDevice/sanremo/sanremoShotData';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { RecordedShot } from '../../../../stores/baristamode/baristamode-brew-commands';
import { ingestShot } from '../../../../stores/baristamode/baristamode-brew.store';
import { BaristaPage } from '../barista.page';

describe('BaristaPage recording a shot', () => {
  let recordShot: jasmine.Spy<
    (shot: BaristamodeBrew, flow: BrewFlow) => Promise<RecordedShot>
  >;
  let upload: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let settings: Settings;
  let page: BaristaPage;

  let flow: BrewFlow;

  function finished(): Parameters<BaristaPage['lastShotInformation']>[0] {
    const brew = new Brew();
    brew.brew_time = 27;
    brew.brew_time_milliseconds = 300;
    brew.brew_temperature = 93;
    brew.method_of_preparation = 'sanremo';
    const shotData = new SanremoShotData();
    shotData.counterVol = 41;
    return {
      shotWeight: 36.2,
      avgFlow: 1.3,
      brew,
      flowProfile: flow,
      shotData,
      desiredWeight: 36,
      usedProfile: 'P1',
    };
  }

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

  /** Resolves once the page has handled the shot it was handed. */
  async function record(): Promise<void> {
    page.lastShotInformation(finished());
    await recordShot.calls.mostRecent().returnValue;
    await new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(() => {
    flow = new BrewFlow();
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    recordShot = jasmine
      .createSpy('recordShot')
      .and.resolveTo(recorded('baristamode/new_flow_profile.json'));
    upload = jasmine.createSpy('upload').and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    settings = new Settings();
    settings.visualizer_active = true;
    settings.visualizer_upload_automatic = true;
    page = Object.assign(Object.create(BaristaPage.prototype), {
      baristamodeBrewCommands: { recordShot },
      visualizerService: { uploadBaristamodeBrewToVisualizer: upload },
      uiAlert: { showMessage },
      uiLog: jasmine.createSpyObj('UILog', ['log']),
      settings,
    }) as BaristaPage;
  });

  it('records the values of the machine and the scale with the flow profile', async () => {
    await record();

    const [shot, flowProfile] = recordShot.calls.mostRecent().args;
    expect(flowProfile).toBe(flow);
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
    ]).toEqual([27, 300, 36.2, 'GR', 'P1', 36, 93, 41, 'sanremo']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('records whether the weight stopped the shot, which only such a shot tells about the lag', async () => {
    await record();
    expect(recordShot.calls.mostRecent().args[0].stopped_by_weight)
      .withContext('stopped by hand')
      .toBeFalse();

    flow.brewbyweight.push(
      { calc_exceeds_weight: false, target_weight: 36 } as IBrewByWeight,
      { calc_exceeds_weight: true, target_weight: 36 } as IBrewByWeight,
    );
    await record();
    expect(recordShot.calls.mostRecent().args[0].stopped_by_weight)
      .withContext('stopped by weight')
      .toBeTrue();
  });

  it('uploads the recorded shot when the automatic upload is on', async () => {
    await record();

    const uploaded = upload.calls.mostRecent().args[0] as BaristamodeBrew;
    expect(uploaded).toBeInstanceOf(BaristamodeBrew);
    expect(uploaded.config.uuid).toBe('new');
    expect(uploaded.flow_profile).toBe('baristamode/new_flow_profile.json');
  });

  it('uploads nothing without the automatic upload or without a graph', async () => {
    settings.visualizer_upload_automatic = false;
    await record();
    settings.visualizer_upload_automatic = true;
    recordShot.and.resolveTo(recorded(''));
    await record();

    expect(upload).not.toHaveBeenCalled();
  });

  it('tells that saving failed when the shot was not stored', async () => {
    recordShot.and.resolveTo(undefined);

    await record();

    expect(showMessage.calls.allArgs()).toEqual([
      ['STORAGE_SAVE_FAILED', undefined, undefined, true],
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  it('tells that the graph was not saved with the shot, and uploads nothing', async () => {
    recordShot.and.resolveTo(recorded('', true));

    await record();

    expect(showMessage.calls.allArgs()).toEqual([
      ['BARISTAMODE_SHOT_GRAPH_NOT_SAVED', 'CARE', undefined, true],
    ]);
    expect(upload).not.toHaveBeenCalled();
  });
});
