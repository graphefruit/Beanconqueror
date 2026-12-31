import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { StarRatingComponent } from '../star-rating.component';

/** At the end of a line in a card of 334 between its sides, with the tokens of the app. */
@Component({
  imports: [StarRatingComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div
    style="display: flex; justify-content: flex-end"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    <app-star-rating
      brass
      label="Rating"
      [describedBy]="describedBy()"
      [half]="half()"
      [(value)]="value"
      (announce)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(334);
  public readonly describedBy = signal<string | null>(null);
  public readonly half = signal(true);
  public readonly value = signal(0);
  public readonly told: string[] = [];
}

describe('StarRatingComponent on a brew', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function stars(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('button')];
  }

  /** What fills each star. */
  function fills(): (string | undefined)[] {
    return stars().map(
      (star) => star.querySelector<HTMLIonIconElement>('.fill')?.name,
    );
  }

  /** The stars that come in, with the time each waits for its turn. */
  function comingIn(): string[] {
    return stars().flatMap((star, index) => {
      const fill = star.querySelector('.new');
      return fill
        ? [`${index + 1}: ${getComputedStyle(fill).animationDelay}`]
        : [];
    });
  }

  async function render(value?: number): Promise<void> {
    if (value !== undefined) {
      host.value.set(value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function tap(place: number): Promise<void> {
    stars()[place - 1].dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 }),
    );
    await render();
  }

  async function press(key: string): Promise<void> {
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true }),
    );
    await render();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      A11Y: {
        RANGE_VALUE_OF_MAX: '{{value}} of {{max}}',
        STARS_HALF: 'Tap again for half a star.',
      },
      VALUE_NOT_RATED: 'Not rated',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render(3.5);
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  it('draws stars of 26 in brass over a thin edge, to be tapped on 44, the last at the edge of its place', () => {
    const [edge, fill] = stars()[0].querySelectorAll('ion-icon');
    expect(getComputedStyle(edge).color).toBe('rgb(138, 116, 100)');
    expect(getComputedStyle(fill).color).toBe('rgb(130, 86, 52)');
    expect(fill.getBoundingClientRect().width).toBe(26);
    const boxes = stars().map((star) => star.getBoundingClientRect());
    expect(boxes.map(({ width, height }) => [width, height])).toEqual(
      boxes.map(() => [44, 44]),
    );
    expect(boxes[1].left - boxes[0].left).toBe(41);
    const last = stars()[4].querySelector('ion-icon').getBoundingClientRect();
    expect(last.right).toBeCloseTo(
      element().firstElementChild.getBoundingClientRect().right,
      0,
    );
  });

  it('shows half a star, and names the chosen one with it', () => {
    expect(fills()).toEqual(['star', 'star', 'star', 'star-half', undefined]);
    expect(stars().map((star) => star.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
    ]);
    expect(stars().map((star) => star.getAttribute('aria-label'))).toEqual([
      '1 of 5',
      '2 of 5',
      '3 of 5',
      `${(3.5).toLocaleString(navigator.language)} of 5`,
      '5 of 5',
    ]);
    expect(stars().map((star) => star.tabIndex)).toEqual([-1, -1, -1, 0, -1]);
  });

  it('gives a star, half of it and none with one tap after the other, and tells each', async () => {
    await render(0);
    const given: number[] = [];
    for (let count = 0; count < 3; count++) {
      await tap(2);
      given.push(host.value());
    }

    expect(given).toEqual([2, 1.5, 0]);
    expect(host.told).toEqual([
      '2 of 5',
      `${(1.5).toLocaleString(navigator.language)} of 5`,
      'Not rated',
    ]);
  });

  it('gives whole stars only where the steps are whole', async () => {
    host.half.set(false);
    await render(0);
    await tap(2);
    await tap(2);

    expect(host.told).toEqual(['2 of 5', 'Not rated']);
  });

  it('does with a key what it does with a tap', async () => {
    await render(4);
    // Enter and Space click without a pointer.
    stars()[3].click();
    await render();
    expect(host.value()).toBe(3.5);

    stars()[3].click();
    await render();
    expect(host.value()).toBe(0);
  });

  it('goes by half stars with the arrow keys, the focus on the star it reaches', async () => {
    stars()[3].focus();
    await press('ArrowRight');
    expect([host.value(), document.activeElement]).toEqual([4, stars()[3]]);
    await press('ArrowRight');
    expect([host.value(), document.activeElement]).toEqual([4.5, stars()[4]]);
    await press('ArrowLeft');
    await press('ArrowLeft');
    await press('ArrowLeft');
    expect([host.value(), document.activeElement]).toEqual([3, stars()[2]]);
  });

  it('stops at the next star from a rating that was given in finer steps', async () => {
    host.half.set(false);
    for (const [key, next] of [
      ['ArrowRight', 4],
      ['ArrowLeft', 3],
    ] as const) {
      await render(3.5);
      stars()[3].focus();
      await press(key);
      expect([host.value(), document.activeElement])
        .withContext(key)
        .toEqual([next, stars()[next - 1]]);
    }
  });

  it('is reached with Tab also with a rating of an older scale, or with none', async () => {
    for (const value of [7, 0, -1]) {
      await render(value);
      expect(stars().map((star) => star.tabIndex))
        .withContext(`${value}`)
        .toEqual([0, -1, -1, -1, -1]);
    }
  });

  it('lets the new stars come in one after the other, and none that were there', async () => {
    expect(comingIn()).toEqual([]);

    await tap(1);
    expect(comingIn()).toEqual([]);
    await tap(4);
    expect(comingIn()).toEqual(['2: 0s', '3: 0.045s', '4: 0.09s']);

    // From outside, e.g. with "Undo": all at once.
    await render(5);
    expect(comingIn()).toEqual([]);
  });

  it('says how half a star is given, besides what the page says of the rating', async () => {
    const group = element().querySelector('[role=radiogroup]');
    const text = () =>
      group
        .getAttribute('aria-describedby')
        ?.split(' ')
        .map((id) => document.getElementById(id)?.textContent ?? id);
    expect(text()).toEqual(['Tap again for half a star.']);

    host.describedBy.set('suggestion');
    await render();
    expect(text()).toEqual(['suggestion', 'Tap again for half a star.']);

    host.half.set(false);
    host.describedBy.set(null);
    await render();
    expect(group.hasAttribute('aria-describedby')).toBe(false);
  });

  it('stands in one line at twice the text size, on the card of a narrow phone', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(272);
    await render();

    const boxes = stars().map((star) => star.getBoundingClientRect());
    expect(new Set(boxes.map(({ top }) => top)).size).toBe(1);
    expect(boxes[4].right - boxes[0].left).toBeLessThanOrEqual(272 + 18);
    expect(
      stars()[0].querySelector('ion-icon').getBoundingClientRect().width,
    ).toBeGreaterThan(30);
  });

  it('goes from right to left with the language', async () => {
    host.dir.set('rtl');
    await render();

    const [first, second] = stars().map((star) => star.getBoundingClientRect());
    expect(second.left).toBeLessThan(first.left);
    expect(stars()[3].querySelector<HTMLIonIconElement>('.fill').flipRtl).toBe(
      true,
    );
  });
});
