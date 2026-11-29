import { StorageClass } from '../../classes/storageClass';
import { storedOrReported } from '../../classes/storedOrReported';
import type { UIAlert } from '../../services/uiAlert';

describe('storedOrReported', () => {
  let uiAlert: jasmine.SpyObj<Pick<UIAlert, 'showMessage'>>;

  beforeEach(() => {
    uiAlert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    uiAlert.showMessage.and.resolveTo();
  });

  for (const stored of [true, { entry: {}, saved: true }]) {
    it(`resolves true without a message for ${JSON.stringify(stored)}`, async () => {
      expect(
        await storedOrReported(uiAlert, () => Promise.resolve(stored)),
      ).toBeTrue();
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
    });
  }

  for (const unsaved of [false, { entry: {}, saved: false }]) {
    it(`shows its message for ${JSON.stringify(unsaved)} when the collection stayed silent`, async () => {
      expect(
        await storedOrReported(uiAlert, () => Promise.resolve(unsaved)),
      ).toBeFalse();
      expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });
  }

  it('shows no second message when the collection reported the failure', async () => {
    let shown = 0;
    spyOn(StorageClass, 'getMessagesShown').and.callFake(() => shown);

    const saved = await storedOrReported(uiAlert, () => {
      shown++;
      return Promise.resolve(false);
    });

    expect(saved).toBeFalse();
    expect(uiAlert.showMessage).not.toHaveBeenCalled();
  });
});
