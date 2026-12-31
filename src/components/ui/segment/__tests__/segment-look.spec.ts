import {
  ChangeDetectionStrategy,
  Component,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { SegmentComponent } from '../segment.component';

/** A segment in a card and one on a dark head, with the tokens of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegmentComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../../../theme/bq-tokens.scss'],
  template: `<div [style.width.px]="width()">
    <div id="card" style="background: var(--bq-surface-card)">
      <app-segment label="View" [options]="options()" value="b" />
    </div>
    <div id="head" class="bq-on-head">
      <app-segment label="View" [options]="options()" value="b" />
    </div>
  </div>`,
})
class HostComponent {
  public readonly width = signal(326);
  public readonly options = signal([
    { value: 'a', label: 'Kompakt' },
    { value: 'b', label: 'Standard' },
    { value: 'c', label: 'Ausführlich' },
  ]);
}

const WHITE = 'rgb(255, 255, 255)';
const INK = 'rgb(33, 25, 20)';
const CLEAR = 'rgba(0, 0, 0, 0)';

describe('the look of SegmentComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const root = document.documentElement;
  const all = (place: string, selector: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      `#${place} ${selector}`,
    ),
  ];
  const colours = (part: HTMLElement) => {
    const style = getComputedStyle(part);
    return [style.backgroundColor, style.color];
  };

  async function settle(): Promise<void> {
    await fixture.whenStable();
    for (let frame = 0; frame < 3; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await settle();
  });

  afterEach(() => {
    root.classList.remove('ion-palette-dark');
    root.style.fontSize = '';
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('fills the chosen option, the others in the ink of the text', () => {
    expect(all('card', 'button').map(colours)).toEqual([
      [CLEAR, INK],
      [INK, WHITE],
      [CLEAR, INK],
    ]);
  });

  it('is as wide as its row, its options alike and 44 high', () => {
    const track = all('card', '.track')[0];
    const boxes = all('card', 'button').map((one) =>
      one.getBoundingClientRect(),
    );

    expect(track.getBoundingClientRect().width).toBe(326);
    expect(track.getBoundingClientRect().height).toBe(46);
    for (const box of boxes) {
      expect(box.width).toBeCloseTo(108, 0);
      expect(box.height).toBe(44);
    }
  });

  it('keeps the chosen option filled where the options stand below each other', async () => {
    root.style.fontSize = '200%';
    fixture.componentInstance.width.set(256);
    fixture.detectChanges();
    await settle();
    const [first, chosen] = all('card', 'button');

    expect(chosen.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      first.getBoundingClientRect().bottom,
    );
    expect(colours(chosen)).toEqual([INK, WHITE]);
    expect(chosen.scrollWidth).toBeLessThanOrEqual(chosen.clientWidth);
  });

  it('keeps every option at least 44 wide', async () => {
    fixture.componentInstance.width.set(180);
    fixture.componentInstance.options.set([
      { value: 'a', label: '1' },
      { value: 'b', label: '2' },
      { value: 'c', label: '3' },
      { value: 'd', label: '4' },
      { value: 'e', label: '5' },
    ]);
    fixture.detectChanges();
    await settle();

    for (const option of all('card', 'button')) {
      expect(option.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    }
  });

  for (const dark of [false, true]) {
    it(`has light words on a head, the chosen one dark on white (${dark ? 'dark' : 'light'})`, () => {
      root.classList.toggle('ion-palette-dark', dark);
      const head = getComputedStyle(all('head', '.track')[0].closest('#head'));
      const [other, chosen] = all('head', 'button');

      expect(getComputedStyle(all('head', '.track')[0]).backgroundColor).toBe(
        CLEAR,
      );
      expect(colours(other)).toEqual([CLEAR, WHITE]);
      expect(colours(chosen)).toEqual([WHITE, head.backgroundColor]);
    });
  }
});
