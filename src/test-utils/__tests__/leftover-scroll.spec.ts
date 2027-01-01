import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonContent } from '@ionic/angular';

import {
  discardPendingTimers,
  installFakeClock,
  pendingTimers,
  uninstallFakeClock,
} from '../fake-clock';
import { muteScrollOnceRemoved } from '../leftover-scroll';

@Component({
  imports: [IonContent],
  template: `<div style="position: relative; height: 200px">
    <ion-content [scrollEvents]="true"
      ><p style="height: 2000px">Long</p></ion-content
    >
  </div>`,
})
class PageComponent {}

describe('muteScrollOnceRemoved', () => {
  const nextFrame = () =>
    new Promise((resolve) => requestAnimationFrame(resolve));

  it('leaves no timer to the next test when a page goes right after it was scrolled', async () => {
    const fixture = TestBed.createComponent(PageComponent);
    await fixture.whenStable();
    const content = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-content',
    );
    const scroller = await content.getScrollElement();
    await nextFrame();

    scroller.scrollTop = 300;
    expect(scroller.scrollTop).toBe(300);
    muteScrollOnceRemoved();
    fixture.destroy();
    content.remove();
    installFakeClock();
    await nextFrame();
    await nextFrame();
    const left = pendingTimers();
    discardPendingTimers();
    uninstallFakeClock();

    expect(left).toEqual([]);
  });
});
