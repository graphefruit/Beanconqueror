import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { homeNavItems } from '../../app/home/home-nav';
import { NavRailComponent } from '../../components/nav-rail/nav-rail.component';
import { ChipGroupComponent } from '../../components/ui/chip-group/chip-group.component';
import { MultiChipGroupComponent } from '../../components/ui/multi-chip-group/multi-chip-group.component';
import { contrastRatio } from '../../services/graphHelper/line-contrast';

const COMPLETE = {
  beansExist: true,
  preparationsExist: true,
  millsExist: true,
};

/** What can be chosen, with the styles of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChipGroupComponent, MultiChipGroupComponent, NavRailComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../bq-tokens.scss',
    '../_selection.scss',
    '../../app/app.scss',
    '../_bq-blocks.scss',
  ],
  template: `<app-nav-rail [items]="items" selected="beans" />
    <app-chip-group label="Kind" [options]="kinds" [value]="1" />
    <app-multi-chip-group [chips]="chips" addLabel="Add" />`,
})
class HostComponent {
  protected readonly items = homeNavItems(COMPLETE);
  protected readonly kinds = [
    { value: 1, label: '1' },
    { value: 2, label: '2' },
  ];
  protected readonly chips = [
    { name: 'Nutty', pressed: true },
    { name: 'Berry', pressed: false },
  ];
}

const WHITE = 'rgb(255, 255, 255)';
const INK = 'rgb(33, 25, 20)';
const DARK_CARD = 'rgb(42, 33, 26)';
/** The quiet ink of what is not chosen. */
const QUIET = 'rgb(74, 56, 44)';

describe('a marked text', () => {
  /** Its words and its ground, on a page with the classes `root`. */
  const marked = (root: string[] = [], classes = '') => {
    const box = document.createElement('p');
    box.className = classes;
    document.body.append(box);
    document.documentElement.classList.add(...root);
    const { color, backgroundColor } = getComputedStyle(box, '::selection');
    const marks = [color, backgroundColor];
    document.documentElement.classList.remove(...root);
    box.remove();
    return marks;
  };

  it('has the colours of what is chosen, also in dark mode and on the dark head', () => {
    // Brings the styles along.
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.createComponent(HostComponent);

    expect(marked()).toEqual([WHITE, INK]);
    for (const [words, ground] of [
      marked(['ion-palette-dark', 'md']),
      marked([], 'bq-on-head'),
    ]) {
      expect(contrastRatio(words, ground)).toBeGreaterThan(7);
      expect(contrastRatio(ground, DARK_CARD)).toBeGreaterThan(7);
    }
  });
});

describe('all that is chosen is filled', () => {
  let fixture: ComponentFixture<HostComponent>;

  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const colours = (selector: string) => {
    const style = getComputedStyle(find(selector));
    return [style.backgroundColor, style.color];
  };

  beforeEach(async () => {
    // As Ionic marks the page, which no test before may have started.
    document.documentElement.classList.add('md');
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    await new Promise((done) => requestAnimationFrame(done));
  });

  afterEach(() => {
    document.documentElement.classList.remove('ion-palette-dark');
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('lays a pill of 60 by 32 behind the symbol of the section shown, its word in ink', () => {
    const shown = 'a[aria-current="page"]';
    const pill = find(`${shown} ion-icon`).getBoundingClientRect();

    expect([pill.width, pill.height]).toEqual([60, 32]);
    expect(colours(`${shown} ion-icon`)).toEqual([INK, WHITE]);
    expect(colours(shown)).toEqual(['rgba(0, 0, 0, 0)', INK]);
    expect(getComputedStyle(find(shown)).fontWeight).toBe('600');
    expect(getComputedStyle(find('a:not([aria-current])')).color).toBe(QUIET);
    expect(find(shown).getBoundingClientRect().height).toBeGreaterThanOrEqual(
      56,
    );
  });

  for (const chosen of [
    'app-chip-group [aria-checked="true"]',
    'app-multi-chip-group [aria-pressed="true"]',
  ]) {
    it(`fills ${chosen} and keeps it 44 high and wide`, () => {
      const box = find(chosen).getBoundingClientRect();

      expect(colours(chosen)).toEqual([INK, WHITE]);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);

      document.documentElement.classList.add('ion-palette-dark');
      expect(colours(chosen)).toEqual([WHITE, DARK_CARD]);
    });
  }
});
