import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { MillDetailComponent } from '../../app/mill/mill-detail/mill-detail.component';
import { MillFormComponent } from '../../app/mill/mill-form/mill-form.component';
import { IMill } from '../../interfaces/mill/iMill';
import { UIMillHelper } from '../uiMillHelper';

describe('UIMillHelper', () => {
  let create: jasmine.Spy;
  const mill = { name: 'C40' } as IMill;

  beforeEach(() => {
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
  });

  it('opens the one grinder form for a new grinder and for editing', async () => {
    const helper = TestBed.inject(UIMillHelper);
    await helper.addMill(true);
    await helper.editMill(mill);
    expect(create.calls.allArgs()).toEqual([
      [
        {
          component: MillFormComponent,
          id: MillFormComponent.COMPONENT_ID,
          componentProps: { hideToastMessage: true },
        },
      ],
      [
        {
          component: MillFormComponent,
          id: MillFormComponent.COMPONENT_ID,
          componentProps: { mill },
        },
      ],
    ]);
  });

  it('opens the details of a grinder', async () => {
    await TestBed.inject(UIMillHelper).detailMill(mill);
    expect(create).toHaveBeenCalledOnceWith({
      component: MillDetailComponent,
      id: MillDetailComponent.COMPONENT_ID,
      componentProps: { mill },
    });
  });
});
