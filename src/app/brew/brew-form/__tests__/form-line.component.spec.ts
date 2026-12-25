import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { FormLineComponent } from '../form-line.component';
import type { HeadLine } from '../head-line';
import type { Told } from '../told';

const SOURCES: Told = { do: 'open', sheet: 'sources' };
const LONG: HeadLine = {
  text: 'Filled in like a brew that somebody has made in another kitchen',
  short: 'like a brew that somebody has made in another kitchen',
  leadsTo: SOURCES,
};

/** The line in the title row and on the plate, in a window of this width and text size. */
@Component({
  imports: [FormLineComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../../../theme/bq-tokens.scss'],
  template: `<div
    style="container-type: inline-size"
    [dir]="dir()"
    [style.width.px]="width()"
    [style.font-size.px]="textSize()"
  >
    <app-form-line [line]="line()" (told)="told.push($event)" />
    <app-form-line below [line]="line()" (told)="told.push($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly textSize = signal(16);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly line = signal<HeadLine>({
    text: 'Filled in like yesterday, 07:42',
    short: 'like yesterday, 07:42',
    leadsTo: SOURCES,
  });
  public readonly told: Told[] = [];
}

describe('the line below the title of the form', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  });
  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  const all = (selector: string) =>
    [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        selector,
      ),
    ].filter((element) => element.getClientRects().length > 0);
  /** With what the browser measures by itself after a new width. */
  const drawn = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
  };
  const resize = async (width: number, textSize = 16) => {
    host.width.set(width);
    host.textSize.set(textSize);
    await drawn();
  };
  const words = () =>
    all('.text span span').map(({ textContent }) => textContent);
  const lines = () => all('.text')[0].getClientRects().length;
  /** How wide the words are that are shown now, with their arrow. */
  const needs = () => all('.text')[0].getBoundingClientRect().width;

  it('is the whole text as long as that fits into one line, then the short one, and wraps only then', async () => {
    host.line.set(LONG);
    await resize(1000);
    expect(words()).toEqual([LONG.text]);

    const whole = needs();
    await resize(Math.ceil(whole));
    expect(words()).toEqual([LONG.text]);

    await resize(Math.floor(whole) - 2);
    expect(words()).toEqual([LONG.short]);
    expect(lines()).toBe(1);

    await resize(Math.floor(needs()) - 2);
    expect(words()).toEqual([LONG.short]);
    expect(lines()).toBe(2);

    await resize(1000);
    expect(words()).toEqual([LONG.text]);
  });

  it('goes with the size of the text as well, and with another text', async () => {
    host.dir.set('rtl');
    host.line.set(LONG);
    await resize(1000);
    expect(words()).toEqual([LONG.text]);

    await resize(1000, (16 * 1000) / needs() + 1);
    expect(words()).toEqual([LONG.short]);

    host.line.set({ text: 'today, 09:41', leadsTo: SOURCES });
    await drawn();
    expect(words()).toEqual(['today, 09:41']);
  });

  it('stands in the title row while its short words have room beside "Save", else on the plate', async () => {
    const PLACES = [
      [390, 16, 'row'],
      [390, 20.8, 'row'],
      [390, 24, 'plate'],
      [360, 20.8, 'plate'],
      [320, 16, 'row'],
      // An iPhone that shows everything larger.
      [320, 17, 'plate'],
      [320, 32, 'plate'],
      [844, 32, 'row'],
    ] as const;
    for (const [width, textSize, place] of PLACES) {
      await resize(width, textSize);
      const seen = all('app-form-line').map(({ classList }) =>
        classList.contains('below') ? 'plate' : 'row',
      );
      expect(seen).withContext(`${width} at ${textSize}`).toEqual([place]);
    }
  });

  it('is a target of 24 by itself on the plate, as names stand close below it', async () => {
    await resize(320, 17);

    const [key] = all('button');
    expect(key.closest('.below')).not.toBeNull();
    expect(key.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
  });

  it('has what the brew begins without on a line of its own, and its arrow behind that', async () => {
    const without = 'without Kiambu AA (archived)';
    host.line.set({ ...LONG, without });
    await resize(1000);
    const [text, below] = [all('.long')[0], all('.without')[0]].map((part) =>
      part.getBoundingClientRect(),
    );
    expect(below.top).toBeGreaterThanOrEqual(text.bottom - 1);
    expect(below.left).toBe(text.left);
    const arrow = all('ion-icon')[0].getBoundingClientRect();
    expect(arrow.top).toBeGreaterThanOrEqual(text.bottom - 1);
    expect(arrow.left).toBeGreaterThanOrEqual(below.right - 1);
    // A screen reader hears a comma in the place of the break.
    const said = all('button')[0].innerText.replace(/\s+/g, ' ').trim();
    expect(said).toBe(`${LONG.text}, ${without}`);
  });

  it('shortens its first line alone, and breaks the other one', async () => {
    const without =
      'without Ethiopia Gedeb Village Lot 14 Anaerobic (archived)';
    const { text, short } = host.line();
    host.line.set({ text, short, without, leadsTo: SOURCES });
    await resize(300);

    expect(words()[0]).toBe(text);
    expect(all('.without')[0].getClientRects().length).toBeGreaterThan(1);
  });

  it('says what it begins without also where nothing was filled in', async () => {
    host.line.set({ without: 'without a deleted bean', leadsTo: SOURCES });
    await drawn();

    expect(all('br, .visually-hidden')).toEqual([]);
    expect(all('button')[0].textContent.trim()).toBe('without a deleted bean');
  });

  it('is a key where it leads somewhere, and else only a text', async () => {
    const [key] = all('button');
    expect(key.getAttribute('aria-haspopup')).toBe('dialog');
    key.click();
    expect(host.told).toEqual([SOURCES]);

    host.line.set({ text: 'today, 09:41' });
    await drawn();
    expect(all('button')).toEqual([]);
    expect(all('app-form-line')[0].textContent?.trim()).toBe('today, 09:41');
  });

  it('shows with a sign that the brew is recorded, before the short words as well', async () => {
    expect(all('.recording')).toEqual([]);

    host.line.set({ ...LONG, leadsTo: { do: 'live' }, isRecording: true });
    await resize(1000);
    const whole = needs();
    const sign = () => getComputedStyle(all('.recording')[0], '::before');
    expect(sign().width).toBe('8px');
    expect(all('button')[0].hasAttribute('aria-haspopup')).toBeFalse();

    await resize(Math.floor(whole) - 2);
    expect(words()).toEqual([LONG.short]);
    expect(sign().width).toBe('8px');
  });
});
