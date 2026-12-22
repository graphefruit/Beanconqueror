import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { closeWhenGone } from '../close-when-gone';

@Component({ template: '' })
class PageComponent {
  public readonly entry = signal<string | undefined>(undefined);
  public readonly other = signal(0);
  public left = 0;

  public constructor() {
    closeWhenGone(
      () => this.entry(),
      () => {
        // A leave that reads a signal does not make the check depend on it.
        this.other();
        this.left++;
      },
    );
  }
}

describe('closeWhenGone', () => {
  it('leaves once what was shown is gone, not before it was shown', async () => {
    const fixture = TestBed.createComponent(PageComponent);
    const page = fixture.componentInstance;
    await fixture.whenStable();
    expect(page.left).toBe(0);

    page.entry.set('kiambu');
    await fixture.whenStable();
    page.other.set(1);
    await fixture.whenStable();
    expect(page.left).toBe(0);

    page.entry.set(undefined);
    await fixture.whenStable();
    expect(page.left).toBe(1);
    page.other.set(2);
    await fixture.whenStable();
    expect(page.left).toBe(1);
  });
});
