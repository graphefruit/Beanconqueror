import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { KeepAwake } from '@capacitor-community/keep-awake';
import { KeepAwakeWeb } from '@capacitor-community/keep-awake/dist/esm/web';

import { UIAlert } from '../uiAlert';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UIToast } from '../uiToast';

describe('UIHelper and the screen', () => {
  let helper: UIHelper;
  let isOn: boolean;

  beforeEach(async () => {
    spyOn(KeepAwakeWeb.prototype, 'keepAwake').and.callFake(() => {
      isOn = true;
      return Promise.resolve();
    });
    spyOn(KeepAwakeWeb.prototype, 'allowSleep').and.callFake(() => {
      isOn = false;
      return Promise.resolve();
    });
    // The plugin loads with its first call.
    await KeepAwake.allowSleep();
    TestBed.configureTestingModule({
      providers: [
        { provide: Platform, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UILog, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIToast, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIHelper);
  });

  /** Runs these one after the other; whether the screen stays on then. */
  async function staysOnAfter(...steps: (() => void)[]): Promise<boolean> {
    for (const step of steps) {
      step();
      await KeepAwake.isKeptAwake().catch(() => undefined);
    }
    return isOn;
  }

  const form = {};
  const formAbove = {};

  it('keeps it on until the last one that wants that lets go', async () => {
    expect(
      await staysOnAfter(
        () => helper.deviceKeepAwake(form),
        () => helper.deviceKeepAwake(formAbove),
        () => helper.deviceAllowSleepAgain(formAbove),
      ),
    )
      .withContext('one form is still open')
      .toBeTrue();

    expect(
      await staysOnAfter(() => helper.deviceAllowSleepAgain(form)),
    ).toBeFalse();
  });

  it('leaves it on for the others when somebody lets go twice, or never asked', async () => {
    expect(
      await staysOnAfter(
        () => helper.deviceKeepAwake(form),
        () => helper.deviceAllowSleepAgain(formAbove),
        () => helper.deviceAllowSleepAgain(formAbove),
        () => helper.deviceAllowSleepAgain(),
      ),
    ).toBeTrue();
  });

  it('is one switch for all that do not say who they are', async () => {
    expect(
      await staysOnAfter(
        () => helper.deviceKeepAwake(),
        () => helper.deviceKeepAwake(),
        () => helper.deviceAllowSleepAgain(),
      ),
    ).toBeFalse();
  });

  it('stays on below a form for whoever wanted it without a name', async () => {
    expect(
      await staysOnAfter(
        () => helper.deviceKeepAwake(),
        () => helper.deviceKeepAwake(form),
        () => helper.deviceAllowSleepAgain(form),
      ),
    ).toBeTrue();
  });
});
