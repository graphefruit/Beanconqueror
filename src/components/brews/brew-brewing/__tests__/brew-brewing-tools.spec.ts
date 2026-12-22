import { BrewMaximizeControlsComponent } from '../../../../app/brew/brew-maximize-controls/brew-maximize-controls.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent tools of the form', () => {
  function create(_props: Record<string, unknown>): BrewBrewingComponent {
    return Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      _props,
    ) as BrewBrewingComponent;
  }

  describe('changing the method', () => {
    let instancePreparationDevice: jasmine.Spy;
    let redrawGraph: jasmine.Spy;
    let checkChanges: jasmine.Spy;
    let timerRunning: boolean;
    let component: BrewBrewingComponent;

    beforeEach(() => {
      jasmine.clock().install();
      timerRunning = false;
      instancePreparationDevice = jasmine
        .createSpy('instancePreparationDevice')
        .and.resolveTo();
      redrawGraph = jasmine.createSpy('redrawGraph');
      component = create({
        data: { method_of_preparation_tools: ['tool-1'] },
        brewBrewingPreparationDeviceEl: { instancePreparationDevice },
        brewBrewingGraphEl: { redrawGraph },
        timer: { isTimerRunning: () => timerRunning },
      });
      checkChanges = spyOn(component, 'checkChanges');
    });

    afterEach(() => jasmine.clock().uninstall());

    /** The form waits a moment for the new method to settle. */
    async function settle(): Promise<void> {
      jasmine.clock().tick(150);
      await Promise.resolve();
      await Promise.resolve();
    }

    it('empties the tools, sets up the machine of the method and redraws the graph', async () => {
      component.resetPreparationTools();
      await settle();

      expect(component.data.method_of_preparation_tools).toEqual([]);
      expect(instancePreparationDevice).toHaveBeenCalledOnceWith();
      expect(redrawGraph).toHaveBeenCalledTimes(1);
      expect(checkChanges).toHaveBeenCalledTimes(1);
    });

    it('updates the form also when the machine cannot be set up', async () => {
      instancePreparationDevice.and.rejectWith(new Error('offline'));

      component.resetPreparationTools();
      await settle();

      expect(checkChanges).toHaveBeenCalledTimes(1);
    });

    it('leaves the graph alone while the timer runs', async () => {
      timerRunning = true;

      component.resetPreparationTools();
      await settle();

      expect(redrawGraph).not.toHaveBeenCalled();
    });
  });

  it('opens the large controls with the brew and waits until they close', async () => {
    const modal = jasmine.createSpyObj('HTMLIonModalElement', {
      present: Promise.resolve(),
      onWillDismiss: Promise.resolve({}),
    });
    const modalController = jasmine.createSpyObj('ModalController', {
      create: Promise.resolve(modal),
    });
    const liveTimer = {};
    const barButtons = {};
    const component = create({ modalController, liveTimer, barButtons });

    await component.maximizeControlButtons();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BrewMaximizeControlsComponent,
        componentProps: {
          timer: liveTimer,
          bar: { buttons: barButtons, press: jasmine.any(Function) },
        },
      }),
    );
    expect(modal.present).toHaveBeenCalledBefore(modal.onWillDismiss);
  });

  it('lets the graph choose its reference', async () => {
    const graph = jasmine.createSpyObj('BrewBrewingGraphComponent', [
      'chooseGraphToSetAsReference',
    ]);
    const component = create({ brewBrewingGraphEl: graph });

    await component.chooseGraphToSetAsReference();

    expect(graph.chooseGraphToSetAsReference).toHaveBeenCalledTimes(1);
  });
});
