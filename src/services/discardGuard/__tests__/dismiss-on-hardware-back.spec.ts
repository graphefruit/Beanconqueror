import { DestroyRef } from '@angular/core';

import { Platform } from '@ionic/angular';

import { Subscription } from 'rxjs';

import { dismissOnHardwareBack } from '../dismiss-on-hardware-back';

describe('dismissOnHardwareBack', () => {
  let subscription: Subscription;
  let subscribeWithPriority: jasmine.Spy;
  let onDestroy: () => void;
  let destroyRef: DestroyRef;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    subscription = new Subscription();
    subscribeWithPriority = jasmine
      .createSpy('subscribeWithPriority')
      .and.returnValue(subscription);
    onDestroy = undefined;
    destroyRef = {
      onDestroy: (callback: () => void) => {
        onDestroy = callback;
        return () => undefined;
      },
    } as DestroyRef;
    dismiss = jasmine.createSpy('dismiss');
  });

  function platform(): Platform {
    return { backButton: { subscribeWithPriority } } as unknown as Platform;
  }

  it('closes the view on back above every other handler', () => {
    dismissOnHardwareBack(platform(), destroyRef, dismiss);

    expect(subscribeWithPriority).toHaveBeenCalledOnceWith(9999, dismiss);
  });

  it('lets go of back when the view goes', () => {
    dismissOnHardwareBack(platform(), destroyRef, dismiss);
    onDestroy();

    expect(subscription.closed).toBeTrue();
  });

  it('lets go of back when the view closes itself', () => {
    const release = dismissOnHardwareBack(platform(), destroyRef, dismiss);
    release();

    expect(subscription.closed).toBeTrue();
  });

  it('does not throw without a back button', () => {
    const release = dismissOnHardwareBack({} as Platform, destroyRef, dismiss);

    expect(() => release()).not.toThrow();
    expect(() => onDestroy()).not.toThrow();
  });
});
