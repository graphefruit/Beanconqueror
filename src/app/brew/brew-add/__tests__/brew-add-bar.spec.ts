import { Subject, Subscription } from 'rxjs';

import { BrewAddComponent } from '../brew-add.component';

describe('BrewAddComponent bar and lifetime', () => {
  let component: BrewAddComponent;
  let brewing: { barPressed: jasmine.Spy };

  beforeEach(() => {
    brewing = { barPressed: jasmine.createSpy('barPressed') };
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      brewBrewing: brewing,
    }) as BrewAddComponent;
  });

  it('saves from the bar and hands every other bar button to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const bar = component as unknown as {
      barPressed(_action: string): void;
    };

    bar.barPressed('save');
    bar.barPressed('start');

    expect(finish).toHaveBeenCalledTimes(1);
    expect(brewing.barPressed).toHaveBeenCalledOnceWith('start');
  });

  it('stops listening for the automatic save and the close request when it goes', () => {
    const autoSave = new Subject<void>();
    const close = new Subject<void>();
    let autoSaves = 0;
    let closes = 0;
    component.automaticSaveSubscription = autoSave.subscribe(() => autoSaves++);
    component.closeBrewScreenSubscription = close.subscribe(() => closes++);

    component.ngOnDestroy();
    autoSave.next();
    close.next();

    expect(autoSaves).toBe(0);
    expect(closes).toBe(0);
    expect(component.automaticSaveSubscription).toBeUndefined();
    expect(component.closeBrewScreenSubscription).toBeUndefined();
  });

  it('can stop the automatic save alone and keeps the close request', () => {
    const close = new Subscription();
    component.automaticSaveSubscription = new Subscription();
    component.closeBrewScreenSubscription = close;

    component.deattachBrewAutoSave();

    expect(component.automaticSaveSubscription).toBeUndefined();
    expect(close.closed).toBeFalse();
  });
});
