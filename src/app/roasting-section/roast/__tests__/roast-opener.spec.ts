import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { IBean } from '../../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { RoastFormComponent } from '../roast-form.component';
import { RoastOpener } from '../roast-opener';

describe('RoastOpener', () => {
  let create: jasmine.Spy;
  let role: string;

  beforeEach(() => {
    role = 'saved';
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ role }),
      }),
    );
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
  });

  it('records a roast of a green bean in the roast mask', async () => {
    const saved = await TestBed.inject(RoastOpener).record({
      config: { uuid: 'green' },
    } as IGreenBean);

    expect(saved).toBeTrue();
    expect(create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        component: RoastFormComponent,
        componentProps: { greenBeanUuid: 'green' },
      }),
    );
  });

  it('edits the roast of a roasted bean and says when it was closed unsaved', async () => {
    role = 'closed';
    const saved = await TestBed.inject(RoastOpener).edit({
      config: { uuid: 'roasted' },
    } as IBean);

    expect(saved).toBeFalse();
    expect(create).toHaveBeenCalledWith(
      jasmine.objectContaining({ componentProps: { beanUuid: 'roasted' } }),
    );
  });
});
