import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import {
  advance,
  createMockUILog,
  drainMicrotasks,
  pendingTimers,
  useFakeClock,
} from '../../test-utils';
import { UIAlert } from '../uiAlert';
import { UIFileHelper } from '../uiFileHelper';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UIToast } from '../uiToast';

describe('UIHelper while the app starts', () => {
  useFakeClock();

  let helper: UIHelper;
  let uiLog: ReturnType<typeof createMockUILog>;

  beforeEach(() => {
    uiLog = createMockUILog();
    TestBed.configureTestingModule({
      providers: [
        { provide: Platform, useValue: {} },
        { provide: UIFileHelper, useValue: {} },
        { provide: UILog, useValue: uiLog },
        { provide: UIAlert, useValue: {} },
        { provide: UIToast, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIHelper);
  });

  it('lets everyone go on who waited for it, and who asks later', async () => {
    const through: string[] = [];
    void helper.isBeanconqurorAppReady().then(() => through.push('first'));
    void helper.isBeanconqurorAppReady().then(() => through.push('second'));
    await advance(5_000);
    expect(through).toEqual([]);

    helper.setAppReady(1);
    await advance(50);
    expect(through).toEqual(['first', 'second']);

    void helper.isBeanconqurorAppReady().then(() => through.push('later'));
    await drainMicrotasks();
    expect(through).toEqual(['first', 'second', 'later']);
  });

  // A dialog that stays open, or a start that fails, would else push the
  // entries of the start out of the log.
  it('adds nothing to the log and starts no timer while it is waited for', async () => {
    void helper.isBeanconqurorAppReady();
    void helper.isBeanconqurorAppReady();

    await advance(10_000);

    expect(uiLog.logs).toEqual([]);
    expect(pendingTimers()).toEqual([]);
    helper.setAppReady(1);
    await advance(50);
  });
});
