import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StarTextComponent } from '../star-text.component';

describe('StarTextComponent', () => {
  async function show(
    text: string,
  ): Promise<ComponentFixture<StarTextComponent>> {
    const fixture = TestBed.createComponent(StarTextComponent);
    fixture.componentRef.setInput('text', text);
    (fixture.nativeElement as HTMLElement).style.cssText =
      '--bq-brass: rgb(1, 2, 3); color: rgb(4, 5, 6)';
    await fixture.whenStable();
    return fixture;
  }

  it('gives a star within a text its own colour and leaves the words as they are', async () => {
    const host = (await show('best ★ 4.5 at 24')).nativeElement as HTMLElement;
    const star = host.querySelector('.star');

    expect(host.textContent).toBe('best ★ 4.5 at 24');
    expect(star.textContent).toBe('★');
    expect(getComputedStyle(star).color).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(host).color).toBe('rgb(4, 5, 6)');
  });

  it('shows a text without a star as it is', async () => {
    const host = (await show('best 8/10 at 24')).nativeElement as HTMLElement;

    expect(host.textContent).toBe('best 8/10 at 24');
    expect(host.querySelector('.star')).toBeNull();
  });
});
