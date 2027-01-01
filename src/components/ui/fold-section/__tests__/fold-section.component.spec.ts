import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HEADING_OFFSET } from '../../../../app/settings/group/section-title.component';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { FoldSectionComponent } from '../fold-section.component';

@Component({
  imports: [FoldSectionComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `
    <app-fold-section
      heading="Gefroren"
      said="Gefroren, 3 Bohnen"
      icon="beanconqueror-nodo-snowflake"
      tone="frozen"
      [count]="3"
      [(expanded)]="isOpen"
    >
      @if (isOpen()) {
        <p>Kiambu AA</p>
      }
    </app-fold-section>
  `,
})
class HostComponent {
  public readonly isOpen = signal(false);
}

describe('FoldSectionComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const key = () => page().querySelector('button');

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    page().style.cssText = 'display: block; width: 390px';
    document.body.append(page());
    await fixture.whenStable();
  });

  afterEach(() => page().remove());

  it('is a heading whose key says what it folds, how many, and that it is closed', () => {
    expect(key().closest('h2')).not.toBeNull();
    expect(accessibleName(key())).toBe('Gefroren, 3 Bohnen');
    expect(key().innerText.replace(/\s+/g, ' ').trim()).toContain(
      'Gefroren · 3',
    );
    expect(key().getAttribute('aria-expanded')).toBe('false');
    expect(page().textContent).not.toContain('Kiambu AA');
  });

  it('opens and closes with a tap', async () => {
    key().click();
    await fixture.whenStable();

    expect(fixture.componentInstance.isOpen()).toBeTrue();
    expect(key().getAttribute('aria-expanded')).toBe('true');
    const folded = document.getElementById(key().getAttribute('aria-controls'));
    expect(folded.textContent.trim()).toBe('Kiambu AA');

    key().click();
    await fixture.whenStable();
    expect(key().getAttribute('aria-expanded')).toBe('false');
  });

  it('is opened by its page as well, e.g. while a search finds something in it', async () => {
    fixture.componentInstance.isOpen.set(true);
    await fixture.whenStable();

    expect(key().getAttribute('aria-expanded')).toBe('true');
  });

  it('can be touched on its whole row', () => {
    const { width, height } = key().getBoundingClientRect();

    expect(height).toBe(52);
    // Its words begin at the edge of the sheet, its ground reaches 10 beyond them.
    expect(width).toBe(page().clientWidth - 2 * 6);
  });
});

/** A part of a page: a card of its own, with a level and a note. */
@Component({
  imports: [FoldSectionComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  styles: '.visually-hidden { position: absolute; }',
  template: `
    <p class="before">Before</p>
    <app-fold-section
      [heading]="heading()"
      said="SSP High Uniformity, 7 beans, installed"
      [count]="count()"
      [form]="form()"
      [headingLevel]="level()"
      [note]="note()"
      [quietNote]="quietNote()"
      [strong]="strong()"
      [(expanded)]="isOpen"
    >
      @if (isOpen()) {
        <p class="bean" style="margin: 0">Kiambu AA</p>
        @if (strong()) {
          <app-fold-section
            class="inner"
            form="row"
            heading="Frozen"
            said="Frozen, 1 bean"
            [count]="1"
          />
        }
      }
    </app-fold-section>
  `,
})
class PartHostComponent {
  public readonly heading = signal('SSP High Uniformity');
  public readonly count = signal(7);
  public readonly form = signal<'sheet' | 'card' | 'row'>('card');
  public readonly level = signal<2 | 3 | 4>(2);
  public readonly note = signal('');
  public readonly quietNote = signal(false);
  public readonly strong = signal(false);
  public readonly isOpen = signal(false);
}

describe('FoldSectionComponent on a page', () => {
  let fixture: ComponentFixture<PartHostComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const key = () => page().querySelector('button');
  const box = (selector: string) =>
    page().querySelector(selector).getBoundingClientRect();

  async function show(offset?: number): Promise<PartHostComponent> {
    TestBed.configureTestingModule({
      providers:
        offset === undefined
          ? []
          : [{ provide: HEADING_OFFSET, useValue: offset }],
    });
    fixture = TestBed.createComponent(PartHostComponent);
    page().style.cssText = 'display: block; width: 288px';
    document.body.append(page());
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    page().remove();
  });

  it('has the level its page gives it, one lower below another title', async () => {
    const host = await show();
    expect(key().parentElement.tagName).toBe('H2');
    host.level.set(3);
    await fixture.whenStable();
    expect(key().parentElement.tagName).toBe('H3');

    page().remove();
    TestBed.resetTestingModule();
    const beside = await show(1);
    for (const [level, tag] of [
      [2, 'H3'],
      [3, 'H4'],
      [4, 'H5'],
    ] as const) {
      beside.level.set(level);
      await fixture.whenStable();
      expect(key().parentElement.tagName).withContext(`${level}`).toBe(tag);
    }
  });

  it('keeps the focus on its key as it opens', async () => {
    await show();
    key().focus();
    key().click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(key());
    expect(key().getAttribute('aria-expanded')).toBe('true');
  });

  it('is a card with room before it and before what it folds', async () => {
    await show();
    const look = getComputedStyle(key());

    expect(key().getBoundingClientRect().width).toBe(288);
    expect(look.borderRadius).toBe('12px');
    expect(look.backgroundColor).toBe('rgb(255, 255, 255)');
    expect(look.boxShadow).not.toBe('none');
    expect(box('button').top - box('app-fold-section').top).toBe(0);
    expect(
      parseFloat(
        getComputedStyle(page().querySelector('app-fold-section')).marginTop,
      ),
    ).toBe(12);
    expect(box('app-fold-section').bottom).toBe(box('button').bottom);

    key().click();
    await fixture.whenStable();
    expect(box('.bean').top - box('button').bottom).toBe(12);
  });

  it('shows a short word with a dot, which its spoken name says', async () => {
    const host = await show();
    expect(page().querySelector('.note')).toBeNull();
    host.note.set('installed');
    await fixture.whenStable();

    const note = page().querySelector('.note');
    expect(note.textContent.trim()).toBe('installed');
    expect(getComputedStyle(note, '::before').borderRadius).not.toBe('0px');
    // The dot stands 12 after the count, where both have room in one line.
    page().style.width = '390px';
    expect(box('.note').left - box('.count').right).toBeCloseTo(12, 0);
    expect(accessibleName(key())).toBe(
      'SSP High Uniformity, 7 beans, installed',
    );
  });

  for (const quiet of [false, true]) {
    it(`begins a ${quiet ? 'quiet ' : ''}word that finds no room in the line below the first words`, async () => {
      const host = await show();
      host.heading.set('SSP High Uniformity, Red Speed, first edition');
      host.note.set('installed');
      host.quietNote.set(quiet);
      await fixture.whenStable();
      page().style.width = '240px';
      const note = () => box('.note');
      // As wide as it takes for the word to stand alone in its line.
      for (let width = 240; note().top < box('.count').bottom; width -= 4) {
        expect(width).toBeGreaterThan(120);
        page().style.width = `${width}px`;
      }

      expect(note().left).toBeCloseTo(box('.text').left, 0);
    });
  }

  it('stays within a narrow screen at text of 200 %', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show();
    host.note.set('installed');
    await fixture.whenStable();

    expect(key().scrollWidth).toBe(key().clientWidth);
    expect(box('.note').right).toBeLessThanOrEqual(box('.arrow').left);
  });

  it('is a row from edge to edge of a card, on a quiet ground where it leads parts of its own', async () => {
    const host = await show();
    host.form.set('row');
    await fixture.whenStable();
    const row = key().getBoundingClientRect();
    expect(row.width).toBe(page().clientWidth);
    expect(row.height).toBe(52);
    const ground = getComputedStyle(key()).backgroundColor;
    expect(ground).toBe('rgba(0, 0, 0, 0)');

    host.strong.set(true);
    await fixture.whenStable();
    expect(getComputedStyle(key()).backgroundColor).not.toBe(ground);
    expect(getComputedStyle(key()).fontSize).toBe('17px');

    // The part folded in it keeps the look of a row.
    key().click();
    await fixture.whenStable();
    const inner = getComputedStyle(page().querySelector('.inner button'));
    expect(inner.backgroundColor).toBe(ground);
    expect(inner.fontSize).toBe('16px');
  });

  it('shows a quiet word without the dot of what is in use', async () => {
    const host = await show();
    host.note.set('archived');
    await fixture.whenStable();
    const dot = () =>
      getComputedStyle(page().querySelector('.note'), '::before').content;
    expect(dot()).not.toBe('none');

    host.quietNote.set(true);
    await fixture.whenStable();
    expect(dot()).toBe('none');
    expect(key().innerText).toContain('archived');
    // Smaller than the count, or it would read "7 archived".
    expect(getComputedStyle(page().querySelector('.note')).fontSize).toBe(
      '13px',
    );
  });

  it('leaves a count of none out of what it shows', async () => {
    const host = await show();
    expect(key().innerText).toContain('· 7');
    host.count.set(0);
    await fixture.whenStable();
    expect(page().querySelector('.count')).toBeNull();
  });
});
