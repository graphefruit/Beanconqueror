import { TestBed } from '@angular/core/testing';

import { NEW } from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { AutomaticSave } from '../automatic-save';
import { BrewFormSave } from '../brew-form-save';
import { DeviceKeys } from '../device-keys';
import { KeptDraft } from '../kept-draft';
import { ProfileLink } from '../profile-link';
import { RefractometerReader } from '../refractometer-reader';
import { HeldBrew } from './held-brew';

describe('the brew that was put aside', () => {
  it('is there until it is dropped, and the next one takes its place', () => {
    const brew = new HeldBrew(NEW);
    const draft = TestBed.inject(KeptDraft);
    expect(draft.get()).toBeUndefined();

    draft.keep(brew.state.kept(100));
    draft.keep(brew.state.kept(200));
    expect(draft.get()?.at).toBe(200);

    draft.drop();
    expect(draft.get()).toBeUndefined();
  });
});

describe('what the form cannot do yet', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AutomaticSave,
        BrewFormSave,
        DeviceKeys,
        ProfileLink,
        RefractometerReader,
      ],
    });
  });

  it('does nothing, and says so to whoever waits for it', async () => {
    const saving = TestBed.inject(BrewFormSave);
    const countdown = TestBed.inject(AutomaticSave);

    expect(await saving.save()).toBeFalse();
    expect(saving.isSaving()).toBeFalse();
    countdown.stop();
    expect(countdown.secondsLeft()).toBeUndefined();
    expect(await TestBed.inject(RefractometerReader).read()).toBeUndefined();
    expect(() => {
      TestBed.inject(DeviceKeys).press({
        do: 'device',
        device: 'scale',
        press: 'again',
      });
      TestBed.inject(ProfileLink).open();
    }).not.toThrow();
  });
});
