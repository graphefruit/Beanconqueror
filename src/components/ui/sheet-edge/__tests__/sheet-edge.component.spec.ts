import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonContent } from '@ionic/angular';

import { SheetEdgeComponent } from '../sheet-edge.component';

@Component({
  imports: [IonContent, SheetEdgeComponent],
  template: `
    <ion-content [style]="'flex: 1; --padding-top: ' + padding() + 'px'">
      <app-sheet-edge />
      <p style="height: 400px; margin: 0">Kiambu AA</p>
    </ion-content>
  `,
})
class HostComponent {
  public readonly padding = signal(0);
}

describe('SheetEdgeComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let scroller: HTMLElement;

  const page = () => fixture.nativeElement as HTMLElement;
  const edge = () => page().querySelector('app-sheet-edge span');
  /** What an observer tells comes with real frames. */
  const frames = async (count: number, isDone = () => false) => {
    for (let i = 0; i < count && !isDone(); i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
    }
  };
  const isLined = async (wanted: boolean) => {
    const isSo = () => edge().classList.contains('more') === wanted;
    await frames(60, isSo);
    return isSo();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    page().style.cssText =
      'position: fixed; inset: 0; display: flex; flex-direction: column; height: 100px';
    document.body.append(page());
    await fixture.whenStable();
    scroller = await page().querySelector('ion-content').getScrollElement();
  });

  afterEach(() => page().remove());

  for (const padding of [0, 8]) {
    it(`has a line at the edge only while something lies above, ${padding} from it at first`, async () => {
      fixture.componentInstance.padding.set(padding);
      await fixture.whenStable();

      scroller.scrollTop = 60;
      expect(await isLined(true))
        .withContext('scrolled')
        .toBeTrue();
      const line = getComputedStyle(edge(), '::before');
      expect(
        edge().getBoundingClientRect().top + parseFloat(line.top),
      ).toBeCloseTo(scroller.getBoundingClientRect().top, 1);

      scroller.scrollTop = 0;
      expect(await isLined(false))
        .withContext('at the beginning')
        .toBeTrue();
    });
  }

  it('has none at the beginning while the sheet still comes in', async () => {
    page().style.transform = 'translateY(200vh)';
    await frames(6);

    expect(edge().classList).not.toContain('more');
  });

  it('takes no room, so nothing moves', () => {
    expect(page().querySelector('p').getBoundingClientRect().top).toBe(
      scroller.getBoundingClientRect().top,
    );
  });
});
