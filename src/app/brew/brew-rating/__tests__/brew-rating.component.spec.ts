import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { BrewRatingComponent } from '../brew-rating.component';

describe('BrewRatingComponent', () => {
  let component: BrewRatingComponent;
  let rate: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let showMessage: jasmine.Spy;

  beforeEach(() => {
    rate = jasmine.createSpy('rate');
    dismiss = jasmine.createSpy('dismiss');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        BrewRatingComponent,
        { provide: BrewCommands, useValue: { rate } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIHelper,
          useValue: {
            cloneData: (value: unknown): unknown =>
              JSON.parse(JSON.stringify(value)),
          },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
    component = TestBed.inject(BrewRatingComponent);
    const brew = new Brew();
    brew.config.uuid = 'brew-1';
    brew.rating = 2;
    component.brew = brew;
    component.ngOnInit();
    component.data.rating = 4;
    component.data.note = 'sweet';
  });

  it('stores the rating and note of the stored brew and closes', async () => {
    rate.and.resolveTo(true);

    await component.save();

    expect(rate).toHaveBeenCalledOnceWith('brew-1', 4, 'sweet');
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stays open with what was entered and tells the user when it was not saved', async () => {
    rate.and.resolveTo(false);

    await component.save();

    expect(dismiss).not.toHaveBeenCalled();
    expect(component.data.rating).toBe(4);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('adds no message of its own when the storage has told the user', async () => {
    rate.and.resolveTo(false);
    spyOn(StorageClass, 'getMessagesShown').and.returnValues(3, 4);

    await component.save();

    expect(dismiss).not.toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
  });
});
