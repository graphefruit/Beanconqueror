import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { XeniaParams } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent Xenia script at the first drip', () => {
  let graph: BrewBrewingGraphComponent;
  let startScript: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let scaleConnected: boolean;

  function create(type: PreparationDeviceType, startId: number): void {
    const data = new Brew();
    data.brew_time = 12;
    data.note = '';
    const params = new XeniaParams();
    params.scriptStartId = startId;
    params.scriptAtFirstDripId = 3;
    data.preparationDeviceBrew.params = params;
    startScript = jasmine.createSpy('startScript').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    scaleConnected = false;
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      data,
      settings: { brew_milliseconds: false },
      uiLog: jasmine.createSpyObj('UILog', ['log']),
      uiToast: { showInfoToast },
      smartScaleConnected: () => scaleConnected,
      brewComponent: {
        brewBrewingPreparationDeviceEl: {
          preparationDeviceConnected: () => true,
          getPreparationDeviceType: () => type,
          preparationDevice: {
            startScript,
            scriptList: [{ INDEX: 3, TITLE: 'Bloom' }],
          },
        },
      },
    }) as BrewBrewingGraphComponent;
  }

  describe('reported by the machine', () => {
    it('starts the script and notes when it ran', () => {
      create(PreparationDeviceType.XENIA, 1);

      graph.setFirstDripFromMachine();

      expect(startScript).toHaveBeenCalledOnceWith(3);
      expect(graph.data.note).toBe('12: First drip script - Bloom (3)');
    });

    it('starts nothing without a start script', () => {
      create(PreparationDeviceType.XENIA, 0);

      graph.setFirstDripFromMachine();

      expect(startScript).not.toHaveBeenCalled();
      expect(graph.data.note).toBe('');
    });

    it('starts nothing on another machine', () => {
      create(PreparationDeviceType.METICULOUS, 1);

      graph.setFirstDripFromMachine();

      expect(startScript).not.toHaveBeenCalled();
    });

    it('tells when the machine did not start the script', async () => {
      create(PreparationDeviceType.XENIA, 1);
      startScript.and.rejectWith('timeout');

      graph.setFirstDripFromMachine();
      await Promise.resolve();
      await Promise.resolve();

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
      );
    });
  });

  describe('set by hand', () => {
    it('starts the script when no scale reports the first drip', () => {
      create(PreparationDeviceType.XENIA, 1);
      graph.data.note = 'Sweet';

      graph.coffeeFirstDripTimeChanged(undefined);

      expect(startScript).toHaveBeenCalledOnceWith(3);
      expect(graph.data.note).toBe(
        'Sweet\r\n12: First drip script - Bloom (3)',
      );
    });

    it('leaves the script to the scale when one is connected', () => {
      create(PreparationDeviceType.XENIA, 1);
      scaleConnected = true;

      graph.coffeeFirstDripTimeChanged(undefined);

      expect(startScript).not.toHaveBeenCalled();
    });

    it('tells when the machine did not start the script', async () => {
      create(PreparationDeviceType.XENIA, 1);
      startScript.and.rejectWith('timeout');

      graph.coffeeFirstDripTimeChanged(undefined);
      await Promise.resolve();
      await Promise.resolve();

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_START_FAILED',
      );
    });
  });
});

describe('BrewBrewingGraphComponent choosing the reference graph', () => {
  let graph: BrewBrewingGraphComponent;
  let read: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  function choose(
    result: unknown,
    stored: BrewFlow | null = new BrewFlow(),
  ): Promise<void> {
    read = jasmine.createSpy('read').and.resolveTo(stored);
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      data: new Brew(),
      reference_profile_raw: new BrewFlow(),
      flowReader: { read },
      uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
      modalController: {
        create: () =>
          Promise.resolve({
            present: () => Promise.resolve(),
            onWillDismiss: () => Promise.resolve({ data: result }),
          }),
      },
    }) as BrewBrewingGraphComponent;
    redrawGraph = spyOn(graph, 'redrawGraph');
    return graph.chooseGraphToSetAsReference();
  }

  it('takes a saved graph as the reference', async () => {
    await choose({
      graph: { config: { uuid: 'graph-1' }, flow_profile: 'graphs/g1.json' },
    });

    expect(read).toHaveBeenCalledOnceWith('graphs/g1.json');
    expect(graph.data.reference_flow_profile.type).toBe(
      REFERENCE_GRAPH_TYPE.GRAPH,
    );
    expect(graph.data.reference_flow_profile.uuid).toBe('graph-1');
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });

  it('keeps the reference when the chosen graph cannot be read', async () => {
    const before = new Brew().reference_flow_profile;

    await choose(
      { brew: { config: { uuid: 'brew-1' }, flow_profile: 'brews/b1.json' } },
      null,
    );

    expect(read).toHaveBeenCalledOnceWith('brews/b1.json');
    expect(graph.data.reference_flow_profile).toEqual(before);
    expect(redrawGraph).not.toHaveBeenCalled();
  });

  it('removes the reference when asked', async () => {
    await choose({ reset: true });

    expect(graph.data.reference_flow_profile.type).toBe(
      REFERENCE_GRAPH_TYPE.NONE,
    );
    expect(graph.reference_profile_raw.weight).toEqual([]);
    expect(redrawGraph).toHaveBeenCalledTimes(1);
  });
});
