import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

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
        liveBuffer: buffer,
        brewComponent: {
          timer: {
            isTimerRunning: () => running,
            getSeconds: () => seconds,
          },
        },
      },
    );
    updateChart = spyOn(component, 'updateChart').and.stub();
  });

  it('moves the axis once per timer second while no sample comes', () => {
    seconds = 21;
    component.moveTimeAxis();
    // Ticks of the milliseconds display fall within the same second.
    component.moveTimeAxis();
    seconds = 22;
    component.moveTimeAxis();

    expect(updateChart).toHaveBeenCalledTimes(2);
  });

  it('leaves the axis to the samples while they come', () => {
    buffer.append('pressure', 21.5, 9);
    seconds = 22;
    component.moveTimeAxis();

    expect(updateChart).not.toHaveBeenCalled();
  });

  it('does nothing while the timer stands', () => {
    running = false;
    seconds = 30;
    component.moveTimeAxis();

    expect(updateChart).not.toHaveBeenCalled();
  });
});
