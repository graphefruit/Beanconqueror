import { BluetoothTypes, ScaleType } from '../../../../classes/devices';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

const E = 'AA:BB:CC:DD:EE:0E';
const F = 'AA:BB:CC:DD:EE:0F';

interface RecordingScale {
  recordingScale: string | null | undefined;
  scaleJoins(): boolean;
  scaleOfRecording(): string | null;
  scaleCommandDelay(): number;
  timerResumed(event: unknown): Promise<void>;
}

/** With two scales a recording keeps the scale it began with. */
describe('BrewBrewingGraphComponent and the scale of the recording', () => {
  let settings: Settings;
  let connected: { device_id: string } | null;
  let wanted: string;
  let graph: RecordingScale;

  beforeEach(() => {
    settings = new Settings();
    settings.scale_id = E;
    settings.known_bluetooth_devices = [E, F].map((id) => ({
      kind: BluetoothTypes.SCALE,
      type: ScaleType.LUNAR,
      id,
      name: '',
      label: '',
      last_connected: 0,
      platform: '' as const,
    }));
    settings.scale_setups = [
      { id: E, role: 'all' },
      { id: F, role: 'espresso', command_delay: 300 },
    ];
    connected = { device_id: E };
    wanted = '';
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      settings,
      recordingScale: undefined,
      ...recorderWith(),
      bleManager: {
        getScale: () => connected,
        scaleTarget: () => wanted,
        getPressureDevice: () => null,
        getTemperatureDevice: () => null,
      },
      data: { brew_time: 0 },
      updateChart: () => undefined,
      uiSettingsStorage: { getSettings: () => settings },
      uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
    }) as RecordingScale;
  });

  it('takes any scale before the recording', () => {
    connected = { device_id: F };
    expect(graph.scaleJoins()).toBeTrue();
  });

  it('ignores another scale that connects during the recording', () => {
    graph.recordingScale = graph.scaleOfRecording();
    connected = { device_id: F };

    expect(graph.scaleJoins()).toBeFalse();
  });

  it('keeps a recording that began without a scale without one', () => {
    connected = null;
    graph.recordingScale = graph.scaleOfRecording();
    connected = { device_id: E };

    expect(graph.recordingScale).toBeNull();
    expect(graph.scaleJoins()).toBeFalse();
  });

  it('takes the scale the brew still looks for when it connects after the start, and no other', () => {
    connected = null;
    wanted = F;
    graph.recordingScale = graph.scaleOfRecording();

    connected = { device_id: F };
    expect(graph.scaleJoins()).toBeTrue();
    connected = { device_id: E };
    expect(graph.scaleJoins()).toBeFalse();
  });

  it('takes the scale of the recording back after it dropped during a pause', async () => {
    graph.recordingScale = graph.scaleOfRecording();
    connected = null;

    await graph.timerResumed(undefined);
    expect(graph.recordingScale).toBe(E);

    connected = { device_id: E };
    expect(graph.scaleJoins()).toBeTrue();
    connected = { device_id: F };
    expect(graph.scaleJoins()).toBeFalse();
  });

  it('takes every scale with one scale, as before', () => {
    settings.scale_setups = undefined;
    graph.recordingScale = null;

    expect(graph.scaleJoins()).toBeTrue();
  });

  it('waits the command delay of the connected scale', () => {
    expect(graph.scaleCommandDelay()).toBe(settings.bluetooth_command_delay);
    connected = { device_id: F };
    expect(graph.scaleCommandDelay()).toBe(300);
  });
});
