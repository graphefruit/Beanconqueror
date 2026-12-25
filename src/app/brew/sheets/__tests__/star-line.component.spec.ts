import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../test-utils/drawn-part';
import { StarLineComponent } from '../star-line.component';

@Component({
  imports: [StarLineComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-star-line [rating]="rating()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly rating = signal(4);
}

describe('StarLineComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const line = () => page.find('app-star-line');
  /** Up to where it is in brass, over which quiet stars. */
  const ground = () => getComputedStyle(line()).backgroundImage;

  it('is in brass as far as the rating goes, a part of a star as half of it', async () => {
    const shares: string[] = [];
    for (const rating of [0, 0.3, 4, 4.5, 4.7, 5]) {
      page.host.rating.set(rating);
      await page.drawn();
      expect(ground()).toContain('rgb(130, 86, 52) ');
      shares.push(/rgb\(130, 86, 52\) ([\d.]+%)/.exec(ground())[1]);
    }
    expect(shares).toEqual(['0%', '10%', '80%', '90%', '90%', '100%']);
    expect(ground()).toContain('rgb(220, 203, 183)');
  });

  it('has five stars of 14, which grow with the text', async () => {
    const size = () => {
      const { from, to, top, bottom } = page.place(line());
      return [to - from, bottom - top];
    };
    expect(size()).toEqual([70, 14]);
    await page.resize(296, 200);
    expect(size()).toEqual([140, 28]);
  });

  it('begins on the right where one reads from there', async () => {
    expect(getComputedStyle(line()).transform).toBe('none');
    page.host.dir.set('rtl');
    await page.drawn();
    expect(getComputedStyle(line()).transform).toBe(
      'matrix(-1, 0, 0, 1, 0, 0)',
    );
  });

  it('is nothing for a screen reader, which hears the number beside it', () => {
    expect(line().getAttribute('aria-hidden')).toBe('true');
  });
});
