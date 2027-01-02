import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { LongPressDirective } from '../../../../directive/long-press.directive';
import { ListRowComponent, SublineGroup } from '../list-row.component';
import { clearSublineWidthCache } from '../subline-measure';

@Component({
  imports: [ListRowComponent],
  template: `<app-list-row
    [title]="title()"
    [subtitle]="subtitle()"
    [side]="side()"
    said=", Zahl, 12 Brühungen"
    panelId="mill-1-actions"
    [expanded]="open()"
    [current]="current()"
    [checked]="checked()"
    [objectCard]="object()"
    [name]="name()"
    [folds]="folds()"
    (toggled)="open.set(!open())"
    (held)="held = held + 1"
  >
    <span bqLead class="lead-tile">Bild</span>
    @if (values()) {
      <span bqValues>Werte</span>
    }
    <span class="added">Leiste</span>
    <a bqExtra href="#detail" class="extra-link">Alle Details</a>
  </app-list-row>`,
})
class HostComponent {
  public readonly title = signal('Niche Zero');
  public readonly open = signal(false);
  public readonly side = signal('');
  public readonly current = signal<boolean | undefined>(undefined);
  public readonly checked = signal<boolean | 'mixed' | undefined>(undefined);
  public readonly name = signal('');
  public readonly object = signal(false);
  public readonly folds = signal(false);
  public readonly subtitle = signal<readonly (string | SublineGroup)[]>([
    'Zahl',
  ]);
  public readonly values = signal(true);
  public held = 0;
}

describe('ListRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function head(): HTMLButtonElement {
    return element().querySelector('button.head');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  // The spacing tokens of the app (bq-tokens.scss), which tests do not load.
  const TOKENS = {
    '--bq-space-1': '4px',
    '--bq-card-pad': '12px',
    '--bq-touch-target': '44px',
    '--bq-card-line': 'rgba(33, 25, 20, 0.16)',
    '--bq-space-2': '8px',
    '--bq-space-3': '12px',
    '--bq-space-4': '16px',
    '--bq-space-6': '24px',
    '--bq-space-8': '32px',
    '--bq-space-12': '48px',
  };

  afterEach(() => {
    for (const name of Object.keys(TOKENS)) {
      document.documentElement.style.removeProperty(name);
    }
  });

  beforeEach(async () => {
    for (const [name, value] of Object.entries(TOKENS)) {
      document.documentElement.style.setProperty(name, value);
    }
    TestBed.configureTestingModule({
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('is one button named with its values that opens and closes the card', async () => {
    expect(head().querySelector('.visually-hidden').textContent).toBe(
      ', Zahl, 12 Brühungen',
    );
    expect(head().querySelector('.title').textContent).toBe(
      'Niche Zero, Zahl, 12 Brühungen',
    );
    expect(head().querySelector('.sub').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(head().getAttribute('aria-controls')).toBeNull();
    expect(head().textContent).toContain('Bild');
    expect(element().querySelector('.added')).toBeNull();

    head().click();
    await settle();

    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(head().getAttribute('aria-controls')).toBe('mill-1-actions');
    expect(element().querySelector('#mill-1-actions .added')).not.toBeNull();
  });

  it('breaks the name between words; only a word wider than its line is hyphenated', async () => {
    fixture.componentInstance.title.set('Eureka Mignon Specialita');
    await settle();
    const title = head().querySelector('.title');
    expect(title.textContent).toBe(
      'Eureka Mignon Specialita, Zahl, 12 Brühungen',
    );
    const first = title.querySelector('.first');
    const words = [...title.querySelectorAll('.word')];
    expect(first.textContent).toBe('Eureka');
    expect(words.map((word) => word.textContent)).toEqual([
      'Mignon',
      'Specialita',
    ]);
    // The first word may start beside the picture; the others wrap whole.
    expect(getComputedStyle(first).display).toBe('inline');
    expect(getComputedStyle(words[0]).display).toBe('inline-block');
    expect(getComputedStyle(words[0]).maxWidth).toBe('100%');
    for (const word of [first, ...words]) {
      expect(getComputedStyle(word).hyphens).toBe('auto');
    }
  });

  it('turns the arrow at the end of its head, at the same place open and closed', async () => {
    const arrow = head().querySelector('.chevron');
    expect(arrow.getAttribute('aria-hidden')).toBe('true');
    expect(head().lastElementChild).toBe(arrow);
    expect(getComputedStyle(arrow).transform).toBe('none');

    head().click();
    await settle();

    expect(head().lastElementChild).toBe(head().querySelector('.chevron'));
    expect(
      getComputedStyle(head().querySelector('.chevron')).transform,
    ).not.toBe('none');
    // No words for the gesture, no foot.
    expect(element().textContent).not.toContain('Mehr zeigen');
  });

  it('puts the actions last, at the end of an open card, 16 below what it adds', async () => {
    const values = element().querySelector('.values');
    expect(head().contains(values)).toBeFalse();
    expect(values.getAttribute('aria-hidden')).toBe('true');
    expect(values.textContent).toContain('Werte');
    expect(element().querySelector('.extra-link')).toBeNull();

    head().click();
    await settle();

    const parts = [...element().querySelector('app-list-row').children].map(
      (part) => part.className.split(' ')[0],
    );
    expect(parts).toEqual(['top', 'below', 'values', 'extra', 'panel']);
    // Nothing below the head: it takes no place.
    expect(getComputedStyle(element().querySelector('.below')).display).toBe(
      'none',
    );
    const extra = element().querySelector('.extra');
    expect(extra.querySelector('.extra-link').textContent).toBe('Alle Details');
    expect(extra.closest('[aria-hidden]')).toBeNull();
    const panel = element().querySelector('.panel');
    // Groups are 16 apart: 8 of the stack and 8 more, no line.
    expect(getComputedStyle(panel).marginBlockStart).toBe('8px');
    expect(getComputedStyle(panel).borderTopStyle).toBe('none');
    // Above the button of the head, which takes a tap anywhere on the card.
    for (const part of [extra, panel]) {
      expect(getComputedStyle(part).position).toBe('relative');
      expect(getComputedStyle(part).zIndex).toBe('1');
    }
  });

  it('opens the sheet of "…" on a long press, the context menu key or Shift+F10', () => {
    fixture.debugElement
      .query((node) => node.name === 'app-list-row')
      .injector.get(LongPressDirective)
      .longPress.emit(new Event('touchstart'));
    expect(fixture.componentInstance.held).toBe(1);

    for (const init of [
      { key: 'ContextMenu' },
      { key: 'F10', shiftKey: true },
    ]) {
      head().dispatchEvent(
        new KeyboardEvent('keydown', { ...init, bubbles: true }),
      );
    }
    expect(fixture.componentInstance.held).toBe(3);
  });

  it('shows the side text only when there is one', async () => {
    expect(element().querySelector('.side')).toBeNull();
    fixture.componentInstance.side.set('Archiviert');
    await settle();
    expect(element().querySelector('.side').textContent).toBe('Archiviert');
  });

  it('is a box to tick in a chooser of several, its box at the place of the arrow', async () => {
    fixture.componentInstance.object.set(true);
    fixture.componentInstance.checked.set(false);
    await settle();
    expect(head().getAttribute('role')).toBe('checkbox');
    expect(head().getAttribute('aria-checked')).toBe('false');
    expect(head().getAttribute('aria-expanded')).toBeNull();
    expect(element().querySelector('ion-icon.chevron')).toBeNull();
    const tick = element().querySelector('.tick');
    expect(tick.classList.contains('on')).toBeFalse();

    head().click();
    fixture.componentInstance.checked.set(true);
    await settle();
    expect(head().getAttribute('aria-checked')).toBe('true');
    expect(tick.classList.contains('on')).toBeTrue();
    expect(
      element().querySelector('app-list-row').classList.contains('current'),
    ).toBeTrue();
  });

  it('is ticked in part where only some of those it stands for are, under a name of its own', async () => {
    fixture.componentInstance.object.set(true);
    fixture.componentInstance.checked.set('mixed');
    fixture.componentInstance.name.set('All bags, 3, of Kiambu');
    await settle();

    expect(head().getAttribute('aria-checked')).toBe('mixed');
    expect(head().getAttribute('aria-label')).toBe('All bags, 3, of Kiambu');
    expect(element().querySelector('.tick ion-icon').getAttribute('name')).toBe(
      'remove',
    );
    expect(
      element().querySelector('app-list-row').classList.contains('current'),
    ).toBeFalse();
  });

  it('is flat as the other rows of a sheet where it is ticked, not a card', async () => {
    const drawn = () => {
      const row = element().querySelector('app-list-row');
      const { backgroundColor, boxShadow, marginBottom } =
        getComputedStyle(row);
      return { backgroundColor, boxShadow, marginBottom };
    };
    const flat = {
      backgroundColor: 'rgba(0, 0, 0, 0)',
      boxShadow: 'none',
      marginBottom: '0px',
    };
    document.documentElement.style.setProperty('--bq-card-gap', '12px');
    document.documentElement.style.setProperty('--bq-text-primary', 'black');
    fixture.componentInstance.object.set(true);
    await settle();
    expect(drawn().marginBottom).toBe('12px');

    fixture.componentInstance.checked.set(false);
    await settle();
    expect(drawn()).toEqual(flat);
    fixture.componentInstance.checked.set(true);
    await settle();
    expect(drawn()).toEqual(flat);
    document.documentElement.style.removeProperty('--bq-card-gap');
    document.documentElement.style.removeProperty('--bq-text-primary');
  });

  it('puts the box to tick at the end of the name line and leaves the width below to the text', async () => {
    fixture.componentInstance.object.set(true);
    fixture.componentInstance.checked.set(false);
    fixture.componentInstance.subtitle.set([]);
    await settle();
    const rect = (selector: string) =>
      element().querySelector(selector).getBoundingClientRect();
    const middle = (box: DOMRect) => box.top + box.height / 2;
    const title = rect('.title');
    // On the middle of the name, which is one line here.
    expect(Math.abs(middle(rect('.tick')) - middle(title))).toBeLessThan(2);
    // Without a line below the name, no empty line is kept for one.
    expect(rect('.top').height).toBeLessThanOrEqual(title.height + 2);
    // The line below the name may run on under the box.
    for (const below of ['.text', '.values']) {
      expect(rect(below).right)
        .withContext(below)
        .toBeGreaterThanOrEqual(rect('.tick').right - 2);
    }
  });

  it('chooses instead of opening beside a detail and marks the one shown', async () => {
    fixture.componentInstance.current.set(false);
    await settle();
    expect(head().getAttribute('aria-expanded')).toBeNull();
    expect(head().getAttribute('aria-current')).toBeNull();
    // Its arrow leads to the detail.
    expect(element().querySelector<HTMLIonIconElement>('.chevron').name).toBe(
      'chevron-forward-outline',
    );

    fixture.componentInstance.current.set(true);
    await settle();
    expect(head().getAttribute('aria-current')).toBe('true');
    const row = element().querySelector('app-list-row');
    expect(row.classList.contains('current')).toBeTrue();
    document.documentElement.style.setProperty(
      '--bq-selected-fill',
      'rgb(1, 2, 3)',
    );
    const frame = getComputedStyle(row, '::after');
    expect(frame.border).toBe('2px solid rgb(1, 2, 3)');
    expect(frame.pointerEvents).toBe('none');
    document.documentElement.style.removeProperty('--bq-selected-fill');
  });

  it('beside a detail says it is open only on the card shown there, as a tap on another only chooses', async () => {
    fixture.componentInstance.folds.set(true);
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.current.set(false);
    await settle();
    expect(element().querySelector('#mill-1-actions')).not.toBeNull();
    expect(head().getAttribute('aria-expanded')).toBeNull();
    expect(head().getAttribute('aria-controls')).toBeNull();

    fixture.componentInstance.current.set(true);
    await settle();
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(head().getAttribute('aria-controls')).toBe('mill-1-actions');
  });

  it('keeps the words of a name in Latin letters in their order on a page from right to left, at its side', async () => {
    element().dir = 'rtl';
    fixture.componentInstance.title.set('Sidamo Selbst geröstet');
    await settle();
    // Out of the line, as the class of the app puts it.
    element().querySelector<HTMLElement>(
      '.title .visually-hidden',
    ).style.position = 'absolute';
    const left = (selector: string) =>
      [...element().querySelectorAll(selector)].map(
        (word) => word.getBoundingClientRect().left,
      );
    const [first] = left('.title .first');
    const [second, third] = left('.title .word');
    expect(first).toBeLessThan(second);
    expect(second).toBeLessThan(third);
    // With a line for each word, they still end at the side the page is read from.
    element().querySelector<HTMLElement>('.title').style.width = '5em';
    const ends = [
      ...element().querySelectorAll('.title .first, .title .word'),
    ].map((word) => word.getBoundingClientRect().right);
    expect(ends[1]).toBeCloseTo(ends[0], 0);
    expect(ends[2]).toBeCloseTo(ends[0], 0);

    fixture.componentInstance.title.set('قهوه سیدامو');
    await settle();
    element().querySelector<HTMLElement>('.title').style.width = '';
    expect(left('.title .first')[0]).toBeGreaterThan(left('.title .word')[0]);
  });

  it('shows the parts of the line below the title as whole parts', async () => {
    fixture.componentInstance.subtitle.set([
      'Handmühle',
      '1.312 Brühungen',
      'gestern',
    ]);
    await settle();
    const parts = [...element().querySelectorAll('.sub .part')];
    expect(parts.map((part) => part.textContent)).toEqual([
      'Handmühle',
      '1.312 Brühungen',
      'gestern',
    ]);
    // A part wraps as a whole; the dot before a part that starts a line is cut off.
    expect(getComputedStyle(parts[1]).display).toBe('inline-block');
    expect(getComputedStyle(parts[1], '::before').content).toBe('"·"');
    expect(getComputedStyle(element().querySelector('.sub')).overflow).toBe(
      'hidden',
    );

    fixture.componentInstance.subtitle.set([]);
    await settle();
    expect(element().querySelector('.sub')).toBeNull();
  });

  it('is 72 high when closed without values, picture and arrow on the middle of the text', async () => {
    fixture.componentInstance.values.set(false);
    await settle();
    const row = element().querySelector('app-list-row');
    const values = element().querySelector('.values');
    expect(getComputedStyle(values).display).toBe('none');
    expect(getComputedStyle(head()).alignItems).toBe('center');
    expect(getComputedStyle(head()).minHeight).toBe('48px');
    expect(getComputedStyle(row).paddingTop).toBe('12px');
    expect(getComputedStyle(row).paddingBottom).toBe('12px');
    expect(getComputedStyle(row).paddingInlineStart).toBe('12px');
    expect(getComputedStyle(head().querySelector('.chevron')).alignSelf).toBe(
      'center',
    );
  });

  it('puts the picture beside the first line at large text sizes and lets the text run below it', async () => {
    const row = element().querySelector<HTMLElement>('app-list-row');
    row.style.width = '160px';
    fixture.componentInstance.subtitle.set(['Handmühle', 'gestern']);
    await settle();
    // 160 less the padding is less than 12.5em of 16px: large text.
    expect(getComputedStyle(head()).display).toBe('flow-root');
    expect(getComputedStyle(head().querySelector('.lead')).float).toBe(
      'inline-start',
    );
    const parts = [...element().querySelectorAll('.sub .part')];
    expect(getComputedStyle(parts[1]).display).toBe('block');
    expect(getComputedStyle(parts[1], '::before').content).toBe('none');
    expect(getComputedStyle(element().querySelector('.sub')).overflow).toBe(
      'visible',
    );
  });

  it('keeps a fitted line to two lines at large text when asked, a part that yields left out', async () => {
    const row = TestBed.createComponent(ListRowComponent);
    row.componentRef.setInput('fitSubline', true);
    row.componentRef.setInput('fitAtLargeText', true);
    row.componentRef.setInput('title', 'Kenia Kiambu');
    row.componentRef.setInput('panelId', 'green-1-actions');
    row.componentRef.setInput('subtitle', [
      { pieces: ['Kenia'], unit: '' },
      { pieces: ['Kiambu County'], unit: '', yields: true },
      { pieces: ['gewaschen'], unit: '', yields: true },
    ]);
    const host = row.nativeElement as HTMLElement;
    // The tokens of the line, as the theme sets them.
    host.style.cssText =
      'display:block;width:150px;--bq-type-caption:28px;--bq-leading-caption:1.4';
    row.detectChanges();
    for (let frame = 0; frame < 3; frame++) {
      await row.whenStable();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    row.detectChanges();
    const sub = host.querySelector<HTMLElement>('.sub');
    const lineHeight = parseFloat(getComputedStyle(sub).lineHeight);

    expect(getComputedStyle(sub).maxHeight).not.toBe('none');
    expect(sub.getBoundingClientRect().height).toBeLessThanOrEqual(
      2 * lineHeight + 1,
    );
  });

  it('keeps values of a shared unit on one line, and a line each with the unit at large text sizes', async () => {
    const shared = {
      pieces: ['GH\u00a0150', 'KH\u00a0125\u00a0ppm'],
      unit: 'ppm',
    };
    fixture.componentInstance.subtitle.set([shared, '5 Brühungen']);
    await settle();
    const part = element().querySelector('.sub .part');
    expect(part.textContent).toBe('GH\u00a0150\u00a0· KH\u00a0125\u00a0ppm');
    const [gh, kh] = [...part.querySelectorAll<HTMLElement>('.piece')];
    const dot = part.querySelector('.dot');
    expect(getComputedStyle(gh).display).toBe('inline');
    expect(getComputedStyle(dot).display).toBe('inline');
    expect(getComputedStyle(gh, '::after').content).toBe('none');

    element().querySelector<HTMLElement>('app-list-row').style.width = '160px';
    await settle();
    expect(getComputedStyle(gh).display).toBe('block');
    expect(getComputedStyle(dot).display).toBe('none');
    expect(getComputedStyle(gh, '::after').content).toBe('"\u00a0ppm"');
    // The last one names its unit itself.
    expect(kh.hasAttribute('data-unit')).toBeFalse();
  });

  it('keeps the title 600 and the arrow in the button, without marks or line', () => {
    expect(getComputedStyle(head().querySelector('.title')).fontWeight).toBe(
      '600',
    );
    expect(element().querySelector('.marks')).toBeNull();
    expect(element().querySelector('.rule')).toBeNull();
    expect(head().querySelector('.chevron')).not.toBeNull();
  });

  describe('as the card of a brew or bean', () => {
    @Component({
      imports: [ListRowComponent],
      template: `<app-list-row
        objectCard
        [line]="line()"
        title="Kiambu AA"
        [subtitle]="['Heute 08:14', 'V60']"
        panelId="brew-1-actions"
        [expanded]="open()"
        (toggled)="open.set(!open())"
      >
        <span bqLead class="lead-tile">Bild</span>
        <span bqRating class="stars">★ 4</span>
        <!-- A card lets its own buttons among the marks take taps. -->
        <button
          bqMarks
          type="button"
          class="heart"
          style="pointer-events: auto"
        >
          Favorit
        </button>
        <span bqValues>Werte</span>
        <span bqExtra class="more">Mehr</span>
      </app-list-row>`,
    })
    class CardHostComponent {
      public readonly open = signal(false);
      public readonly line = signal(true);
    }

    let card: ComponentFixture<CardHostComponent>;

    function root(): HTMLElement {
      return card.nativeElement as HTMLElement;
    }

    function box(selector: string): DOMRect {
      return root().querySelector(selector).getBoundingClientRect();
    }

    beforeEach(async () => {
      card = TestBed.createComponent(CardHostComponent);
      card.detectChanges();
      await card.whenStable();
    });

    it('sets the heart and the arrow at the end of the title and the rating below them, outside the button', () => {
      const button = root().querySelector('button.head');
      const marks = root().querySelector('.marks');
      expect(marks.querySelector('.stars')).not.toBeNull();
      expect(marks.querySelector('.heart')).not.toBeNull();
      expect(button.contains(marks)).toBeFalse();
      expect(button.querySelector('.chevron')).toBeNull();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(box('.marks .chevron').left).toBeGreaterThanOrEqual(
        box('.marks .heart').right,
      );
      expect(box('.stars').top).toBeGreaterThanOrEqual(
        box('.marks .chevron').bottom - 0.5,
      );
      expect(box('.stars').right).toBeCloseTo(box('.marks').right, 0);
      expect(box('.marks .chevron').right).toBeCloseTo(box('.marks').right, 0);
      expect(box('.marks').right).toBeCloseTo(
        box('app-list-row').right - 12,
        0,
      );
    });

    it('leaves a tap on the arrow, the rating or a trophy to the button of the card', () => {
      for (const selector of ['.marks .chevron', '.marks .stars']) {
        const mark = box(selector);
        const hit = document.elementFromPoint(
          mark.left + mark.width / 2,
          mark.top + mark.height / 2,
        );
        expect(hit.closest('button')?.classList)
          .withContext(selector)
          .toContain('head');
      }
      const heart = box('.marks .heart');
      expect(
        document
          .elementFromPoint(heart.left + 4, heart.top + heart.height / 2)
          .closest('button').classList,
      ).toContain('heart');
    });

    it('sets the arrow beside the marks when there is no line below the title', async () => {
      const bare = TestBed.createComponent(ListRowComponent);
      bare.componentRef.setInput('objectCard', true);
      bare.componentRef.setInput('title', 'Ethiopia Guji');
      bare.componentRef.setInput('panelId', 'green-1-actions');
      bare.detectChanges();
      await bare.whenStable();
      const host = bare.nativeElement as HTMLElement;
      host.style.width = '358px';
      bare.detectChanges();
      const title = host.querySelector('.title').getBoundingClientRect();
      const arrow = host
        .querySelector('.marks .chevron')
        .getBoundingClientRect();

      expect(host.classList).toContain('no-sub');
      // In the line of the title, not on a line of its own below it.
      expect(arrow.top).toBeLessThan(title.bottom);
    });

    it('draws one neutral line of 1 px between head and values, from padding edge to padding edge', () => {
      const rule = root().querySelector('.rule');
      expect(rule.getAttribute('aria-hidden')).toBe('true');
      const host = box('app-list-row');
      expect(box('.rule').height).toBe(1);
      expect(box('.rule').left).toBeCloseTo(host.left + 12, 0);
      expect(box('.rule').right).toBeCloseTo(host.right - 12, 0);
      expect(box('.rule').top).toBeGreaterThan(box('.top').bottom);
      expect(box('.rule').bottom).toBeLessThan(box('.values').top);
      expect(getComputedStyle(rule).backgroundColor).toBe(
        'rgba(33, 25, 20, 0.16)',
      );
    });

    it('draws a second line between the values and what an open card adds, 10 from each', async () => {
      // The stack of the app (bq-tokens.scss): 8 between the blocks.
      document.documentElement.style.setProperty('--bq-stack', '8px');
      card.componentInstance.open.set(true);
      card.detectChanges();
      await card.whenStable();
      const extra = root().querySelector('.extra');
      const line = getComputedStyle(extra, '::before');
      expect(line.height).toBe('1px');
      expect(line.backgroundColor).toBe('rgba(33, 25, 20, 0.16)');
      // 10 above the line, the line, 10 below it.
      expect(box('.more').top - box('.values').bottom).toBeCloseTo(21, 0);
      document.documentElement.style.removeProperty('--bq-stack');
    });

    it('sets the marks and the arrow in a row below the text at large text sizes', async () => {
      root().querySelector<HTMLElement>('app-list-row').style.width = '180px';
      card.detectChanges();
      await card.whenStable();
      const head = box('button.head');
      const marks = box('.marks');
      expect(head.width).toBeGreaterThan(140);
      expect(marks.top).toBeGreaterThanOrEqual(head.bottom);
      expect(box('.marks .chevron').top).toBeLessThan(marks.bottom);
      expect(box('.marks .chevron').right).toBeCloseTo(marks.right, 0);
      expect(box('.marks .heart').left).toBeLessThan(
        box('.marks .chevron').left,
      );
    });

    it('draws no line in the compact view', async () => {
      card.componentInstance.line.set(false);
      card.detectChanges();
      await card.whenStable();
      expect(root().querySelector('.rule')).toBeNull();
    });

    it('sets the title 17/600 and keeps 12 above the head', () => {
      const title = root().querySelector('.title');
      expect(getComputedStyle(title).fontWeight).toBe('600');
      expect(getComputedStyle(title).fontSize).toBe('17px');
      expect(box('.top').top - box('app-list-row').top).toBeCloseTo(12, 0);
    });
  });
  describe('as the card of a brew with values to read', () => {
    @Component({
      imports: [ListRowComponent],
      template: `<app-list-row
        objectCard
        valuesRead
        [titleLines]="lines()"
        [tileAtLargeText]="false"
        [title]="title()"
        [subtitle]="['08:14', 'V60']"
        panelId="brew-2-actions"
      >
        <span bqLead class="lead-tile">Bild</span>
        <span bqLine class="flow">18 g → 36 g Getränk</span>
        <dl bqValues>
          <dt>Mahlgrad</dt>
          <dd>12</dd>
        </dl>
      </app-list-row>`,
    })
    class BrewHostComponent {
      public readonly lines = signal<1 | 2>(1);
      public readonly title = signal(
        'Daterra Sweet Collection Natural Reserve Lot 7',
      );
    }

    let card: ComponentFixture<BrewHostComponent>;

    function root(): HTMLElement {
      return card.nativeElement as HTMLElement;
    }

    function title(): HTMLElement {
      return root().querySelector('.title');
    }

    async function width(px: number): Promise<void> {
      root().querySelector<HTMLElement>('app-list-row').style.width = `${px}px`;
      card.detectChanges();
      await card.whenStable();
    }

    beforeEach(async () => {
      // A line height of the app's token: "normal" depends on the fonts of
      // the system and does not grow in proportion with the text.
      document.documentElement.style.setProperty('--bq-leading-caption', '1.4');
      // The default text size, also in the shared signal the row reads: a
      // spec before this one may have left either behind.
      document.documentElement.style.fontSize = '';
      refreshTextScale(document);
      card = TestBed.createComponent(BrewHostComponent);
      card.detectChanges();
      await card.whenStable();
      await width(358);
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('--bq-leading-caption');
    });

    it('sets the dot between two parts of the line below the title in the middle of its space', () => {
      // The part pulls its first line back by the dot (bare card); the dot
      // itself must not move with it, or it sticks to the part before.
      const part = root().querySelectorAll('.sub .part')[1];
      expect(getComputedStyle(part).textIndent).not.toBe('0px');
      expect(getComputedStyle(part, '::before').textIndent).toBe('0px');
      expect(getComputedStyle(part, '::before').textAlign).toBe('center');
    });

    it('lets a screen reader read the values after the button, and the line below the title with it', () => {
      expect(
        root().querySelector('.values').getAttribute('aria-hidden'),
      ).toBeNull();
      expect(
        root().querySelector('button.head').querySelector('.flow'),
      ).not.toBeNull();
    });

    it('keeps the title to one line, cut with "…", or to two, never inside a word', async () => {
      const line = title().getBoundingClientRect().height;
      // The name itself is cut, in the direction of its script.
      const name = title().querySelector('bdi');
      expect(getComputedStyle(name).textOverflow).toBe('ellipsis');
      expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
      card.componentInstance.lines.set(2);
      card.detectChanges();
      await card.whenStable();
      expect(title().getBoundingClientRect().height).toBeCloseTo(2 * line, 0);
      expect(getComputedStyle(title()).hyphens).toBe('manual');
      expect(getComputedStyle(title()).overflowWrap).toBe('normal');
    });

    it('drops the picture at 200 % text, whatever the width, and gives the title two lines', async () => {
      const line = title().getBoundingClientRect().height;
      const lead = () =>
        getComputedStyle(root().querySelector('.lead')).display;
      // Narrow at normal text: still the picture and one line.
      await width(160);
      expect(lead()).not.toBe('none');
      expect(title().getBoundingClientRect().height).toBeCloseTo(line, 0);
      try {
        document.documentElement.style.fontSize = '200%';
        refreshTextScale(document);
        await width(358);
        expect(lead()).toBe('none');
        expect(root().querySelector('app-list-row').classList).toContain(
          'large-text',
        );
        // Two lines of twice the size.
        const twice = parseFloat(getComputedStyle(title()).lineHeight);
        expect(twice).toBeCloseTo(2 * line, 0);
        expect(title().getBoundingClientRect().height).toBeCloseTo(
          2 * twice,
          0,
        );
      } finally {
        document.documentElement.style.fontSize = '';
        refreshTextScale(document);
      }
    });
  });

  describe('with a line below the title that fits itself', () => {
    @Component({
      imports: [ListRowComponent],
      template: `<app-list-row
        objectCard
        fitSubline
        title="Kolumbien Decaf"
        [subtitle]="subtitle()"
        said=", Rest 213 von 250 Gramm"
        panelId="bean-1-actions"
      >
        <span bqBelow class="rest">213 g von 250 g</span>
      </app-list-row>`,
    })
    class BeanHostComponent {
      public readonly subtitle = signal<readonly SublineGroup[]>([
        {
          pieces: ['Entkoffeiniert'],
          unit: '',
          short: 'Entkoff.',
        },
        { pieces: ['Rösterei Nord am Hafen Altona'], unit: '', yields: true },
        { pieces: ['Full City Roast'], unit: '' },
      ]);
    }

    let card: ComponentFixture<BeanHostComponent>;

    function root(): HTMLElement {
      return card.nativeElement as HTMLElement;
    }

    function sub(): HTMLElement {
      return root().querySelector('.sub');
    }

    /** Seen: neither left out nor hidden out of the flow for measuring. */
    function seen(element: Element): boolean {
      const style = getComputedStyle(element);
      return style.display !== 'none' && style.visibility !== 'hidden';
    }

    function shown(): string[] {
      return [...sub().querySelectorAll<HTMLElement>('.part')]
        .filter(seen)
        .map((part) =>
          [...part.childNodes]
            .filter((node) =>
              node instanceof HTMLElement
                ? seen(node)
                : node.nodeType === Node.TEXT_NODE,
            )
            .map((node) => node.textContent)
            .join(''),
        );
    }

    async function width(px: number): Promise<void> {
      root().querySelector<HTMLElement>('app-list-row').style.width = `${px}px`;
      window.dispatchEvent(new Event('resize'));
      card.detectChanges();
      await card.whenStable();
      card.detectChanges();
      await card.whenStable();
    }

    beforeEach(async () => {
      document.documentElement.style.setProperty('--bq-leading-caption', '1.4');
      document.documentElement.style.setProperty('--bq-type-caption', '14px');
      clearSublineWidthCache();
      card = TestBed.createComponent(BeanHostComponent);
      card.detectChanges();
      await card.whenStable();
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('--bq-leading-caption');
      document.documentElement.style.removeProperty('--bq-type-caption');
    });

    it('keeps every part whole where they fit in two lines', async () => {
      await width(600);
      expect(shown()).toEqual([
        'Entkoffeiniert',
        'Rösterei Nord am Hafen Altona',
        'Full City Roast',
      ]);
      expect(sub().classList).not.toContain('short');
    });

    it('shortens a fact first, then leaves out what yields, never more than two lines', async () => {
      await width(290);
      expect(sub().classList).toContain('short');
      expect(sub().classList).not.toContain('yield');
      expect(shown()).toEqual([
        'Entkoff.',
        'Rösterei Nord am Hafen Altona',
        'Full City Roast',
      ]);

      await width(250);
      expect(sub().classList).toContain('yield');
      expect(shown()).toEqual(['Entkoff.', 'Full City Roast']);
      expect(sub().getBoundingClientRect().height).toBeLessThanOrEqual(
        2 * 14 * 1.4 + 0.5,
      );
    });

    it('measures again when a hidden page shows, as after a change of the settings in another tab', async () => {
      const row = root().querySelector<HTMLElement>('app-list-row');
      row.style.width = '250px';
      // An Ionic page in the background is not displayed: nothing to measure.
      root().style.display = 'none';
      card.detectChanges();
      await card.whenStable();
      expect(sub().classList).not.toContain('yield');

      root().style.display = '';
      // The line gets its width back: a resize, not a render of the card.
      await new Promise((resolve) => setTimeout(resolve, 50));
      card.detectChanges();
      await card.whenStable();
      expect(sub().classList).toContain('yield');
      expect(shown()).toEqual(['Entkoff.', 'Full City Roast']);
    });

    it('puts what lies below the head over the width of the card, read with the button', () => {
      const below = root().querySelector('.below');
      expect(below.getAttribute('aria-hidden')).toBe('true');
      expect(below.textContent).toContain('213 g von 250 g');
      expect(root().querySelector('.top').nextElementSibling).toBe(below);
      expect(root().querySelector('button.head .title').textContent).toContain(
        'Rest 213 von 250 Gramm',
      );
    });

    it('defers initial measurement to one shared ResizeObserver without reading layout on mount', async () => {
      let observerCreations = 0;
      const OriginalObserver = window.ResizeObserver;
      class CountingResizeObserver extends OriginalObserver {
        public constructor(callback: ResizeObserverCallback) {
          super(callback);
          observerCreations++;
        }
      }
      const computedStyle = spyOn(window, 'getComputedStyle').and.callThrough();
      window.ResizeObserver = CountingResizeObserver;
      try {
        const fixtures = [0, 1, 2].map(() =>
          TestBed.createComponent(BeanHostComponent),
        );
        for (const item of fixtures) {
          item.detectChanges();
        }
        await Promise.all(fixtures.map((item) => item.whenStable()));

        expect(computedStyle).not.toHaveBeenCalled();
        expect(observerCreations).toBeLessThanOrEqual(1);
        for (const item of fixtures) {
          item.destroy();
        }
      } finally {
        window.ResizeObserver = OriginalObserver;
      }
    });

    describe('in the app font', () => {
      const INTER = 'url(/assets/fonts/inter/InterVariable.woff2)';
      // Rich in I and l, whose ss04 forms are wider than the plain ones.
      const TEXT = 'Illi Lilli Illl Lill Illi Lilli Illl Lill Illi Ill';
      const faces: FontFace[] = [];

      async function face(family: string): Promise<FontFace> {
        const loaded = new FontFace(family, INTER, { weight: '400 700' });
        faces.push(loaded);
        document.fonts.add(loaded);
        await loaded.load();
        return loaded;
      }

      /** The width of `TEXT` in the DOM, in `family` with `features`. */
      function textWidth(family: string, features: string): number {
        const probe = document.createElement('span');
        Object.assign(probe.style, {
          fontFamily: family,
          fontFeatureSettings: features,
          fontSize: '14px',
          whiteSpace: 'nowrap',
        });
        probe.textContent = TEXT;
        document.body.append(probe);
        const measured = probe.getBoundingClientRect().width;
        probe.remove();
        return measured;
      }

      /** Narrows the card until its line below the title is `subWidth` wide. */
      async function subWidth(target: number): Promise<void> {
        // Narrow enough that the line takes the width it is given.
        await width(250);
        await width(250 + target - sub().getBoundingClientRect().width);
        expect(sub().getBoundingClientRect().width).toBeCloseTo(target, 0);
      }

      beforeEach(async () => {
        clearSublineWidthCache();
        card.componentInstance.subtitle.set([
          { pieces: [TEXT], unit: '', short: 'Ill.' },
        ]);
        await observed();
      });

      async function observed(): Promise<void> {
        card.detectChanges();
        await card.whenStable();
        await new Promise((resolve) => setTimeout(resolve, 50));
        card.detectChanges();
        await card.whenStable();
      }

      afterEach(() => {
        for (const loaded of faces.splice(0)) {
          document.fonts.delete(loaded);
        }
      });

      it('measures its texts with the stylistic set of the app, as they are shown', async () => {
        await face('BQ Inter');
        const plain = textWidth('BQ Inter', 'normal');
        const shown = textWidth('BQ Inter', "'ss04'");
        expect(shown - plain).toBeGreaterThan(2);
        root().style.fontFamily = 'BQ Inter';
        root().style.fontFeatureSettings = "'ss04'";

        // Wide enough for the plain forms, too narrow for the ones shown.
        await subWidth((plain + shown) / 2);

        expect(sub().classList).toContain('short');
        expect(shown).toBeGreaterThan(sub().getBoundingClientRect().width);
      });

      it('measures again once the font that was loading has come', async () => {
        let status: FontFaceSetLoadStatus = 'loading';
        spyOnProperty(document.fonts, 'status', 'get').and.callFake(
          () => status,
        );
        root().style.fontFamily = "'BQ Late', monospace";
        root().style.fontFeatureSettings = 'normal';
        await face('BQ Inter');
        const fallback = textWidth('monospace', 'normal');
        const inter = textWidth('BQ Inter', 'normal');
        expect(fallback - inter).toBeGreaterThan(10);

        // Measured in the fallback while the font still loads.
        await subWidth((fallback + inter) / 2);
        expect(sub().classList).toContain('short');

        await face('BQ Late');
        status = 'loaded';
        document.fonts.dispatchEvent(new Event('loadingdone'));
        await observed();

        expect(sub().classList).not.toContain('short');
      });
    });

    it('shows a new card in the form of the cards before it, without waiting for a layout', async () => {
      await width(250);
      // The observer reports the width of the line after the layout.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(sub().classList).toContain('yield');

      const next = TestBed.createComponent(BeanHostComponent);
      (next.nativeElement as HTMLElement).style.width = '250px';
      (next.nativeElement as HTMLElement).style.display = 'block';
      const style = spyOn(window, 'getComputedStyle').and.callThrough();
      next.detectChanges();

      const nextSub = (next.nativeElement as HTMLElement).querySelector('.sub');
      expect(nextSub.classList).toContain('yield');
      expect(style).not.toHaveBeenCalled();
      next.destroy();
    });

    it('reads the width of the line itself only in the first render after a turn', async () => {
      await width(300);
      const read = spyOn(sub(), 'getBoundingClientRect').and.callThrough();

      card.componentInstance.subtitle.set([
        ...card.componentInstance.subtitle(),
      ]);
      card.detectChanges();
      await card.whenStable();

      expect(read).not.toHaveBeenCalled();
    });
  });
});
