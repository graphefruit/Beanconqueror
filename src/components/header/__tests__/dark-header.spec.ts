import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonHeader, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { HeadSaveComponent } from '../../ui/head-save/head-save.component';
import { HeadLineComponent } from '../head-line.component';
import { HeaderButtonComponent } from '../header-button.component';
import { HeaderComponent } from '../header.component';

/** The head of a brew on a phone, with the tokens and blocks of the app. */
@Component({
  imports: [
    HeaderComponent,
    HeadLineComponent,
    HeaderButtonComponent,
    HeadSaveComponent,
    IonHeader,
  ],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: `<ion-header
    [style.width.px]="width()"
    [style.--bq-head-edge]="edge()"
    [dir]="dir()"
  >
    <app-header
      [titleId]="titleId()"
      [title]="title()"
      [subtitle]="subtitle()"
      [start]="start()"
      [runningName]="runningName()"
      [rolled]="rolled()"
      (runningPressed)="told.push('up')"
    >
      <app-header-button
        header-slot="start"
        icon="close-outline"
        buttonClass=""
        ariaLabel="Close"
      />
      @if (line()) {
        <app-head-line header-line opens (pressed)="told.push('line')">{{
          line()
        }}</app-head-line>
      }
      @if (figures()) {
        <span header-running class="figures">{{ figures() }}</span>
      }
      @if (more()) {
        <app-header-button
          header-slot="end"
          icon="ellipsis-horizontal"
          buttonClass=""
          ariaLabel="More actions"
        />
      }
      @if (saves()) {
        <app-head-save header-slot="end" />
      }
    </app-header>
  </ion-header>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly edge = signal<string | null>(null);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly title = signal('New brew');
  public readonly titleId = signal<string | undefined>('brew-title');
  public readonly subtitle = signal<string | undefined>(undefined);
  public readonly start = signal(false);
  public readonly line = signal('');
  public readonly runningName = signal('');
  public readonly figures = signal('');
  public readonly rolled = signal<boolean | undefined>(undefined);
  public readonly more = signal(true);
  public readonly saves = signal(false);
  public readonly told: string[] = [];
}

describe('HeaderComponent on the dark head of a screen', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function find<E extends HTMLElement = HTMLElement>(selector: string): E {
    return element().querySelector<E>(selector);
  }

  function heading(): HTMLElement {
    return find('h1');
  }

  /** Where a part begins and how wide it is, counted from the start of the line. */
  function place(part: Element): { from: number; top: number; width: number } {
    const bar = find('app-header').getBoundingClientRect();
    const { left, right, top, width } = part.getBoundingClientRect();
    return {
      from: Math.round(
        host.dir() === 'rtl' ? bar.right - right : left - bar.left,
      ),
      top: Math.round(top - bar.top),
      width: Math.round(width),
    };
  }

  /** The words alone, without the room that their element has beside them. */
  function placeOfWords(part: Element): { from: number; width: number } {
    const range = document.createRange();
    range.selectNodeContents(part);
    const bar = find('app-header').getBoundingClientRect();
    const { left, right, width } = range.getBoundingClientRect();
    return {
      from: host.dir() === 'rtl' ? bar.right - right : left - bar.left,
      width,
    };
  }

  function opacity(part: Element): string {
    return getComputedStyle(part).opacity;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    // Ionic draws its parts some frames later.
    while (find(':is(ion-toolbar, ion-buttons, ion-button):not(.hydrated)')) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    for (const motion of element().getAnimations({ subtree: true })) {
      motion.finish();
    }
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideIonicAngular({ mode: 'md' }),
      ],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
  });

  afterEach(() => element().remove());

  it('takes the colours of the head, and its title is the one heading of level 1', () => {
    expect(getComputedStyle(heading()).color).toBe('rgb(255, 255, 255)');
    expect(element().querySelectorAll('h1, [role="heading"]').length).toBe(1);
    expect(heading().textContent.trim()).toBe('New brew');
    expect(find('ion-title')).toBeNull();
  });

  it('lets the page put the focus on its title, out of the way of Tab', () => {
    document.getElementById('brew-title').focus();
    expect(document.activeElement).toBe(heading());
    expect(heading().tabIndex).toBe(-1);
  });

  it('gives its title no id where the page asks for none', async () => {
    host.titleId.set(undefined);
    await render();
    expect(heading().hasAttribute('id')).toBeFalse();
  });

  it('is 52 high, its signs in line with the edge of the page, in targets of 44', () => {
    expect(find('app-header').getBoundingClientRect().height).toBe(52);
    const [close, more] = element().querySelectorAll('ion-button');
    expect(place(close)).toEqual({ from: 6, top: 6, width: 44 });
    expect(place(close.querySelector('ion-icon'))).toEqual({
      from: 16,
      top: 16,
      width: 24,
    });
    expect(place(more)).toEqual({ from: 340, top: 6, width: 44 });
  });

  it('stands in the column that the page gives it, as the form in the middle of a wider screen', async () => {
    host.start.set(true);
    host.width.set(844);
    host.edge.set('calc((100% - 600px) / 2)');
    await render();
    const [close, more] = element().querySelectorAll('ion-button');
    // Its signs reach from 122 to 722.
    expect(place(close).from).toBe(112);
    expect(place(more).from).toBe(688);
    expect(placeOfWords(heading()).from).toBeCloseTo(158, 0);

    // Without one it keeps to the edge of the screen.
    host.edge.set(null);
    await render();
    expect(place(close).from).toBe(6);
    expect(place(more).from).toBe(794);
  });

  it('gives a title that does not fit two lines in its 52, broken between words', async () => {
    host.width.set(270);
    host.title.set('Datenschutz & Verbindungen');
    await render();
    expect(find('app-header').getBoundingClientRect().height).toBe(52);
    expect(heading().getBoundingClientRect().height).toBe(42.5);
    expect(heading().scrollHeight).toBe(43);
    // The second line begins with a whole word.
    const word = document.createRange();
    const text = heading().firstChild;
    word.setStart(text, 'Datenschutz & '.length);
    word.setEnd(text, text.textContent.length);
    expect(word.getClientRects().length).toBe(1);
    const [, more] = element().querySelectorAll('ion-button');
    expect(place(more)).toEqual({ from: 220, top: 6, width: 44 });
  });

  it('ends a title in an ellipsis after its two lines, and has all of it as its text', async () => {
    const long =
      'A method with a very long name of its own that nobody can read or remember';
    host.title.set(long);
    await render();
    expect(find('app-header').getBoundingClientRect().height).toBe(52);
    expect(heading().getBoundingClientRect().height).toBe(42.5);
    expect(heading().scrollHeight).toBeGreaterThan(heading().clientHeight + 1);
    expect(heading().textContent.trim()).toBe(long);
    const [, more] = element().querySelectorAll('ion-button');
    expect(place(more)).toEqual({ from: 340, top: 6, width: 44 });
  });

  it('keeps it to one line where another stands below it', async () => {
    host.subtitle.set('today, 09:41');
    host.title.set('A method with a very long name of its own');
    await render();
    expect(find('app-header').getBoundingClientRect().height).toBe(52);
    expect(heading().getBoundingClientRect().height).toBeLessThan(25);
  });

  it('gives it two lines at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      host.title.set(
        'A method with a very long name of its own nobody can read',
      );
      await render();
      const line = parseFloat(getComputedStyle(heading()).lineHeight);
      expect(Math.round(heading().getBoundingClientRect().height / line)).toBe(
        2,
      );
    } finally {
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('sets the title in the middle, also where one side alone has a button', async () => {
    const middle = () => {
      const { from, width } = placeOfWords(heading());
      return from + width / 2;
    };
    expect(middle()).toBeCloseTo(195, 0);

    host.more.set(false);
    await render();
    expect(middle()).toBeCloseTo(195, 0);
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`begins the title beside the first button where asked (${dir})`, async () => {
      host.dir.set(dir);
      host.start.set(true);
      host.line.set('Filled like today, 07:42');
      await render();

      expect(placeOfWords(heading()).from).toBeCloseTo(52, 0);
      expect(placeOfWords(find('app-head-line button')).from).toBeCloseTo(
        52,
        0,
      );
    });
  }

  it('says more in a quiet line below the title', async () => {
    host.subtitle.set('today, 09:41');
    await render();

    const line = find('.line');
    expect(line.textContent.trim()).toBe('today, 09:41');
    expect(getComputedStyle(line).fontSize).toBe('13px');
    expect(getComputedStyle(heading()).fontSize).toBe('17px');
    expect(place(line).top).toBeGreaterThan(place(heading()).top);
    expect(find('app-header').getBoundingClientRect().height).toBe(52);
  });

  it('has a key of 44 in the line below the title that leads somewhere', async () => {
    host.start.set(true);
    host.line.set('Filled like today, 07:42');
    await render();
    const key = find('app-head-line button');

    // It takes the taps on the title above it, too, which itself does nothing.
    const { left, top } = heading().getBoundingClientRect();
    const bottom = find('app-header').getBoundingClientRect().bottom;
    for (const y of [bottom - 45, bottom - 1]) {
      expect(document.elementFromPoint(left + 8, y))
        .withContext(`${y - top}`)
        .toBe(key);
    }
    key.click();
    expect(host.told).toEqual(['line']);
    expect(key.getAttribute('aria-haspopup')).toBe('dialog');
    expect(key.textContent.replace(/[\s\u2060]+/g, ' ').trim()).toBe(
      'Filled like today, 07:42',
    );
  });

  it('takes none of the target of a button for that key, which reaches into it', async () => {
    host.line.set(
      'Sanremo YOU on · Bookoo Themis connected, and ever so much more',
    );
    await render();
    const [close] = element().querySelectorAll('ion-button');
    const { right, bottom } = close.getBoundingClientRect();

    expect(place(find('.line')).from).toBeLessThan(6 + 44);
    expect(
      close.contains(document.elementFromPoint(right - 1, bottom - 4)),
    ).toBeTrue();
  });

  for (const [ending, blank] of [
    ['', ''],
    [', also where a blank ends the text', ' '],
  ] as const) {
    it(`keeps the arrow of that key beside the last word${ending}`, async () => {
      const line = 'Filled like today, 07:42';
      host.start.set(true);
      host.line.set(line + blank);
      for (let width = 250; width <= 310; width += 4) {
        host.width.set(width);
        await render();

        const last = document.createRange();
        const text = find('app-head-line .text').firstChild;
        last.setStart(text, line.length - 1);
        last.setEnd(text, line.length);
        const letter = last.getBoundingClientRect();
        const arrow = find('app-head-line ion-icon').getBoundingClientRect();
        expect(arrow.left - letter.right)
          .withContext(`${width}`)
          .toBeCloseTo(0.12 * 13, 0);
        // In the middle of the same line.
        const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
        expect(Math.abs(middle(arrow) - middle(letter)))
          .withContext(`${width}`)
          .toBeLessThan(1.5);
      }
    });
  }

  it('puts the name in the place of the title once the head has rolled away', async () => {
    host.runningName.set('Daterra Sweet Collection');
    host.rolled.set(false);
    await render();
    const running = find<HTMLButtonElement>('.running');
    const shown = find('.shown');
    expect([opacity(shown), opacity(running)]).toEqual(['1', '0']);
    expect(getComputedStyle(running).pointerEvents).toBe('none');

    host.rolled.set(true);
    await render();
    expect([opacity(shown), opacity(running)]).toEqual(['0', '1']);
    expect(running.textContent.trim()).toBe('Daterra Sweet Collection');
    expect(place(running).from).toBe(place(shown).from);
    running.click();
    expect(host.told).toEqual(['up']);
  });

  it('takes no room for that name from the title beside Save', async () => {
    host.title.set('Edit the method');
    host.more.set(false);
    host.saves.set(true);
    await render();
    const alone = place(heading());

    host.runningName.set('Daterra Sweet Collection, natural and washed');
    host.rolled.set(false);
    await render();

    expect(place(heading())).toEqual(alone);
    const { left, right } = find('.running .name').getBoundingClientRect();
    const titles = find('.titles').getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(titles.left);
    expect(right).toBeLessThanOrEqual(titles.right);
  });

  it('leaves the title to a screen reader and to Tab when the name stands there', async () => {
    host.runningName.set('Daterra Sweet Collection');
    host.rolled.set(true);
    await render();

    const running = find<HTMLButtonElement>('.running');
    expect(running.getAttribute('aria-hidden')).toBe('true');
    expect(running.tabIndex).toBe(-1);
    expect(heading().closest('[aria-hidden], [hidden], [inert]')).toBeNull();
    expect(getComputedStyle(heading()).visibility).toBe('visible');
  });

  it('shows the title again for the keyboard on a key below it, but not for the focus on itself', async () => {
    host.line.set('Filled like today, 07:42');
    host.runningName.set('Daterra Sweet Collection');
    host.rolled.set(true);
    await render();
    const seen = () => [find('.shown'), find('.running')].map(opacity);

    // As the page does after a reset. The browser takes it for a focus of the keyboard.
    heading().focus();
    await render();
    expect(heading().matches(':focus-visible')).toBeTrue();
    expect(seen()).toEqual(['0', '1']);
    expect(getComputedStyle(find('.running')).pointerEvents).toBe('auto');

    find('app-head-line button').focus();
    await render();
    expect(seen()).toEqual(['1', '0']);
  });

  it('takes more than a name from the page', async () => {
    host.figures.set('18 → 36 g · 14.5');
    host.rolled.set(true);
    await render();

    expect(find('.running .figures').textContent).toBe('18 → 36 g · 14.5');
  });

  it('has no such place where nothing rolls away', () => {
    expect(find('.running')).toBeNull();
  });

  it('goes on above the app of an iPhone, under the status bar', () => {
    const app = document.createElement('ion-app');
    document.body.append(app);
    expect(getComputedStyle(app).boxShadow).toContain('rgb(33, 25, 20)');
    app.remove();
  });

  it('ends in a red line of 2 within its height', () => {
    const line = getComputedStyle(find('ion-header'), '::after');
    expect([line.height, line.bottom, line.backgroundColor]).toEqual([
      '2px',
      '0px',
      'rgb(199, 53, 69)',
    ]);
  });

  for (const sheet of ['bq-sheet', 'modal-sheet']) {
    it(`stays light in a sheet (${sheet})`, () => {
      const modal = document.createElement('ion-modal');
      modal.classList.add(sheet);
      const parent = element().parentElement;
      modal.append(element());
      parent.append(modal);
      // Closed, Ionic draws nothing of what is in it.
      modal.shadowRoot?.replaceChildren(document.createElement('slot'));
      modal.style.display = 'block';

      const head = getComputedStyle(find('ion-header'));
      expect(head.getPropertyValue('--bq-text-primary')).toBe('#211914');
      expect(head.backgroundColor).not.toBe('rgb(33, 25, 20)');
      expect(getComputedStyle(find('ion-header'), '::after').content).toBe(
        'none',
      );
      parent.append(element());
      modal.remove();
    });
  }
});
