import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** What the pressure sensor is told then is in the specs of whole brews and of SensorLinks. */
describe('BrewBrewingGraphComponent when another method is chosen', () => {
  let component: BrewBrewingGraphComponent;
  let running: boolean;
  let setUIParams: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  beforeEach(() => {
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      { brewComponent: { timer: { isTimerRunning: () => running } } },
    );
    setUIParams = spyOn<any>(component, 'setUIParams').and.stub();
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
  });

  it('draws the empty graph anew, whose pressure is there for an espresso only', () => {
    running = false;
    component.preparationChanged();
    expect(redrawGraph).toHaveBeenCalledTimes(1);
    expect(setUIParams).toHaveBeenCalledTimes(1);
  });

  it('keeps drawing a running brew as it is', () => {
    running = true;
    component.preparationChanged();
    expect(redrawGraph).not.toHaveBeenCalled();
    expect(setUIParams).toHaveBeenCalledTimes(1);
  });
});
