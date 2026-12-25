import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { addIcons } from 'ionicons';
import { scaleOutline } from 'ionicons/icons';

import { DeviceRowComponent } from '../device-row.component';

/** In a sheet with 358 between its sides, with the tokens and shared classes of the app. */
@Component({
  imports: [DeviceRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // Of the styles that tests do not load: the class of the app and the reset of Ionic.
  styles: `
    .visually-hidden {
      position: absolute;
    }
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div [dir]="dir()" [style.width.px]="width()">
    <app-device-row
      flush
      icon="scale-outline"
      [name]="name()"
      [role]="role()"
      [state]="state()"
      [isOn]="isOn()"
      [warn]="warn()"
      [battery]="battery()"
      [note]="note()"
      [action]="action()"
    >
      @if (reads()) {
        <span bqValue class="bq-figure">{{ reads() }}<small> g</small></span>
      }
    </app-device-row>
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(358);
  public readonly name = signal('Bookoo Themis');
  public readonly role = signal('Scale');
  public readonly state = signal('connected');
  public readonly isOn = signal<boolean | undefined>(true);
  public readonly warn = signal(false);
  // Whoever lists the devices leaves out what one does not tell.
  public readonly battery = signal<string | undefined>(undefined);
  public readonly note = signal<string | undefined>(undefined);
  public readonly reads = signal('0.0');
  public readonly action = signal('Tare');
}

describe('DeviceRowComponent flush with its sheet', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function find(selector: string): HTMLElement {
    const found = element().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  /** Where a part lies in the row, from its outer edges. */
  function inRow(selector: string) {
    const row = find('app-device-row').getBoundingClientRect();
    const part = find(selector).getBoundingClientRect();
    return {
      top: part.top - row.top,
      bottom: part.bottom - row.top,
      middle: (part.top + part.bottom) / 2 - row.top,
      left: part.left - row.left,
      right: row.right - part.right,
    };
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    addIcons({ scaleOutline });
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
    // As wide as in the app, where the fonts of a value and its unit are there.
    await document.fonts.load('600 1em "BQ Digits"');
    await document.fonts.load('500 1em Inter');
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  it('reaches from edge to edge, its sign before the words, what it reads and its key at the end', () => {
    expect(find('app-device-row').getBoundingClientRect().height).toBe(60);
    expect(inRow('.symbol').left).toBe(0);
    expect(inRow('.name').left).toBe(32);
    expect(inRow('.act').right).toBe(0);
    expect(find('.act').getBoundingClientRect().height).toBe(44);
    expect(inRow('.bq-figure').left).toBeGreaterThan(inRow('.name').left);
    for (const part of ['.symbol', '.text', '.reading', '.act']) {
      expect(inRow(part).middle).withContext(part).toBeCloseTo(30, 0);
    }
  });

  it('tells by a dot whether the device is there: full, or a ring', async () => {
    const ground = () => getComputedStyle(find('.lamp')).backgroundColor;
    expect(ground()).toBe(getComputedStyle(find('.state')).color);

    host.isOn.set(false);
    await render();
    expect(ground()).toBe('rgba(0, 0, 0, 0)');

    host.isOn.set(undefined);
    await render();
    expect(element().querySelector('.lamp')).toBeNull();
  });

  it('says nothing of what it is not told', () => {
    expect(find('.visually-hidden').textContent).toBe(
      'Bookoo Themis, Scale, connected',
    );
  });

  it('says all of it as one text and hides its parts', async () => {
    host.battery.set('Battery 80%');
    host.note.set('Weight comes from the Meticulous');
    await render();

    expect(find('.visually-hidden').textContent).toBe(
      'Bookoo Themis, Scale, connected, Battery 80%, Weight comes from the Meticulous',
    );
    for (const part of ['.name', '.state', '.note']) {
      expect(find(part).getAttribute('aria-hidden')).toBe('true');
    }
    expect(inRow('.note').top).toBeGreaterThanOrEqual(inRow('.state').bottom);
  });

  it('shows the state alone where the name is the kind of the device', async () => {
    host.role.set('');
    host.state.set('Not set up');
    host.isOn.set(undefined);
    await render();

    expect(find('.state').textContent.trim()).toBe('Not set up');
    expect(find('.visually-hidden').textContent).toBe(
      'Bookoo Themis, Not set up',
    );
  });

  it('puts the battery below where the line is full, without a dot before it', async () => {
    host.battery.set('Battery at 80 percent');
    await render();

    const [, state, battery] = [
      ...element().querySelectorAll<HTMLElement>('.state .part'),
    ].map((part) => part.getBoundingClientRect());
    expect(battery.top).toBeGreaterThan(state.top);
    expect(battery.left).toBeCloseTo(
      find('.name').getBoundingClientRect().left,
      0,
    );
    const dots = element().querySelectorAll('.bq-dot');
    expect(dots[0].getBoundingClientRect().width).toBeGreaterThan(8);
    expect(dots[1].getBoundingClientRect().width).toBe(0);
  });

  it('puts a long key below the words, at their edge', async () => {
    host.action.set('Try once more to connect');
    await render();

    expect(inRow('.act').left).toBe(32);
    expect(inRow('.act').top).toBeGreaterThan(inRow('.text').bottom);
    expect(inRow('.bq-figure').right).toBe(0);
    expect(inRow('.reading').middle).toBeCloseTo(inRow('.text').middle, 0);
  });

  // Between the sides of a sheet on phones of 320, 360, 390 and 412.
  for (const width of [288, 328, 358, 380]) {
    for (const text of ['100%', '150%', '200%']) {
      it(`keeps its height and the place of its key while its value runs, ${width} wide, text at ${text}`, async () => {
        document.documentElement.style.fontSize = text;
        host.width.set(width);
        host.battery.set('Battery 80%');
        await render();

        const seen = ['0.0', '18.0', '118.0', '1234.5', '-350.5'].map(
          (value) => {
            find('.bq-figure').firstChild.textContent = value;
            const { height } = find('app-device-row').getBoundingClientRect();
            const { left, top } = inRow('.act');
            return { height, left, top };
          },
        );
        expect(seen).toEqual(seen.map(() => seen[0]));
      });
    }
  }

  it('has the value and a short key beside the words from a phone of 360 on', async () => {
    host.width.set(328);
    await render();

    expect(inRow('.act').right).toBe(0);
    expect(inRow('.act').middle).toBeCloseTo(inRow('.text').middle, 0);
    const value = find('.bq-figure').getBoundingClientRect();
    expect(find('.act').getBoundingClientRect().left - value.right).toBeCloseTo(
      10,
      0,
    );
  });

  it('begins the value below the words at their edge where it has no room beside them', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(288);
    await render();

    expect(inRow('.bq-figure').top).toBeGreaterThan(inRow('.text').bottom);
    expect(inRow('.bq-figure').left).toBe(inRow('.name').left);
    expect(inRow('.act').middle).toBeCloseTo(inRow('.reading').middle, 0);
  });

  it('marks what the brew lacks with a sign beside its colour, in the place of the dot', async () => {
    host.isOn.set(false);
    host.state.set('not connected');
    host.warn.set(true);
    await render();

    expect(element().querySelector('.lamp')).toBeNull();
    const { color } = getComputedStyle(find('.warn'));
    expect(color).toBe('rgb(138, 75, 0)');
    expect(getComputedStyle(find('.warn ion-icon')).color).toBe(color);
    const words = document.createRange();
    words.selectNodeContents(find('.warn').lastChild);
    const { top, bottom } = words.getBoundingClientRect();
    expect(inRow('.warn ion-icon').middle).toBeCloseTo(
      (top + bottom) / 2 - find('app-device-row').getBoundingClientRect().top,
      0,
    );
  });

  it('keeps its sign beside the words at twice the text size, and all of it on the row', async () => {
    document.documentElement.style.fontSize = '200%';
    host.width.set(296);
    host.action.set('Bookoo Themis Ultra');
    await render();

    expect(inRow('.symbol').middle).toBeCloseTo(inRow('.text').middle, 0);
    const row = find('app-device-row');
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  });

  it('goes from right to left with the language', async () => {
    host.dir.set('rtl');
    await render();

    expect(inRow('.symbol').right).toBe(0);
    expect(inRow('.name').right).toBe(32);
    expect(inRow('.act').left).toBe(0);
    const [name, role, state] = [
      ...element().querySelectorAll('.name, .part'),
    ].map((part) => part.getBoundingClientRect());
    expect(role.right).toBeCloseTo(name.right, 0);
    expect(state.right).toBeLessThan(role.left);
    expect(find('.lamp').getBoundingClientRect().right).toBeCloseTo(
      state.right,
      0,
    );
  });
});
