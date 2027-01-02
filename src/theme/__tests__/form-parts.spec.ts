import {
  ChangeDetectionStrategy,
  Component,
  input,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonIcon, IonItem, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationCircleOutline } from 'ionicons/icons';

import { AsyncImageComponent } from '../../components/async-image/async-image.component';
import { PhotoAddComponent } from '../../components/photo-add/photo-add.component';
import { CellGridComponent } from '../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../components/ui/cell/cell.component';
import { ChoiceRowComponent } from '../../components/ui/choice-row/choice-row.component';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import type { PhotoOwner } from '../../stores/photo-rules';
import { DrawnPart } from '../../test-utils/drawn-part';

/** Stands in for the picture of a photo, whose file is not there. */
@Component({
  selector: 'async-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class PictureComponent {
  public readonly filePath = input('');
}

/** The parts of a form, as a page of the app draws them. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CellComponent,
    CellGridComponent,
    ChoiceRowComponent,
    IonIcon,
    IonItem,
    IonList,
    PhotoAddComponent,
  ],
  encapsulation: ViewEncapsulation.None,
  // As the app colours a sign that says nothing of its own.
  styles:
    'ion-icon { color: rgb(1, 2, 3); } ion-item { display: block; min-height: 48px; }',
  styleUrls: [
    '../bq-tokens.scss',
    '../_bq-blocks.scss',
    '../../test-utils/drawn-part.scss',
  ],
  template: `<div
    class="page bq-page"
    lang="de"
    [class.bq-large]="large()"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    <div class="bq-form-sheet">
      <section class="bq-form-section" id="first">
        <h2 class="bq-form-section-head">
          <ion-icon name="beanconqueror-nodo-coffee-bean" />Bohne
        </h2>
        <div class="bq-photo-lead">
          <photo-add [data]="owner()" />
          <app-cell
            label="Name"
            kind="text"
            [value]="name()"
            [error]="error()"
            [wide]="wide()"
          />
        </div>
        <app-cell-grid>
          <app-cell
            id="next"
            label="Röster"
            kind="text"
            value="Kaffeerösterei"
          />
        </app-cell-grid>
      </section>
      <section class="bq-form-section" id="second">
        <div class="bq-form-section-head">
          <h2><ion-icon name="beanconqueror-nodo-gauge" />{{ title() }}</h2>
          <button type="button">
            @if (action(); as action) {
              {{ action }}
            } @else {
              <ion-icon name="information-circle-outline" />
            }
          </button>
        </div>
        <app-cell-grid>
          <app-cell label="Schritt" value="1" />
        </app-cell-grid>
      </section>
      <section class="bq-form-section" id="third">
        <h2 class="bq-form-section-head">Beim Brühen</h2>
        <ion-list class="bq-rows" inset>
          <ion-item>Drehzahl einstellbar</ion-item>
          <ion-item>Mahl-Timer</ion-item>
        </ion-list>
      </section>
      <section class="bq-form-section" id="fourth">
        <h2 class="visually-hidden">Felder</h2>
        <ion-list class="bq-rows" inset><ion-item>Felder</ion-item></ion-list>
      </section>
      <section class="bq-form-section" id="fifth">
        <h2 class="bq-form-section-head">Zubehör</h2>
        <div class="bq-rows">
          <app-choice-row
            strong
            controlId="some"
            label="5 von 8"
            description="Papier, Metall"
            valueLabel=""
          />
          <app-choice-row
            strong
            controlId="page"
            label="Zubehör verwalten"
            valueLabel=""
          />
        </div>
      </section>
    </div>
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly large = signal(false);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly name = signal('Kiambu AA');
  public readonly error = signal('');
  public readonly wide = signal(false);
  public readonly title = signal('Mahlgrad-Skala');
  public readonly action = signal('');
  public readonly owner = signal(photosOf(0));
}

function photosOf(count: number): PhotoOwner {
  return {
    attachments: Array.from({ length: count }, (_, at) => `photo-${at}.jpg`),
    config: { uuid: '' },
  };
}

describe('the parts of a form', () => {
  let page: DrawnPart<HostComponent>;

  const TILE = 'photo-add .add';
  const FIELD = '.bq-photo-lead > app-cell';
  const size = (part: Element | string) => {
    const { from, to, top, bottom } = page.place(part);
    return { width: to - from, height: bottom - top };
  };

  beforeEach(async () => {
    addIcons({ informationCircleOutline });
    page = new DrawnPart();
    TestBed.overrideComponent(PhotoAddComponent, {
      remove: { imports: [AsyncImageComponent] },
      add: { imports: [PictureComponent] },
    });
    await page.open(HostComponent, [
      { provide: UIImage, useValue: {} },
      { provide: UIToast, useValue: {} },
      { provide: UILog, useValue: {} },
    ]);
  });

  afterEach(() => {
    page.close();
    document.documentElement.classList.remove('ion-palette-dark');
  });

  it('give each section a card of its own, 14 below the head, 12 apart and 16 off the edge', () => {
    const [first, second] = page.all('.bq-form-section');

    expect([page.place(first).from, page.place(first).to]).toEqual([16, 374]);
    expect(page.place(first).top).toBe(14);
    expect(page.place(second).top - page.place(first).bottom).toBeCloseTo(
      12,
      1,
    );
    for (const card of [first, second]) {
      const look = getComputedStyle(card);
      expect(look.borderRadius).toBe('12px');
      expect(look.backgroundColor).toBe('rgb(255, 255, 255)');
    }
  });

  it('keep the head of a section 18 from its edge, its fields 12 below and 12 apart', () => {
    const card = page.place('#first');
    const head = page.place('#first .bq-form-section-head');
    const lead = page.place('.bq-photo-lead');
    const look = getComputedStyle(page.find('#first .bq-form-section-head'));

    expect([look.fontSize, look.fontWeight]).toEqual(['20px', '700']);
    expect(head.top - card.top).toBe(18);
    expect(head.bottom - head.top).toBe(24);
    expect(head.from - card.from).toBe(16);
    expect(lead.top - head.bottom).toBe(12);
    expect(page.place('#next').top - lead.bottom).toBeCloseTo(12, 1);
    expect(card.bottom - page.place('#next').bottom).toBeCloseTo(18, 1);

    const sign = page.find('#first ion-icon');
    expect(size(sign)).toEqual({ width: 22, height: 22 });
    expect(getComputedStyle(sign).color).toBe('rgb(130, 86, 52)');
  });

  it('have room for a key at the end of a head, touched on 44, which makes it no higher', () => {
    const head = page.place('#second .bq-form-section-head');
    const key = page.place('#second button');

    expect(head.bottom - head.top).toBe(24);
    expect([key.to - key.from, key.bottom - key.top]).toEqual([44, 44]);
    // Its sign is in line with the edge of the fields.
    expect(page.place('#second button ion-icon').to).toBeCloseTo(head.to, 0);
  });

  it('stand the photo key beside the name, as high as its box', async () => {
    const tile = page.place(TILE);
    const field = page.place(FIELD);
    expect([tile.to - tile.from, tile.bottom - tile.top]).toEqual([76, 56]);
    expect([tile.top, tile.bottom]).toEqual([field.top, field.bottom]);
    expect(field.from - tile.to).toBe(12);
    expect(field.to).toBe(358);

    page.host.name.set('Ethiopia Gesha Village Lot 74 Anaerobic Natural');
    await page.drawn();
    expect(size(FIELD).height).toBeGreaterThan(70);
    expect(size(TILE).height).toBe(size(FIELD).height);
  });

  it('let the photo key stay as it is where the field says what is wrong', async () => {
    page.host.error.set('NAME_REQUIRED');
    await page.drawn();

    expect(size(FIELD).height).toBeGreaterThan(56);
    expect(size(TILE).height).toBe(56);
    expect(page.place(TILE).top).toBe(page.place(FIELD).top);
  });

  it('have the photos and their key in a row above the field', async () => {
    page.host.owner.set(photosOf(2));
    await page.drawn();
    const row = page.all('photo-add button').map((one) => page.place(one));

    expect(row.map(({ from, to }) => [from, to])).toEqual([
      [32, 108],
      [116, 192],
      [200, 276],
    ]);
    for (const { top, bottom } of row) {
      expect([top, bottom - top]).toEqual([row[0].top, 76]);
    }
    const field = page.place(FIELD);
    expect(field.top - row[0].bottom).toBe(12);
    expect([field.from, field.to]).toEqual([32, 358]);
  });

  it('go by the width of the column they stand in, not by that of the window', async () => {
    // A word has no room beside the key there.
    await page.resize(230);

    expect(page.place(TILE).to).toBe(page.place(FIELD).to);
    expect(page.place(FIELD).top - page.place(TILE).bottom).toBe(12);

    await page.resize(740, 130);
    expect(page.place(TILE).top).toBe(page.place(FIELD).top);
    expect(size(TILE).width).toBe(76);
  });

  for (const [width, textSize] of [
    [320, 115],
    [360, 130],
    [360, 190],
  ]) {
    it(`keep the photo key beside the name until the text is large: ${width} at ${textSize} %`, async () => {
      await page.resize(width, textSize);

      expect(page.place(TILE).top).toBe(page.place(FIELD).top);
      expect(size(TILE).width).toBeLessThan(90);
      expect(size(TILE).height).toBeCloseTo(size(FIELD).height, 1);
      expect(page.find(TILE).scrollWidth).toBeLessThanOrEqual(
        page.find(TILE).clientWidth,
      );
      expect(page.place(FIELD).to).toBe(page.place('#next').to);

      page.host.owner.set(photosOf(1));
      await page.drawn();
      const [photo, key] = page
        .all('photo-add button')
        .map((one) => page.place(one));
      expect(key.top).toBe(photo.top);
      expect(key.from - photo.to).toBe(8);
      expect(key.to - key.from).toBeLessThan(90);
    });
  }

  it('stand the photo key also beside a name that else takes a row of its own', async () => {
    page.host.wide.set(true);
    await page.drawn();

    expect(page.place(TILE).top).toBe(page.place(FIELD).top);
    expect([page.place(FIELD).from, page.place(FIELD).to]).toEqual([120, 358]);
  });

  it('draw the sign of the photo key in the colour of its word', () => {
    expect(getComputedStyle(page.find(`${TILE} ion-icon`)).color).toBe(
      getComputedStyle(page.find(`${TILE} span`)).color,
    );
  });

  it('have rows from edge to edge of the card, a line between them and the heading', () => {
    const card = page.place('#third');
    const rows = page.place('#third ion-list');
    const look = getComputedStyle(page.find('#third ion-list'));

    expect([rows.from, rows.to]).toEqual([card.from, card.to]);
    expect(rows.top - page.place('#third h2').bottom).toBeCloseTo(12, 1);
    expect(rows.bottom).toBe(card.bottom);
    expect(look.borderTopWidth).toBe('1px');
    expect(look.borderInlineStartWidth).toBe('0px');
    expect(look.boxShadow).toBe('none');
    // The edge of the card in the dark shows through.
    const row = getComputedStyle(page.find('#third ion-item'));
    expect(row.getPropertyValue('--background')).toBe('transparent');
    expect(row.getPropertyValue('--padding-start')).toBe('16px');
    expect(
      page
        .all('#third ion-item')
        .map((one) => getComputedStyle(one).getPropertyValue('--border-width')),
    ).toEqual(['0 0 1px', '0']);
  });

  it('begin with the first row where only a screen reader reads the heading', () => {
    const card = page.place('#fourth');
    const rows = page.place('#fourth ion-list');

    expect([rows.top, rows.bottom]).toEqual([card.top, card.bottom]);
    expect(getComputedStyle(page.find('#fourth ion-list')).borderTopWidth).toBe(
      '0px',
    );
  });

  for (const width of [390, 360]) {
    it(`have rows that open something in the measures of the others, at ${width}`, async () => {
      await page.resize(width);
      const [first, second] = page.all('#fifth app-choice-row');
      const card = page.place('#fifth');

      expect([page.place(first).from, page.place(first).to]).toEqual([
        card.from,
        card.to,
      ]);
      expect(page.place('#some .words').from).toBe(
        page.place('#fifth h2').from,
      );
      expect(page.place('#some svg').to).toBe(page.place('#fifth h2').to);
      expect(size(second).height).toBe(53);
      expect(getComputedStyle(second).borderTopWidth).toBe('1px');
      expect(getComputedStyle(first).borderTopWidth).toBe('0px');
      const text = (part: string) => getComputedStyle(page.find(part)).fontSize;
      expect([text('#some .label'), text('#some .description')]).toEqual([
        '16px',
        '14px',
      ]);
    });
  }

  it('move the key of a head below a heading that it would break', async () => {
    page.host.large.set(true);
    page.host.title.set('Zubehör');
    page.host.action.set('Verwalten');
    await page.resize(320, 200);

    expect(size('#second h2').height).toBe(36);
    // To the start of the line, its target and its ring clear of the heading.
    const key = page.place('#second button');
    const heading = page.place('#second h2');
    expect(key.top).toBeGreaterThanOrEqual(heading.bottom);
    // Its word begins where the heading does.
    const word = document.createRange();
    word.selectNodeContents(page.find('#second button'));
    expect(word.getBoundingClientRect().left).toBeCloseTo(
      page.find('#second h2').getBoundingClientRect().left,
      0,
    );

    // A short sign stays beside one that wraps by itself.
    page.host.title.set('Mahlgrad-Skala');
    page.host.action.set('');
    await page.drawn();
    expect(size('#second h2').height).toBe(72);
    expect(page.place('#second button').top).toBeLessThan(
      page.place('#second h2').bottom,
    );
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    for (const dark of [false, true]) {
      it(`cut nothing at 320 with text of 200 % (${dir}, ${dark ? 'dark' : 'light'})`, async () => {
        document.documentElement.classList.toggle('ion-palette-dark', dark);
        page.host.dir.set(dir);
        page.host.large.set(true);
        page.host.name.set('Ethiopia Gesha Village Lot 74');
        page.host.owner.set(photosOf(3));
        page.host.action.set('Verwalten');
        await page.resize(320, 200);

        const card = page.place('#first');
        for (const part of page.all(
          'h2:not(.visually-hidden), button, app-cell, .label, .value, .add span',
        )) {
          const { from, to } = page.place(part);
          expect(from)
            .withContext(part.className)
            .toBeGreaterThanOrEqual(card.from);
          expect(to).withContext(part.className).toBeLessThanOrEqual(card.to);
          expect(part.scrollWidth)
            .withContext(part.className)
            .toBeLessThanOrEqual(part.clientWidth + 1);
        }
        // The head says it without its sign, the photo key beside the word.
        expect(
          page.find('#first h2.bq-form-section-head > ion-icon').offsetWidth,
        ).toBe(0);
        const key = page.place(TILE);
        expect([key.from, key.to]).toEqual([
          page.place(FIELD).from,
          page.place(FIELD).to,
        ]);
        expect(page.place(`${TILE} span`).top).toBeLessThan(
          page.place(`${TILE} ion-icon`).bottom,
        );
      });
    }
  }
});
