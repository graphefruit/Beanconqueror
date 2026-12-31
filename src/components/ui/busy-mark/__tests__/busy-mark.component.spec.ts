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
  public readonly size = signal<'text' | 'row' | 'large'>('row');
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
    size: 'text' | 'row' | 'large',
  ): Promise<HTMLElement> {
    fixture.componentInstance.look.set(look);
    fixture.componentInstance.size.set(size);
    fixture.detectChanges();
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector(
      'app-busy-mark',
    );
  }

  const widths: ['bean' | 'logo', 'text' | 'row' | 'large', number][] = [
    ['bean', 'text', 18],
    ['bean', 'row', 22],
    ['bean', 'large', 40],
    ['logo', 'row', 48],
    ['logo', 'large', 84],
  ];
  for (const [look, size, width] of widths) {
    it(`shows the ${look} ${width} wide and high in the size "${size}"`, async () => {
      const mark = await show(look, size);

      expect(mark.offsetWidth).toBe(width);
      expect(mark.offsetHeight).toBe(width);
    });
  }

  it('is only seen: a word beside it says what is waited for', async () => {
    expect((await show('bean', 'row')).getAttribute('aria-hidden')).toBe(
      'true',
    );
    const mark = await show('logo', 'large');
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(mark.querySelector('img').getAttribute('alt')).toBe('');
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
