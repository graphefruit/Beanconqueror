import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type {
  BrewBarMain,
  BrewBarPhase,
} from '../../../../interfaces/brew/brew-bar';
import { BrewEditComponent } from '../brew-edit.component';
import { brewEditStubs } from './brew-edit-stubs';

interface BarView {
  headSave: () => boolean;
  barPressed: (_action: string) => void;
  brewForm: () => unknown;
  brewBrewing: unknown;
}

/**
 * Editing a brew saves from the head until its timer ran; from then on the
 * bar "Brewing" saves, and its other buttons go to the form.
 */
describe('BrewEditComponent bar', () => {
  let component: BrewEditComponent;
  let view: BarView;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: brewEditStubs() });
    component = TestBed.runInInjectionContext(() => new BrewEditComponent());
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

  it('leaves saving to the bar once the timer runs or ran', () => {
    formIn('running');
    expect(view.headSave()).toBeFalse();
  });

  it('leaves saving to the bar after the brew is done', () => {
    formIn('done');
    expect(view.headSave()).toBeFalse();
  });

  it('saves the brew with "Save" in the bar', () => {
    const update = spyOn(component, 'updateBrew').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('save');

    expect(update).toHaveBeenCalledTimes(1);
    expect(barPressed).not.toHaveBeenCalled();
  });

  it('hands the other buttons of the bar to the form', () => {
    const update = spyOn(component, 'updateBrew').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('finish');

    expect(barPressed).toHaveBeenCalledOnceWith('finish');
    expect(update).not.toHaveBeenCalled();
  });

  it('ignores a button before the form is there', () => {
    view.brewBrewing = undefined;
    expect(() => view.barPressed('start')).not.toThrow();
  });
});
