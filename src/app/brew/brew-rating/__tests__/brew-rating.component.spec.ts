import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { StorageClass } from '../../../../classes/storageClass';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewRatingComponent } from '../brew-rating.component';

describe('BrewRatingComponent', () => {
  let component: BrewRatingComponent;
  let rate: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let element: HTMLElement;
  const settings = signal(new Settings());

  beforeEach(async () => {
    settings.set(new Settings());
    rate = jasmine.createSpy('rate');
    dismiss = jasmine.createSpy('dismiss');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [BrewRatingComponent],
      providers: [
        provideTranslateService(),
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
          provide: SettingsStore,
          useValue: { settings },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const fixture = TestBed.createComponent(BrewRatingComponent);
    const brew = new Brew();
    brew.config.uuid = 'brew-1';
    brew.rating = 2;
    fixture.componentRef.setInput('brew', brew);
    await fixture.whenStable();
    component = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    expect(component.data.rating).toBe(2);
    component.data.rating = 4;
    component.data.note = 'sweet';
  });

  it('has a heading that names the sheet', () => {
    expect(element.querySelector('h1')?.textContent.trim()).toBe('Rate brew');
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

  it('shows the rating on the pin with at most two decimals', () => {
    expect(component.pinFormatter(3.456)).toBe('3.46');
    expect(component.pinFormatter(4)).toBe('4');
    expect(component.pinFormatter(Number.NaN)).toBe('0');
  });

  it('moves the stars with the slider when they are shown', () => {
    expect(component.brewStars).toBeDefined();
    const setRating = spyOn(component.brewStars, 'setRating');

    component.changedRating();

    expect(setRating).toHaveBeenCalledOnceWith(4);
  });

  it('has no stars to move on its own rating scale', async () => {
    settings.set(Object.assign(new Settings(), { brew_rating: 10 }));
    const fixture = TestBed.createComponent(BrewRatingComponent);
    await fixture.whenStable();

    expect(fixture.componentInstance.brewStars).toBeUndefined();
    expect(() => fixture.componentInstance.changedRating()).not.toThrow();
    // Without a brew the sheet starts from an empty one.
    expect(fixture.componentInstance.data.rating).toBe(new Brew().rating);
  });
});
