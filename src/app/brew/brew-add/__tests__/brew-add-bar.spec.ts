import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type {
  BrewBarMain,
  BrewBarPhase,
} from '../../../../interfaces/brew/brew-bar';
import { BrewAddComponent } from '../brew-add.component';
import { brewAddStubs } from './brew-add-stubs';

interface BarView {
  headSave: () => boolean;
  barPressed: (_action: string) => void;
  brewForm: () => unknown;
  brewBrewing: unknown;
  formShown: () => boolean;
  barShown: () => boolean;
}

/** After the next frame and the task queued in it. */
async function afterFrame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve));
}

/**
 * A new brew saves from the head until its timer ran; from then on the bar
 * "Brewing" saves, and its other buttons go to the form. The head names the
 * kind of brew.
 */
describe('BrewAddComponent head and bar', () => {
  let component: BrewAddComponent;
  let view: BarView;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: brewAddStubs() });
    component = TestBed.runInInjectionContext(() => new BrewAddComponent());
    view = component as unknown as BarView;
  });

  /** The form as the view query finds it, in the given phase of the bar. */
  const formIn = (phase: BrewBarPhase | undefined, main?: BrewBarMain) => {
    view.brewForm = signal(
      phase === undefined ? undefined : { barButtons: () => ({ phase, main }) },
    );
  };

  it('saves from the head while no form is there yet', () => {
    formIn(undefined);
    expect(view.headSave()).toBeTrue();
  });

  it('saves from the head before the brew', () => {
    formIn('before');
    expect(view.headSave()).toBeTrue();
  });

  it('keeps the head save while the timer waits for the scale', () => {
    formIn('waiting', 'startNow');
    expect(view.headSave()).toBeTrue();
  });

  it('saves nothing in the wait for the machine, through which the timer runs', () => {
    formIn('waiting', 'stopWaiting');
    expect(view.headSave()).toBeFalse();
  });

  it('leaves saving to the bar while the timer runs', () => {
    formIn('running');
    expect(view.headSave()).toBeFalse();
  });

  it('leaves saving to the bar after the brew is done', () => {
    formIn('done');
    expect(view.headSave()).toBeFalse();
  });

  it('saves the brew with "Save" in the bar', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('save');

    expect(finish).toHaveBeenCalledOnceWith();
    expect(barPressed).not.toHaveBeenCalled();
  });

  it('hands the other buttons of the bar to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('tare');

    expect(barPressed).toHaveBeenCalledOnceWith('tare');
    expect(finish).not.toHaveBeenCalled();
  });

  it('ignores a button before the form is there', () => {
    view.brewBrewing = undefined;
    expect(() => view.barPressed('start')).not.toThrow();
  });

  it('builds the fields only after the first frame of the modal', async () => {
    expect(view.formShown()).toBeFalse();

    await afterFrame();

    expect(view.formShown()).toBeTrue();
  });

  it('builds the bar a frame after the form', async () => {
    await afterFrame();
    expect(view.formShown()).toBeTrue();
    expect(view.barShown()).toBeFalse();

    await afterFrame();

    expect(view.barShown()).toBeTrue();
  });

  it('builds no fields once the modal is gone', async () => {
    const injector = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector),
    );
    const closed = runInInjectionContext(
      injector,
      () => new BrewAddComponent(),
    ) as unknown as BarView;
    injector.destroy();

    await afterFrame();
    await afterFrame();

    expect(closed.formShown()).toBeFalse();
    expect(closed.barShown()).toBeFalse();
  });
});
