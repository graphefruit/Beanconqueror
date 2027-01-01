import {
  Component,
  provideZonelessChangeDetection,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BusyMarkComponent } from '../busy-mark.component';

@Component({
  imports: [BusyMarkComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<app-busy-mark [look]="look()" [size]="size()" />`,
})
class HostComponent {
  public readonly look = signal<'bean' | 'logo'>('bean');
  public readonly size = signal<'text' | 'row' | 'head' | 'large'>('row');
}

describe('BusyMarkComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  async function show(
    look: 'bean' | 'logo',
    size: 'text' | 'row' | 'head' | 'large',
  ): Promise<HTMLElement> {
    fixture.componentInstance.look.set(look);
    fixture.componentInstance.size.set(size);
    fixture.detectChanges();
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector(
      'app-busy-mark',
    );
  }

  const widths: ['bean' | 'logo', 'text' | 'row' | 'head' | 'large', number][] =
    [
      ['bean', 'text', 18],
      ['bean', 'row', 22],
      ['bean', 'large', 40],
      ['logo', 'row', 48],
      ['logo', 'head', 76],
      ['logo', 'large', 84],
    ];
  for (const [look, size, width] of widths) {
    it(`shows the ${look} ${width} wide and high in the size "${size}"`, async () => {
      const mark = await show(look, size);

      expect(mark.offsetWidth).toBe(width);
      expect(mark.offsetHeight).toBe(width);
    });
  }

  it('has no class, as a page with a class of that name would change how it looks', async () => {
    for (const [look, size] of widths) {
      expect((await show(look, size)).className).toBe('');
    }
  });

  it('is only seen: a word beside it says what is waited for', async () => {
    expect((await show('bean', 'row')).getAttribute('aria-hidden')).toBe(
      'true',
    );
    const mark = await show('logo', 'large');
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(mark.querySelector('img').getAttribute('alt')).toBe('');
  });

  /** How much of its picture covers a point, from 0 to 1 of its width and height. */
  async function cover(
    mark: HTMLElement,
  ): Promise<(...at: number[]) => number> {
    const picture = mark.querySelector('img');
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const paper = canvas.getContext('2d');
    paper.drawImage(picture, 0, 0, 100, 100);
    return (x, y) => paper.getImageData(x * 100, y * 100, 1, 1).data[3] / 255;
  }

  it('shows the beans alone on the tile, as wide as their picture', async () => {
    const mark = await show('logo', 'row');
    const at = await cover(mark);

    expect(mark.querySelector('img').getBoundingClientRect().width).toBeCloseTo(
      36.5,
      1,
    );
    // The edges of the beans, and above them where the disc would be.
    expect(at(0.02, 0.42)).toBe(1);
    expect(at(0.97, 0.42)).toBe(1);
    expect(at(0.5, 0.03)).toBe(0);
  });

  it('shows the large logo with its disc', async () => {
    const at = await cover(await show('logo', 'large'));

    expect(at(0.5, 0.03)).toBe(1);
    expect(at(0.02, 0.02)).toBe(0);
  });

  it('turns the bean once in 2.4 s, over and over, by transform alone', async () => {
    const [turn, ...others] = (await show('bean', 'row')).getAnimations({
      subtree: true,
    });

    expect(others).toEqual([]);
    expect(turn.effect.getComputedTiming().duration).toBe(2400);
    expect(turn.effect.getComputedTiming().iterations).toBe(Infinity);
    expect(
      Object.keys((turn.effect as KeyframeEffect).getKeyframes()[1]).filter(
        (name) =>
          !['offset', 'computedOffset', 'easing', 'composite'].includes(name),
      ),
    ).toEqual(['transform']);
  });

  it('sways the large logo and keeps that of a card still', async () => {
    const [sway] = (await show('logo', 'large')).getAnimations({
      subtree: true,
    });
    expect(sway.effect.getComputedTiming().duration).toBe(3600);

    expect(
      (await show('logo', 'row')).getAnimations({ subtree: true }),
    ).toEqual([]);
  });
});
