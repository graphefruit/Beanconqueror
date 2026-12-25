import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

describe('BrewBrewingGraphComponent time axis on timer ticks', () => {
  let component: BrewBrewingGraphComponent;
  let seconds: number;
  let running: boolean;
  let updateChart: jasmine.Spy;
  let buffer: FlowSeriesBuffer;

  beforeEach(() => {
    seconds = 0;
    running = true;
    buffer = new FlowSeriesBuffer();
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        ...recorderWith(),
        ...sourcesWith(),
        scaleLink: linkScale(null).link,
        liveBuffer: buffer,
        settings: {},
        data: {},
        brewComponent: {
          timer: {
            isTimerRunning: () => running,
            getSeconds: () => seconds,
          },
          getTime: () => seconds,
        },
      },
    );
    linkMachineOf(component);
    updateChart = spyOn(component, 'updateChart').and.stub();
  });

  it('moves the axis once per timer second while no sample comes', () => {
    seconds = 21;
    component.timerTicked();
    // Ticks of the milliseconds display fall within the same second.
    component.timerTicked();
    seconds = 22;
    component.timerTicked();

    expect(updateChart).toHaveBeenCalledTimes(2);
  });

  it('leaves the axis to the samples while they come', () => {
    buffer.append('pressure', 21.5, 9);
    seconds = 22;
    component.timerTicked();

    expect(updateChart).not.toHaveBeenCalled();
  });

  it('does nothing while the timer stands', () => {
    running = false;
    seconds = 30;
    component.timerTicked();

    expect(updateChart).not.toHaveBeenCalled();
  });
});
