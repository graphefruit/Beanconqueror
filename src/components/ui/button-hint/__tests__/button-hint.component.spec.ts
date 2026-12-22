import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ButtonHintComponent } from '../button-hint.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonHintComponent],
  template: `
    <button id="hinted.button" type="button">Go</button>
    @if (shown()) {
      <app-button-hint button="hinted.button" [text]="text()" />
    }
    <button id="outside" type="button">Elsewhere</button>
    <section>
      <app-button-hint button="outside" text="Not beside it." />
    </section>
  `,
})
class HostComponent {
  public readonly shown = signal(true);
  public readonly text = signal('Nothing is lost.');
}

describe('ButtonHintComponent', () => {
  async function render() {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host: fixture.componentInstance,
      button: element.querySelector('button'),
      hint: () => element.querySelector('app-button-hint'),
    };
  }

  it('shows the sentence, hidden from screen readers, and gives it to its button', async () => {
    const { button, hint } = await render();

    expect(hint()?.textContent?.trim()).toBe('Nothing is lost.');
    expect(hint()?.getAttribute('aria-hidden')).toBe('true');
    expect(button?.getAttribute('aria-description')).toBe('Nothing is lost.');
  });

  it('finds its button by an id with dots, and only beside itself', async () => {
    const { button } = await render();

    expect(button?.id).toBe('hinted.button');
    expect(button?.getAttribute('aria-description')).toBe('Nothing is lost.');
    expect(
      document.getElementById('outside')?.hasAttribute('aria-description'),
    ).toBeFalse();
  });

  it('follows a changed sentence and takes it from the button when it goes', async () => {
    const { fixture, host, button } = await render();

    host.text.set('Everything stays.');
    await fixture.whenStable();
    expect(button?.getAttribute('aria-description')).toBe('Everything stays.');

    host.shown.set(false);
    await fixture.whenStable();
    expect(button?.hasAttribute('aria-description')).toBeFalse();
  });
});
