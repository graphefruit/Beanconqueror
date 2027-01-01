import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { REDUCE_MOTION_ATTRIBUTE } from '../../../../services/a11y/reduced-motion.service';
import { RestBarComponent } from '../rest-bar.component';

/** 200 between the three gaps of 3, so a quarter is 50; with the tokens of the app. */
@Component({
  imports: [RestBarComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 209px" [dir]="dir()">
    <app-rest-bar
      [value]="value()"
      [waiting]="waiting()"
      [large]="large()"
      [whole]="whole()"
      [parts]="pieces()"
      [tone]="tone()"
      [after]="after()"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly value = signal<number | undefined>(undefined);
  public readonly waiting = signal(false);
  public readonly large = signal(false);
  public readonly whole = signal(false);
  public readonly pieces = signal<readonly number[] | undefined>(undefined);
  public readonly tone = signal<'plain' | 'low' | 'frozen'>('plain');
  public readonly after = signal<number | undefined>(undefined);
}

describe('RestBarComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function bar(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('app-rest-bar');
  }

  function parts(): HTMLElement[] {
    return [...bar().querySelectorAll<HTMLElement>('.part')];
  }

  /** How wide each part is filled, from the start of the line. */
  function filled(): number[] {
    return parts().map((part) =>
      Math.round(part.querySelector('i').getBoundingClientRect().width),
    );
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    finishTransitions();
  }

  /** A bar moves to its next value; what counts is where it arrives. */
  function finishTransitions(): void {
    for (const motion of bar().getAnimations({ subtree: true })) {
      if (motion instanceof CSSTransition) {
        motion.finish();
      }
    }
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  // [share, how far each of the four parts of 50 is filled]
  const cases: [number | undefined, number[], string][] = [
    [undefined, [0, 0, 0, 0], 'without a value'],
    [0, [0, 0, 0, 0], 'at 0'],
    [0.1, [20, 0, 0, 0], 'at a tenth'],
    [0.25, [50, 0, 0, 0], 'at a quarter'],
    [0.6, [50, 50, 20, 0], 'within a part'],
    [1, [50, 50, 50, 50], 'at 1'],
    [1.3, [50, 50, 50, 50], 'over 1'],
    [-0.2, [0, 0, 0, 0], 'below 0'],
  ];
  for (const [value, widths, name] of cases) {
    it(`is filled ${widths.join(', ')} of 50 in its four parts ${name}`, async () => {
      host.value.set(value);
      await render();

      expect(filled()).toEqual(widths);
    });
  }

  describe('with what is left afterwards', () => {
    type Piece = [from: number, to: number] | null;
    /** Where the hatched piece of each part begins and ends, of 50. */
    const going = () =>
      parts().map((part): Piece => {
        const piece = part.querySelector('.going')?.getBoundingClientRect();
        const { left } = part.getBoundingClientRect();
        return piece && piece.width > 0.01
          ? [Math.round(piece.left - left), Math.round(piece.right - left)]
          : null;
      });
    const NONE: Piece[] = [null, null, null, null];
    const ALL: Piece[] = [[0, 50], [0, 50], [0, 20], null];
    const cases: [number | undefined, Piece[], string][] = [
      [0.35, [null, [20, 50], [0, 20], null], 'the piece that goes'],
      [0, ALL, 'all of it at 0'],
      [-0.5, ALL, 'all of it below 0'],
      [0.6, NONE, 'nothing where as much is left'],
      [0.9, NONE, 'nothing where more is left'],
      [undefined, NONE, 'nothing without it'],
    ];
    for (const [after, pieces, name] of cases) {
      it(`hatches ${name}`, async () => {
        host.value.set(0.6);
        host.after.set(after);
        await render();

        expect(going()).toEqual(pieces);
        expect(filled()).toEqual([50, 50, 20, 0]);
      });
    }
  });

  it('is one whole piece for each share given, as wide as it, 6 apart', async () => {
    host.pieces.set([60, 60, 30, 0]);
    await render();

    // 209 less two gaps.
    expect(filled()).toEqual([79, 79, 39]);
    const [first, second] = parts().map((part) => part.getBoundingClientRect());
    expect(second.left - first.right).toBeCloseTo(6, 1);
  });

  it('is one piece where its share is compared with others', async () => {
    host.whole.set(true);
    for (const [share, width] of [
      [0, 0],
      [0.25, 52],
      [1, 209],
    ]) {
      host.value.set(share);
      await render();
      expect(filled()).withContext(`${share}`).toEqual([width]);
    }
  });

  it('ends round whatever its share, as its track does', async () => {
    host.whole.set(true);
    for (const share of [0.1, 0.5, 1]) {
      host.value.set(share);
      await render();
      const [across, down] = getComputedStyle(
        bar().querySelector('i'),
      ).borderEndEndRadius.split(' ');
      // One radius stands for both where they are alike.
      expect(parseFloat(across) * share).toBeCloseTo(4, 1);
      expect(parseFloat(down ?? across)).toBe(4);
    }
  });

  it('has its colour from its tone', async () => {
    const colours: string[] = [];
    for (const tone of ['plain', 'low', 'frozen'] as const) {
      host.tone.set(tone);
      await render();
      colours.push(getComputedStyle(bar().querySelector('i')).backgroundColor);
    }

    expect(colours).toEqual([
      'rgb(130, 86, 52)',
      'rgb(199, 53, 69)',
      'rgb(47, 96, 120)',
    ]);
  });

  it('fills from the start of the line, also from right to left', async () => {
    host.value.set(0.3);
    await render();
    const ends = () => {
      const whole = bar().getBoundingClientRect();
      const [first, second] = parts().map((part) =>
        part.querySelector('i').getBoundingClientRect(),
      );
      return {
        fromLeft: [first.left - whole.left, second.left - whole.left],
        fromRight: [whole.right - first.right, whole.right - second.right],
      };
    };
    expect(ends().fromLeft.map(Math.round)).toEqual([0, 53]);

    host.dir.set('rtl');
    await render();
    expect(ends().fromRight.map(Math.round)).toEqual([0, 53]);
  });

  it('takes a share that is written to it, without a render of the view', () => {
    bar().style.setProperty('--bq-rest', '0.5');
    finishTransitions();
    expect(filled()).toEqual([50, 50, 0, 0]);

    bar().style.setProperty('--bq-rest', '1.02');
    finishTransitions();
    expect(filled()).toEqual([50, 50, 50, 50]);
  });

  it('moves from one share to the next by transform alone', () => {
    const { transitionProperty, transitionDuration, transitionTimingFunction } =
      getComputedStyle(bar().querySelector('i'));

    expect(transitionProperty).toBe('transform');
    expect(transitionDuration).toBe('0.12s');
    expect(transitionTimingFunction).toBe('linear');
  });

  it('is 8 high, large 10, with gaps of 3 that show what lies behind it', async () => {
    expect(bar().getBoundingClientRect().height).toBe(8);
    const [first, second] = parts().map((part) => part.getBoundingClientRect());
    expect(second.left - first.right).toBeCloseTo(3, 1);
    expect(getComputedStyle(bar()).backgroundColor).toBe('rgba(0, 0, 0, 0)');

    host.large.set(true);
    await render();
    expect(bar().getBoundingClientRect().height).toBe(10);
  });

  it('is only seen: what it shows stands beside it in words', () => {
    expect(bar().getAttribute('aria-hidden')).toBe('true');
    expect(bar().textContent.trim()).toBe('');
  });

  describe('while something is waited for', () => {
    /** Where the running piece stands in each part: 0 fills it, 100 or more is outside of it. */
    function running(): number[] {
      return parts().map((part) => {
        const { transform } = getComputedStyle(part, '::after');
        return Math.round(new DOMMatrix(transform).e);
      });
    }

    beforeEach(async () => {
      host.value.set(0.6);
      host.waiting.set(true);
      await render();
    });

    it('lets one part run through it, over and over, and shows no share', () => {
      const runs = bar()
        .getAnimations({ subtree: true })
        .filter((motion) => motion instanceof CSSAnimation);
      expect(runs.length).toBe(4);
      const timing = runs[0].effect.getComputedTiming();
      expect(timing.duration).toBe(1900);
      expect(timing.iterations).toBe(Infinity);
      for (const run of runs) {
        run.pause();
        run.currentTime = 0;
      }
      expect(running()).toEqual([-50, -100, -150, -200]);
      runs.forEach((run) => (run.currentTime = 950));
      // Halfway: in the middle of the second part and the third.
      expect(running()).toEqual([75, 25, -25, -75]);
      for (const part of parts()) {
        expect(getComputedStyle(part.querySelector('i')).visibility).toBe(
          'hidden',
        );
      }
    });

    describe('where less motion is asked for', () => {
      const root = document.documentElement;

      beforeEach(() => root.setAttribute(REDUCE_MOTION_ATTRIBUTE, 'true'));
      afterEach(() => root.removeAttribute(REDUCE_MOTION_ATTRIBUTE));

      it('is not seen, as a bar at rest would look like a share, and keeps its room', () => {
        expect(getComputedStyle(bar()).visibility).toBe('hidden');
        for (const part of parts()) {
          expect(getComputedStyle(part).visibility).toBe('hidden');
          expect(getComputedStyle(part, '::after').visibility).toBe('hidden');
        }
        expect(bar().getBoundingClientRect().height).toBe(8);
      });

      it('is seen with a share as ever', async () => {
        host.waiting.set(false);
        await render();

        expect(getComputedStyle(bar()).visibility).toBe('visible');
        expect(filled()).toEqual([50, 50, 20, 0]);
      });
    });

    it('shows its share again afterwards', async () => {
      host.waiting.set(false);
      await render();

      expect(filled()).toEqual([50, 50, 20, 0]);
      expect(bar().getAnimations({ subtree: true })).toEqual([]);
    });
  });
});
