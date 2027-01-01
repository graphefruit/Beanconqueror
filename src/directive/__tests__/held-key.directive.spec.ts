import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonButton } from '@ionic/angular';

import { HeldKeyDirective } from '../held-key.directive';

@Component({
  selector: 'app-test-held-key',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, HeldKeyDirective],
  template: `<ion-button [appHeldKey]="held()" [attr.aria-busy]="held() || null"
    >Share</ion-button
  >`,
})
class HostComponent {
  public readonly held = signal(false);
}

describe('HeldKeyDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  async function open(held: boolean): Promise<void> {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.held.set(held);
    document.body.append(fixture.nativeElement as HTMLElement);
    await drawn();
  }

  /** Ionic draws the button in its shadow root a frame later. */
  async function drawn(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    );
  }

  async function hold(held: boolean): Promise<void> {
    fixture.componentInstance.held.set(held);
    await drawn();
  }

  const key = () =>
    (fixture.nativeElement as HTMLElement)
      .querySelector('ion-button')
      .shadowRoot.querySelector('button');
  const state = () => [
    key().getAttribute('aria-disabled'),
    key().getAttribute('aria-busy'),
  ];

  afterEach(() => fixture.destroy());

  it('says each time it is held that the key is unavailable, and ends it', async () => {
    await open(false);
    expect(state()).toEqual([null, null]);

    await hold(true);
    expect(state()).toEqual(['true', 'true']);

    await hold(false);
    expect(state()).toEqual([null, null]);

    await hold(true);
    expect(state()).toEqual(['true', 'true']);
  });

  it('says it of a key that is held before Ionic has drawn it', async () => {
    await open(true);
    expect(state()).toEqual(['true', 'true']);

    await hold(false);
    expect(state()).toEqual([null, null]);
  });

  it('leaves the focus on the key', async () => {
    await open(false);
    key().focus();
    await hold(true);

    expect(key().disabled).toBeFalse();
    expect(document.activeElement).toBe(
      (fixture.nativeElement as HTMLElement).querySelector('ion-button'),
    );
  });
});
