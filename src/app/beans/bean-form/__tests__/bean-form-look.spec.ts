import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { ingestBean } from '../../../../stores/beans/bean.store';
import { ingestGreenBean } from '../../../../stores/green-beans/green-bean.store';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { BeanFormComponent } from '../bean-form.component';

const DAY = '2026-12-28T10:00:00.000Z';

function stored(values: Partial<Record<keyof IBean, unknown>> = {}): IBean {
  return ingestBean(
    JSON.stringify({
      name: 'Kiambu AA',
      roaster: 'Rösterei Nord',
      config: { uuid: 'kiambu', unix_timestamp: 1 },
      ...values,
    }),
  );
}

@Component({
  imports: [BeanFormComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  // As high as its form, so that nothing of it is rolled away.
  styles:
    'app-bean-form, ion-content { display: block; } ion-content { height: 4000px; }',
  template: `<div
    class="page"
    lang="de"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    @for (form of [form()]; track form) {
      <app-bean-form
        [kind]="form.green ? 'green' : 'bean'"
        [bean]="form.bean"
        [greenBean]="form.green"
        [template]="form.template"
        [recognised]="!!form.recognised"
        [quickStart]="!!form.start"
        [aiImport]="form.start === 'both'"
      />
    }
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly form = signal<{
    bean?: IBean;
    green?: IGreenBean;
    start?: 'scan' | 'both';
    template?: IBean;
    recognised?: boolean;
  }>({ start: 'both' });
}

describe('The form of a bean, as it is drawn', () => {
  let page: DrawnPart<HostComponent>;
  let harness: BeanPageHarness;

  beforeEach(async () => {
    page = new DrawnPart();
    harness = new BeanPageHarness();
    await page.open(HostComponent, harness.providers());
  });
  afterEach(() => {
    page.close();
    refreshTextScale(document);
  });

  const open = async (bean?: IBean) => {
    page.host.form.set({ bean });
    await page.drawn();
  };
  const field = (key: string) => page.place(`#bean-form-${key}`);
  const enlarge = async (width: number, size: number) => {
    await page.resize(width, size);
    refreshTextScale(document);
    await page.drawn();
  };
  const type = async (key: string, text: string) => {
    const input = page.find<HTMLTextAreaElement>(
      `#bean-form-${key} :is(input, textarea)`,
    );
    input.focus({ preventScroll: true });
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await page.drawn();
  };

  it('begins with the ways to fill in an empty bean, the scan alone over the whole width', async () => {
    const keys = () =>
      page.all('app-bean-quick-start button').map((key) => page.place(key));
    const [scan, ai] = keys();
    expect([scan.from, scan.to, ai.from, ai.to]).toEqual([16, 191, 199, 374]);
    expect(scan.bottom - scan.top).toBe(44);
    expect(page.all('app-detail-head')).toEqual([]);

    page.host.form.set({ start: 'scan' });
    await page.drawn();
    expect(keys().map(({ from, to }) => [from, to])).toEqual([[16, 374]]);

    page.host.form.set({ start: 'both' });
    await enlarge(390, 200);
    const [above, below] = keys();
    expect(below.top).toBeGreaterThan(above.bottom);
  });

  it('puts the first card 14 below the head, and the photo beside the name whatever the switch of the photos says', async () => {
    for (const attachments of [true, false]) {
      harness.form.settings.update((settings) => ({
        ...settings,
        bean_manage_parameters: {
          ...settings.bean_manage_parameters,
          attachments,
        },
      }));
      await open(stored());

      expect(
        page.place('.bq-form-section').top -
          page.place('app-detail-head').bottom,
      ).toBeCloseTo(14, 0);
      const photo = page.place('photo-add .add');
      const name = field('name');
      expect([photo.top, photo.bottom]).toEqual([name.top, name.bottom]);
      expect([photo.from, photo.to, name.from, name.to]).toEqual([
        32, 108, 120, 358,
      ]);
      expect(page.find('.folded').textContent).not.toContain('Foto');
    }
  });

  it('sets roaster and roast date side by side, and gives an empty date the row', async () => {
    await open(stored({ roastingDate: DAY }));
    expect(field('roaster').top).toBe(field('roastingDate').top);
    expect(field('roastingDate').from - field('roaster').to).toBeCloseTo(12, 0);
    expect(field('roastingDate').bottom).toBe(field('roaster').bottom);

    await open(stored());
    for (const key of ['roaster', 'roastingDate']) {
      expect([field(key).from, field(key).to]).toEqual([32, 358]);
      expect(field(key).bottom - field(key).top).toBe(56);
    }
  });

  it('sets two dates side by side and the third over the whole width', async () => {
    harness.form.settings.update((settings) => ({
      ...settings,
      bean_manage_parameters: {
        ...settings.bean_manage_parameters,
        buyDate: true,
        openDate: true,
        bestDate: true,
      },
    }));
    await open(
      stored({ roastingDate: DAY, buyDate: DAY, openDate: DAY, bestDate: DAY }),
    );

    expect(field('buyDate').top).toBe(field('openDate').top);
    expect(field('openDate').from).toBeGreaterThan(field('buyDate').to);
    expect([field('bestDate').from, field('bestDate').to]).toEqual([32, 358]);
  });

  it('keeps a date on one line, and its keys inside its box and tapped on 44, at every size', async () => {
    for (const value of [DAY, '']) {
      await open(stored({ roastingDate: value }));
      for (const width of [320, 390]) {
        for (const size of [100, 130, 200]) {
          await enlarge(width, size);
          const box = page.place('#bean-form-roastingDate .box');
          const where = `${width} at ${size} %`;
          for (const key of page.all('#bean-form-roastingDate button')) {
            const { from, to, top, bottom } = page.place(key);
            expect(from).withContext(where).toBeGreaterThanOrEqual(box.from);
            expect(to).withContext(where).toBeLessThanOrEqual(box.to);
            if (key.matches('.date')) {
              const line = parseFloat(getComputedStyle(key).lineHeight);
              expect(bottom - top)
                .withContext(where)
                .toBeLessThan(1.5 * line);
            } else if (!key.matches('.pick')) {
              expect(to - from)
                .withContext(where)
                .toBeGreaterThanOrEqual(44);
              expect(bottom - top)
                .withContext(where)
                .toBeGreaterThanOrEqual(44);
            }
          }
          if (width === 320 || size === 200) {
            expect([box.from, box.to]).toEqual([
              page.place('.bq-photo-lead').from,
              page.place('.bq-photo-lead').to,
            ]);
          }
        }
      }
    }
  });

  it('opens the calendar by a tap anywhere in the box of a date but on its ×', async () => {
    await open(stored({ roastingDate: DAY }));
    page.find('#bean-form-roastingDate').scrollIntoView({ block: 'center' });
    const box = page.place('#bean-form-roastingDate .box');
    const remove = page.place('#bean-form-roastingDate .remove');

    expect(page.at(box.from + 4, box.top + 4).className).toBe('date');
    expect(page.at(box.to - 4, box.top + 4).className).toBe('date');
    expect(
      page
        .at((remove.from + remove.to) / 2, (remove.top + remove.bottom) / 2)
        .closest('button')?.className,
    ).toBe('remove');
  });

  it('keeps the fields in place while name and roaster are typed', async () => {
    for (const size of [100, 200]) {
      await open(stored({ name: '', roaster: '', roastingDate: '' }));
      await enlarge(390, size);
      const top = () =>
        page.place('.bq-form-section').top - page.place('app-detail-head').top;
      const before = top();
      await type('name', 'Ethiopia Gesha Village Lot 74 Anaerobic Natural');
      expect(page.find('app-detail-head .name').textContent).toContain(
        'Ethiopia Gesha',
      );
      expect(top()).withContext(`name at ${size} %`).toBe(before);
      await type('roaster', 'Kaffeerösterei Nordlicht am Hafen von Husum');
      expect(top()).withContext(`roaster at ${size} %`).toBe(before);
      (document.activeElement as HTMLElement).blur();
      await page.drawn();
      expect(page.find('app-detail-head .lines').textContent).toContain(
        'Husum',
      );
    }
  });

  it('gives empty notes three lines and the taste the look of a value', async () => {
    await open(stored({ aromatics: 'Pflaume' }));
    const height = (key: string) => field(key).bottom - field(key).top;

    expect(height('note')).toBeCloseTo(102.4, 0);
    expect(height('aromatics')).toBe(56);
    expect(
      getComputedStyle(page.find('#bean-form-aromatics textarea')).fontWeight,
    ).toBe('500');
  });

  it('keeps all parts inside their card, from both sides and at large text', async () => {
    const full = stored({
      roastingDate: DAY,
      frozenDate: DAY,
      beanMix: 'BLEND',
      roast_range: 2.5,
      bean_information: [
        { country: 'Brasilien', percentage: 60 },
        { country: 'Äthiopien', percentage: 30 },
      ],
      bean_roast_information: { bean_uuid: 'gone', green_bean_weight: 600 },
    });
    for (const dir of ['ltr', 'rtl'] as const) {
      page.host.dir.set(dir);
      await open(full);
      page.find<HTMLButtonElement>('.origin-head').click();
      for (const [width, size] of [
        [320, 100],
        [320, 200],
        [390, 100],
        [390, 200],
      ]) {
        await enlarge(width, size);
        const card = page.place('.bq-form-section');
        for (const part of page.all(
          '.bq-form-section :is(button, app-cell, app-bean-date-row, .row-key, .bq-card-value, h2, .shares)',
        )) {
          const { from, to } = page.place(part);
          if (to > from && !part.closest('.visually-hidden, ion-toggle')) {
            const where = `${part.className || part.tagName} ${width} ${size} ${dir}`;
            expect(from).withContext(where).toBeGreaterThanOrEqual(card.from);
            expect(to)
              .withContext(where)
              .toBeLessThanOrEqual(card.to + 0.5);
          }
        }
      }
    }
  });

  it('puts the calendar at the end of a date with room for it, else beside its name', async () => {
    await open(stored({ roastingDate: DAY, frozenDate: DAY }));
    const signs = (key: string) =>
      ['.above', '.behind'].map((sign) => {
        const { from, to } = page.place(`#bean-form-${key} ${sign}`);
        return Math.round(to - from);
      });
    expect(signs('roastingDate')).toEqual([16, 0]);
    expect(signs('frozenDate')).toEqual([0, 20]);
    const sign = page.place('#bean-form-frozenDate .behind');
    expect(sign.to).toBeCloseTo(field('frozenDate').to - 11, 0);
    const remove = page.place('#bean-form-frozenDate .remove');
    expect(sign.from).toBeGreaterThanOrEqual(remove.to);
    expect([sign.top, sign.bottom]).toEqual([remove.top, remove.bottom]);

    await enlarge(320, 200);
    expect(signs('roastingDate')).toEqual([32, 0]);
  });

  it('says "recognised" beside the name of a date in a box no higher than the others', async () => {
    page.host.form.set({
      template: stored({ roastingDate: DAY }),
      recognised: true,
    });
    await page.drawn();
    const box = page.place('#bean-form-roastingDate .box');
    expect(box.bottom - box.top).toBe(56);
    const mark = page.place('#bean-form-roastingDate app-recognised-mark');
    expect(mark.to).toBeCloseTo(box.to - 11, 0);
    const sign = page.place('#bean-form-roastingDate .above');
    expect(sign.to - sign.from).toBeGreaterThan(10);

    await page.speak('en');
    const below = page.place('#bean-form-roastingDate app-recognised-mark');
    expect(below.to).toBeLessThan(
      page.place('#bean-form-roastingDate .remove').from + 12,
    );

    await page.speak('de');
    for (const size of [130, 150, 160, 170, 180, 190, 200]) {
      await enlarge(320, size);
      const { from, to } = page.place('#bean-form-roastingDate .above');
      // Seen whole, or not at all where there is room for it behind the date.
      if (
        page.place('#bean-form-roastingDate .behind').to -
          page.place('#bean-form-roastingDate .behind').from <
        1
      ) {
        expect(to - from)
          .withContext(`${size} %`)
          .toBeGreaterThanOrEqual(0.12 * size - 0.5);
      }
    }
  });

  it('keeps the height of the roaster where the date beside it has a note', async () => {
    await open(stored({ roastingDate: '2099-01-01T10:00:00.000Z' }));
    expect(page.find('#bean-form-roastingDate .note')).toBeTruthy();
    expect(field('roaster').bottom).toBe(
      page.place('#bean-form-roastingDate .box').bottom,
    );
  });

  it('has the switch in the middle of its row', async () => {
    await open(stored());
    const row = field('decaffeinated');
    const label = page
      .find('#bean-form-decaffeinated')
      .shadowRoot.querySelector('.toggle-wrapper');
    const { top, bottom } = page.place(label);
    expect(row.bottom - row.top).toBe(48);
    expect(top - row.top).toBeCloseTo(row.bottom - bottom, 0);
  });

  it('shows the values of a roast two by two, and its key whole at large text', async () => {
    const roasted = stored({
      weight: 500,
      bean_roast_information: {
        bean_uuid: 'gone',
        green_bean_weight: 600,
        roast_length: 580,
      },
    });
    await open(roasted);
    for (const width of [320, 390]) {
      await enlarge(width, 100);
      const [weight, loss, machine, length] = page
        .all('.roast-values .bq-card-value')
        .map((value) => page.place(value));
      expect([loss.top, length.top]).toEqual([weight.top, machine.top]);
      expect(loss.from).toBe(length.from);
      for (const label of page.all('.roast-values dt')) {
        expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
      }
    }

    await enlarge(320, 200);
    const words = page.find('#bean-form-roast-edit .row-words');
    const range = document.createRange();
    const text = words.firstChild as Text;
    for (const word of text.data.trim().split(' ')) {
      const at = text.data.indexOf(word);
      range.setStart(text, at);
      range.setEnd(text, at + word.length);
      expect(range.getClientRects().length).withContext(word).toBe(1);
    }
  });

  it('keeps the room of what the empty name asks for while the first letters are typed', async () => {
    await open(stored({ name: '' }));
    for (const [width, size] of [
      [320, 100],
      [390, 200],
    ]) {
      await enlarge(width, size);
      const height = () => field('name').bottom - field('name').top;
      const before = height();
      await type('name', 'K');
      expect(height()).withContext(`${width} at ${size} %`).toBe(before);
      await type('name', '');
      (document.activeElement as HTMLElement).blur();
      await page.drawn();
    }
  });

  it('lets what a bean is for follow right behind a roaster of two lines', async () => {
    await open(
      stored({
        name: 'Ethiopia Gesha',
        roaster: 'Kleine Trommelrösterei am Hafen von Husum',
        bean_roasting_type: 'FILTER',
      }),
    );
    await enlarge(320, 100);
    const [roaster, type] = page
      .all('app-detail-head .part')
      .map((part) => [...part.getClientRects()]);
    expect(roaster.length).toBeGreaterThan(1);
    expect(type[0].top).toBeCloseTo(roaster.at(-1).top, 0);
  });

  it('has the stars 44 apart', async () => {
    await open(stored());
    const [first, second] = page
      .all('app-star-rating button')
      .map((star) => page.place(star));
    expect(second.from - first.from).toBe(44);
  });

  it('gives a green bean the same look, a new one without a picture', async () => {
    page.host.form.set({
      green: ingestGreenBean(
        JSON.stringify({
          name: 'Kenia roh',
          date: DAY,
          config: { uuid: 'raw', unix_timestamp: 1 },
        }),
      ),
    });
    await page.drawn();
    expect(
      page.find('app-detail-head app-thumb ion-icon').getAttribute('name'),
    ).toBe('beanconqueror-nodo-sack');
    expect([field('date').from, field('date').to]).toEqual([32, 358]);
  });
});
