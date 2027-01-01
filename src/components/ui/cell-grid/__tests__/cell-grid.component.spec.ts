import {
  ChangeDetectionStrategy,
  Component,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { provideTranslateService } from '@ngx-translate/core';

import { CellComponent } from '../../cell/cell.component';
import { CellGridComponent } from '../cell-grid.component';

/** A box inside a component of its own, as the fields of a form have it. */
@Component({
  selector: 'app-wrapped-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CellComponent],
  template: `<app-cell label="Time" value="0:27" />`,
  styles: `
    :host {
      display: contents;
    }
  `,
})
class WrappedBoxComponent {}

/** Boxes side by side, with the tokens and shared classes of the app, as its measures are what counts. */
@Component({
  imports: [CellGridComponent, CellComponent, IonIcon, WrappedBoxComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="card" [style.width.px]="width()">
    <app-cell-grid [maxColumns]="most()">
      @for (name of names(); track name) {
        <app-cell
          [label]="name"
          [wide]="name === 'Timer'"
          [kind]="name === 'Type' ? 'text' : 'decimal'"
          [value]="name === 'Type' ? type() : '1400'"
        >
          @if (name === 'Timer') {
            <button bqEnd type="button" class="key" aria-label="Start"></button>
          }
        </app-cell>
      }
      @if (wrapped()) {
        <app-wrapped-box />
      }
      @for (pick of picks(); track pick.label) {
        <button type="button" class="bq-pick">
          <span class="bq-pick-label">{{ pick.label }}</span>
          <span class="bq-pick-line">
            <span class="bq-pick-value">{{ pick.value }}</span>
            @if (pick.note) {
              <span class="bq-pick-note">{{ pick.note }}</span>
            }
          </span>
          <ion-icon name="chevron-forward-outline" aria-hidden="true" />
        </button>
      }
    </app-cell-grid>
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly most = signal(2);
  public readonly names = signal<readonly string[]>(['Dose', 'Speed']);
  public readonly type = signal('Filter');
  public readonly wrapped = signal(false);
  public readonly picks = signal<readonly Pick[]>([]);
}

/** A field that opens a choice. */
interface Pick {
  readonly label: string;
  readonly value: string;
  readonly note?: string;
}

const WATER: Pick = { label: 'Water', value: 'Pure Coffee' };
const VESSEL: Pick = {
  label: 'Vessel',
  value: 'Hario 600',
  note: '238 g taken off',
};

describe('CellGridComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function boxes(): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>('app-cell, .bq-pick')];
  }

  /** The widths of the boxes, row by row from the top. */
  function rows(): number[][] {
    const found = new Map<number, number[]>();
    for (const box of boxes()) {
      const { top, width } = box.getBoundingClientRect();
      const row = Math.round(top);
      found.set(row, [...(found.get(row) ?? []), Math.round(width)]);
    }
    return [...found].sort(([a], [b]) => a - b).map(([, widths]) => widths);
  }

  function setTextSize(percent: number): void {
    document.documentElement.style.fontSize = `${percent}%`;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
    // Boxes are as wide as their texts, so these have to stand in the fonts that the tokens bring.
    await document.fonts.load('600 1rem "BQ Digits"');
    await document.fonts.load('500 1rem Inter');
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  it('sets two boxes side by side on a phone, 12 apart, equally wide and high', () => {
    expect(rows()).toEqual([[161, 161]]);
    const [first, second] = boxes().map((box) => box.getBoundingClientRect());
    expect(second.left - first.right).toBeCloseTo(12, 1);
    expect(second.height).toBe(first.height);
  });

  // [width inside the card, text size in percent, boxes in a row]
  const cases: [number, number, number, string][] = [
    [334, 100, 2, 'a phone at 390'],
    [334, 130, 2, 'a phone at 390 with 130 % text'],
    [334, 150, 1, 'a phone at 390 with 150 % text'],
    [334, 200, 1, 'a phone at 390 with 200 % text'],
    [272, 100, 2, 'a phone at 320'],
    [272, 130, 1, 'a phone at 320 with 130 % text'],
    [272, 200, 1, 'a phone at 320 with 200 % text'],
    [552, 200, 2, 'the form of a tablet with 200 % text'],
    [230, 100, 1, 'a card too narrow for two'],
  ];
  for (const [width, percent, inRow, place] of cases) {
    it(`has ${inRow} in a row on ${place}`, async () => {
      host.width.set(width);
      setTextSize(percent);
      await render();

      expect(rows().map((row) => row.length)).toEqual(
        inRow === 2 ? [2] : [1, 1],
      );
      for (const box of boxes()) {
        expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
      }
    });
  }

  it('takes one column wherever two boxes of seven times the text size do not fit', async () => {
    for (let percent = 100; percent <= 200; percent += 10) {
      setTextSize(percent);
      for (const width of [240, 272, 304, 334, 380]) {
        host.width.set(width);
        await render();
        // Two boxes with the 12 between them, less the pixel a box may give way.
        const twoFit = 2 * 7 * 0.16 * percent + 12 <= width;

        expect(rows().length)
          .withContext(`${width} at ${percent} %`)
          .toBe(twoFit ? 1 : 2);
      }
    }
  });

  it('sets as many side by side as fit where more are allowed', async () => {
    host.width.set(552);
    host.most.set(4);
    host.names.set(['Dose', 'Speed', 'Water', 'Yield', 'Ratio']);
    await render();

    expect(rows()).toEqual([[129, 129, 129, 129], [552]]);
  });

  it('gives a box that is left over the whole row, and one that is wide its own, in the order given', async () => {
    host.names.set(['Dose', 'Speed', 'Water']);
    await render();
    expect(rows()).toEqual([[161, 161], [334]]);

    host.names.set(['Dose', 'Timer', 'Speed', 'Water']);
    await render();
    expect(rows()).toEqual([[334], [334], [161, 161]]);
    const tops = boxes().map((box) => box.getBoundingClientRect().top);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  it('gives a name with a word that does not fit a row of its own', async () => {
    host.names.set(['Dose', 'Extraktionsausbeuteberechnung', 'Speed']);
    await render();

    expect(rows()).toEqual([[334], [334], [334]]);
    for (const box of boxes()) {
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    }
  });

  it('moves no box for a long text, neither while it is typed nor as the field is left: it wraps', async () => {
    host.names.set(['Type', 'Dose']);
    await render();
    const field = element().querySelector('textarea');
    const [box] = boxes();
    field.focus();
    field.value = 'Doppelter Ristretto mit viel Milch';
    field.dispatchEvent(new Event('input'));
    await render();
    expect(rows()).toEqual([[161, 161]]);
    const typed = box.getBoundingClientRect();
    expect(typed.height).toBeGreaterThan(70);

    field.blur();
    await render();
    expect(rows()).toEqual([[161, 161]]);
    expect(box.getBoundingClientRect()).toEqual(typed);

    // One word longer than its box is broken in it.
    field.value = 'Donaudampfschifffahrtsgesellschaft';
    field.dispatchEvent(new Event('input'));
    field.blur();
    await render();
    expect(rows()).toEqual([[161, 161]]);
    expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  });

  it('leaves a box its place while a number is typed in it', async () => {
    const field = element().querySelector('input');
    const type = async (text: string) => {
      field.focus();
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await render();
    };
    await type('12345678901234567890,5');
    expect(rows()).toEqual([[161, 161]]);
    expect(boxes()[0].scrollWidth).toBeLessThanOrEqual(boxes()[0].clientWidth);

    field.blur();
    await render();
    expect(rows()).toEqual([[334], [334]]);
    expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);

    await type('18');
    expect(rows()).toEqual([[334], [334]]);
    field.blur();
    await render();
    expect(rows()).toEqual([[161, 161]]);
  });

  it('keeps the values of a row on one line where a name beside them wraps', async () => {
    host.names.set(['Dose', 'Blooming time / preinfusion']);
    await render();
    const [first, second] = boxes().map((box) => ({
      box: box.getBoundingClientRect(),
      value: box.querySelector('.value').getBoundingClientRect(),
    }));

    expect(second.box.height).toBeGreaterThan(60);
    expect(first.box.height).toBe(second.box.height);
    expect(first.value.bottom).toBe(second.value.bottom);
  });

  it('sets the keys of a box beside its value, at large text below it where they do not fit', async () => {
    host.names.set(['Timer']);
    await render();
    const lie = () => ({
      value: element().querySelector('.value').getBoundingClientRect(),
      key: element().querySelector('.key').getBoundingClientRect(),
    });
    expect(lie().key.top).toBeLessThan(lie().value.bottom);
    expect(boxes()[0].getBoundingClientRect().height).toBe(56);

    host.width.set(120);
    setTextSize(200);
    await render();
    expect(lie().key.top).toBeGreaterThanOrEqual(lie().value.bottom - 1);
    expect(boxes()[0].scrollWidth).toBeLessThanOrEqual(boxes()[0].clientWidth);
  });

  it('places boxes that stand in components of their own', async () => {
    host.names.set(['Dose']);
    host.wrapped.set(true);
    await render();

    expect(rows()).toEqual([[161, 161]]);
  });

  describe('and fields that open a choice', () => {
    /** Where a part of a box lies in it, from its outer edges. */
    function inBox(box: HTMLElement, selector: string) {
      const outer = box.getBoundingClientRect();
      const part = box.querySelector(selector).getBoundingClientRect();
      return {
        top: part.top - outer.top,
        bottom: outer.bottom - part.bottom,
        left: part.left - outer.left,
        right: outer.right - part.right,
      };
    }

    beforeEach(async () => {
      addIcons({ chevronForwardOutline });
      host.names.set([]);
      host.picks.set([WATER, VESSEL]);
      host.width.set(334);
      await render();
    });

    it('draws them as the fields beside them, their name on top, the sign of a sheet at the end', async () => {
      host.names.set(['Dose']);
      host.picks.set([WATER]);
      await render();
      const [cell, pick] = boxes();
      const look = (box: HTMLElement) => {
        const { height } = box.getBoundingClientRect();
        const style = getComputedStyle(box);
        return [
          height,
          style.borderTopColor,
          style.borderTopWidth,
          style.borderTopLeftRadius,
          style.backgroundColor,
        ];
      };

      expect(look(pick)).toEqual(look(cell));
      expect(look(pick)[0]).toBe(56);
      expect(inBox(pick, '.bq-pick-label').top).toBe(inBox(cell, '.label').top);
      expect(inBox(pick, '.bq-pick-line').bottom).toBeCloseTo(5, 0);
      expect(inBox(pick, 'ion-icon').right).toBeCloseTo(10, 0);
    });

    it('gives a name to choose more room than a number: one below the other on a small phone', async () => {
      expect(rows()).toEqual([[161, 161]]);

      host.width.set(272);
      await render();
      expect(rows()).toEqual([[272], [272]]);
    });

    it('sets a quiet text beside the value where both fit, else below it', async () => {
      host.picks.set([VESSEL]);
      await render();
      const vessel = boxes()[0];
      expect(vessel.getBoundingClientRect().height).toBe(56);
      expect(inBox(vessel, '.bq-pick-note').right).toBeGreaterThan(
        inBox(vessel, 'ion-icon').right + 20,
      );

      host.width.set(200);
      await render();
      expect(vessel.getBoundingClientRect().height).toBeGreaterThan(56);
      expect(inBox(vessel, '.bq-pick-note').left).toBe(
        inBox(vessel, '.bq-pick-value').left,
      );
    });

    it('wraps a long value before the sign and keeps the sign on its last line', async () => {
      host.picks.set([
        { label: 'Tools', value: 'IMS Sieb 18 g, bodenloser Siebträger' },
        WATER,
      ]);
      await render();
      const [tools, water] = boxes();

      expect(rows()).toEqual([[161, 161]]);
      expect(tools.scrollWidth).toBeLessThanOrEqual(tools.clientWidth);
      expect(inBox(tools, '.bq-pick-value').right).toBeGreaterThanOrEqual(
        inBox(tools, 'ion-icon').right + 20,
      );
      expect(inBox(tools, '.bq-pick-line').bottom).toBeCloseTo(5, 0);
      expect(inBox(tools, 'ion-icon').bottom).toBeCloseTo(7, 0);
      const shortValue = () => [
        inBox(water, '.bq-pick-line').bottom,
        inBox(water, 'ion-icon').bottom,
      ];

      // The form of a brew keeps the value beside it on the same lower edge.
      element().style.setProperty('--bq-words-place', 'stretch');
      expect(shortValue()[0]).toBeCloseTo(5, 0);
      expect(shortValue()[1]).toBeCloseTo(7, 0);
    });

    it('keeps a short value and its sign right below the name where its neighbour is higher, as a word that is typed', async () => {
      host.names.set(['Type']);
      host.picks.set([WATER]);
      await render();
      const [cell, pick] = boxes();
      const middle = (box: HTMLElement, selector: string) => {
        const { top, height } = box
          .querySelector(selector)
          .getBoundingClientRect();
        return top + height / 2 - box.getBoundingClientRect().top;
      };
      const place = middle(pick, '.bq-pick-value');
      const sign = inBox(pick, 'ion-icon').top;
      expect(place).toBeCloseTo(middle(cell, '.value'), 0);

      host.type.set('Ethiopia Gesha Village Lot 74 Anaerobic');
      await render();
      expect(pick.offsetHeight).toBeGreaterThan(80);
      expect(middle(pick, '.bq-pick-value')).toBeCloseTo(place, 1);
      expect(inBox(pick, 'ion-icon').top).toBeCloseTo(sign, 1);
    });

    it('shows the focus as a ring around the whole box', () => {
      const pick = boxes()[0];
      pick.focus({ focusVisible: true });
      const style = getComputedStyle(pick);

      expect(style.outlineWidth).toBe('3px');
      expect(style.outlineOffset).toBe('0px');
      expect(style.borderTopColor).toBe('rgba(0, 0, 0, 0)');
    });
  });

  it('draws no lines between boxes', () => {
    for (const box of boxes()) {
      expect(getComputedStyle(box, '::before').content).toBe('none');
      expect(getComputedStyle(box, '::after').content).toBe('none');
    }
  });
});
