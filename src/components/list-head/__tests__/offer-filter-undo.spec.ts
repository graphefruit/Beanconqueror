import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { UIToast } from '../../../services/uiToast';
import { offerFilterUndo } from '../offer-filter-undo';

describe('offerFilterUndo', () => {
  /** Whether it restored and said so, for the answers of the message and the save. */
  async function offered(undone: boolean, restored: void | Promise<boolean>) {
    const toast = jasmine.createSpyObj<UIToast>('UIToast', {
      showUndoToast: Promise.resolve(undone),
      announceUndone: undefined,
    });
    const restore = jasmine.createSpy('restore').and.returnValue(restored);
    await offerFilterUndo(toast, TestBed.inject(DestroyRef), restore);
    return [restore.calls.count(), toast.announceUndone.calls.count()];
  }

  it('restores and says so once it is undone', async () => {
    expect(await offered(true, undefined)).toEqual([1, 1]);
    expect(await offered(true, Promise.resolve(true))).toEqual([1, 1]);
  });

  it('says nothing when the filters could not be stored', async () => {
    expect(await offered(true, Promise.resolve(false))).toEqual([1, 0]);
  });

  it('leaves the reset as it is without undo', async () => {
    expect(await offered(false, undefined)).toEqual([0, 0]);
  });
});
