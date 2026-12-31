import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { defineCustomElement as defineItem } from '@ionic/core/components/ion-item.js';
import { defineCustomElement as defineLabel } from '@ionic/core/components/ion-label.js';
import { defineCustomElement as defineList } from '@ionic/core/components/ion-list.js';

import { runFramesAtOnce } from '../../test-utils/frames-at-once';
import { RowLinkDirective } from '../row-link.directive';

@Component({
  imports: [RowLinkDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ion-list>
      <ion-item id="scale" [rowLink]="link()" detail="true">
        <ion-label>
          Scale
          <p>Not set up</p>
        </ion-label>
      </ion-item>
      <ion-item
        id="logs"
        [rowLink]="['/home/profile/info/logs']"
        rowLinkFocus="logs.bluetooth"
      >
        <ion-label
          >Log of this device
          <p>Off</p></ion-label
        >
      </ion-item>
    </ion-list>
  `,
})
class HostComponent {
  public readonly link = signal<string | null>('/home/profile/settings/waage');
}

/** Ionic's own items render in the next frame. */
async function rendered(): Promise<void> {
  for (let frame = 0; frame < 3; frame++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

describe('RowLinkDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let navigate: jasmine.Spy;

  function item(id: string): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector(`#${id}`);
  }

  /** The element of the row that screen readers and the keyboard reach. */
  function native(id: string): HTMLElement {
    return item(id).shadowRoot.querySelector('.item-native');
  }

  beforeAll(() => {
    defineList();
    defineItem();
    defineLabel();
  });

  beforeEach(async () => {
    runFramesAtOnce();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    await rendered();
  });

  // TalkBack reads the lines of a link one by one, a button as one.
  it('leaves the row a button named by all its lines, not a link', () => {
    expect(item('scale').hasAttribute('href')).toBeFalse();
    expect(native('scale').tagName).toBe('BUTTON');
    expect(native('scale').getAttribute('role')).toBeNull();
    expect(item('scale').textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Scale Not set up',
    );
  });

  it('opens its page', () => {
    native('scale').click();

    expect(navigate).toHaveBeenCalledOnceWith(
      ['/home/profile/settings/waage'],
      undefined,
    );
  });

  it('opens its page with the setting to focus there', () => {
    native('logs').click();

    expect(navigate).toHaveBeenCalledOnceWith(['/home/profile/info/logs'], {
      queryParams: { focus: 'logs.bluetooth' },
    });
  });

  it('leaves the click to the page without a link, as beside the hub', async () => {
    fixture.componentInstance.link.set(null);
    await fixture.whenStable();

    native('scale').click();

    expect(navigate).not.toHaveBeenCalled();
    expect(native('scale').tagName).toBe('BUTTON');
  });
});
