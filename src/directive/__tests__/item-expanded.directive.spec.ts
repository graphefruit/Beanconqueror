import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ItemExpandedDirective } from '../item-expanded.directive';

/**
 * Ionic's components do not load in unit tests, so the directive runs on a
 * stand-in element with the button ion-item renders into its shadow root.
 */
@Component({
  imports: [ItemExpandedDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `@if (shown()) {
    <test-item [itemExpanded]="open()" />
  }`,
})
class HostComponent {
  public readonly open = signal(false);
  public readonly shown = signal(true);
}

class TestItem extends HTMLElement {
  public constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<button></button>';
  }
}

describe('ItemExpandedDirective', () => {
  beforeAll(() => {
    if (!customElements.get('test-item')) {
      customElements.define('test-item', TestItem);
    }
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    TestBed.overrideDirective(ItemExpandedDirective, {
      set: { selector: 'test-item[itemExpanded]' },
    });
  });

  function button(element: HTMLElement): HTMLButtonElement {
    return element
      .querySelector('test-item')
      .shadowRoot.querySelector('button');
  }

  /** The directive waits for the element to be defined and rendered. */
  async function settle(fixture: { whenStable: () => Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('says on the button of the item whether it is open', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await settle(fixture);
    const element = fixture.nativeElement as HTMLElement;
    expect(button(element).getAttribute('aria-expanded')).toBe('false');

    fixture.componentInstance.open.set(true);
    await settle(fixture);
    expect(button(element).getAttribute('aria-expanded')).toBe('true');

    fixture.componentInstance.open.set(false);
    await settle(fixture);
    expect(button(element).getAttribute('aria-expanded')).toBe('false');
  });

  it('leaves an item alone that is gone before it was rendered', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const item = (fixture.nativeElement as HTMLElement).querySelector(
      'test-item',
    );
    fixture.componentInstance.shown.set(false);
    await settle(fixture);
    expect(
      item.shadowRoot.querySelector('button').hasAttribute('aria-expanded'),
    ).toBe(false);
  });
});
