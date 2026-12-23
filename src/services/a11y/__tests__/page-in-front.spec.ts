import { Component, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OverlayStackA11yService } from '../overlay-stack-a11y.service';
import { pageInFront } from '../page-in-front';

@Component({ template: '' })
class PartComponent {
  public readonly told: boolean[] = [];

  public constructor() {
    pageInFront()
      .pipe(takeUntilDestroyed())
      .subscribe((inFront) => this.told.push(inFront));
  }
}

describe('pageInFront', () => {
  let fixture: ComponentFixture<PartComponent>;
  let pageCovered: WritableSignal<boolean>;
  /** The page with the tabs, and the pages in the outlet of the tabs. */
  let tabs: HTMLElement;
  let page: HTMLElement;
  let otherPage: HTMLElement;

  beforeEach(async () => {
    pageCovered = signal(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: OverlayStackA11yService, useValue: { pageCovered } },
      ],
    });
    fixture = TestBed.createComponent(PartComponent);
    const outlet = document.createElement('ion-router-outlet');
    const outletOfTabs = document.createElement('ion-router-outlet');
    tabs = document.createElement('section');
    page = document.createElement('section');
    otherPage = document.createElement('section');
    document.body.append(outlet);
    outlet.append(tabs);
    tabs.append(outletOfTabs);
    outletOfTabs.append(page, otherPage);
    page.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  });

  afterEach(() => tabs.parentElement?.remove());

  const told = () => fixture.componentInstance.told;
  /** Ionic tells only the page itself: its events do not bubble. */
  const tell = (which: HTMLElement, ...events: string[]) =>
    events.forEach((event) => which.dispatchEvent(new CustomEvent(event)));

  it('tells a page that leaves and comes back, once each', () => {
    expect(told()).toEqual([true]);

    tell(page, 'ionViewWillLeave', 'ionViewDidLeave', 'ionViewDidLeave');
    expect(told()).toEqual([true, false]);

    tell(page, 'ionViewWillEnter', 'ionViewDidEnter');
    expect(told()).toEqual([true, false, true]);
  });

  it('stays in front when a swipe back is let go of', () => {
    tell(page, 'ionViewWillLeave');
    tell(otherPage, 'ionViewWillEnter');

    expect(told()).toEqual([true]);
  });

  it('takes no notice of other pages', () => {
    tell(otherPage, 'ionViewDidLeave');
    // Ionic tells the page in the tabs as well when it leaves with them.
    tell(tabs, 'ionViewDidLeave');
    expect(told()).toEqual([true]);

    tell(page, 'ionViewDidLeave');
    // Another tab is chosen by the time the tabs are back.
    tell(tabs, 'ionViewDidEnter');
    tell(otherPage, 'ionViewDidEnter');
    expect(told()).toEqual([true, false]);
  });

  it('counts a page as not in front while the phone is locked or shows another app', () => {
    const hidden = spyOnProperty(document, 'hidden').and.returnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(told()).toEqual([true, false]);

    hidden.and.returnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(told()).toEqual([true, false, true]);
  });

  it('counts a page under a dialog as not in front', async () => {
    pageCovered.set(true);
    await fixture.whenStable();
    expect(told()).toEqual([true, false]);

    pageCovered.set(false);
    await fixture.whenStable();
    expect(told()).toEqual([true, false, true]);

    // Closing a dialog brings no page back that is in another tab.
    tell(page, 'ionViewDidLeave');
    pageCovered.set(true);
    await fixture.whenStable();
    pageCovered.set(false);
    await fixture.whenStable();
    expect(told()).toEqual([true, false, true, false]);
  });
});
