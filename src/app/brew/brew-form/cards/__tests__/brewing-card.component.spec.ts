import { Component, signal, ViewEncapsulation } from '@angular/core';

import type { FieldView } from '../../../../../stores/brews/field-view';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonsIn, tap } from '../../../../../test-utils/tap';
import type { MachineLine } from '../../../machines/machine-face';
import type { Told } from '../../told';
import { BrewingCardComponent } from '../brewing-card.component';
import type { WebhookLine } from '../webhook-line';

/** What a phone of 390 leaves between its edges. */
const PHONE = 358;

const PLACE: MachineLine = {
  title: 'Steuern · Platz 12 · Gentle & Sweet',
  below: ['Die App stoppt bei ', { number: '36', unit: 'g' }],
  state: 'an',
  warn: false,
  said: 'Steuern, Platz 12, Gentle & Sweet, Die App stoppt bei 36 g, Sanremo YOU an',
};
const AWAY: MachineLine = {
  title: 'Sanremo YOU',
  below: 'Start und Stopp von Hand',
  state: 'nicht erreichbar',
  warn: true,
  said: 'Sanremo YOU, Start und Stopp von Hand, nicht erreichbar',
};
const WEBHOOK: WebhookLine = {
  title: ['Webhook stoppt bei ', { number: '36', unit: 'g' }],
  below: 'schaltet den smarten Stecker',
};
const PROFILE: FieldView = {
  key: 'pressure_profile',
  label: 'BREW_DATA_PRESSURE_PROFILE',
  text: 'Preinfusion 8 s, dann 9 bar',
  from: 'own',
  state: 'open',
  fresh: false,
  tools: [],
};

@Component({
  imports: [BrewingCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-brewing-card
      [machine]="machine()"
      [webhook]="webhook()"
      [profile]="profile()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly machine = signal<MachineLine | undefined>(PLACE);
  public readonly webhook = signal<WebhookLine | undefined>(undefined);
  public readonly profile = signal<FieldView | undefined>(undefined);
  public readonly told: Told[] = [];
}

describe('BrewingCardComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  async function show(
    parts: Partial<Record<'machine' | 'webhook' | 'profile', unknown>>,
  ): Promise<void> {
    page.host.machine.set(parts.machine as MachineLine);
    page.host.webhook.set(parts.webhook as WebhookLine);
    page.host.profile.set(parts.profile as FieldView);
    await page.drawn();
  }

  const names = () => buttonsIn(page.find('.page')).map(({ name }) => name);
  const signs = () =>
    page
      .all('.sign')
      .map((sign) => (sign as HTMLElement & { name: string }).name);

  describe('with the row of the machine alone', () => {
    it('is that row with its sign, as high as a row of two lines', () => {
      expect(page.place('app-brewing-card')).toEqual({
        from: 0,
        to: PHONE,
        top: 0,
        bottom: 56,
      });
      expect(page.all('h2').length).toBe(0);
      expect(signs()).toEqual(['beanconqueror-nodo-coffee-maker']);
      expect(names()).toEqual([PLACE.said]);
    });

    it('says what it is about, as no heading does', () => {
      const card = page.find('[role="group"]');
      expect(card.ariaLabel).toBe('Brühen');
    });

    it('leads to the sheet of the machine', () => {
      tap(page.find('.page'), PLACE.said);

      expect(page.host.told).toEqual([{ do: 'open', sheet: 'machine' }]);
    });

    it('shows a warning in place of its sign while the machine is away', async () => {
      await show({ machine: AWAY });

      expect(signs()).toEqual(['warning-outline']);
      expect(names()).toEqual([AWAY.said]);
    });
  });

  it('has a row for the webhook, below that of a machine that stops nothing', async () => {
    await show({ machine: PLACE, webhook: WEBHOOK });

    expect(names()).toEqual([
      PLACE.said,
      'Webhook stoppt bei 36 g, schaltet den smarten Stecker',
    ]);
    expect(signs()[1]).toBe('power-outline');

    tap(page.find('.page'), names()[1]);
    expect(page.host.told).toEqual([{ do: 'open', sheet: 'webhook' }]);
  });

  describe('with the field for the profile', () => {
    beforeEach(() => show({ machine: PLACE, profile: PROFILE }));

    it('has a heading, and its rows and its field stand at the edge of that', () => {
      const { from } = page.place('h2 ion-icon');
      expect(from).toBe(12);
      expect(page.find('h2').innerText.trim()).toBe('Brühen');
      expect(page.place('app-choice-row').from).toBe(from);
      expect(page.place('app-cell').from).toBe(from);
      expect(page.place('app-cell').to).toBe(PHONE - from);
      expect(signs()).toEqual([]);
    });

    it('is named by its heading', () => {
      const card = page.find('[role="group"]');
      expect(card.ariaLabel).toBeNull();
      expect(card.getAttribute('aria-labelledby')).toBe(page.find('h2').id);
    });

    it('has the rows first and the field last, also where the machine has no row', async () => {
      const { bottom } = page.place('app-choice-row');
      expect(page.place('app-cell').top).toBeGreaterThan(bottom);

      await show({ profile: PROFILE });
      expect(page.all('app-choice-row').length).toBe(0);
      expect(page.place('app-cell').top).toBeGreaterThan(
        page.place('h2').bottom,
      );
    });

    it('hands on what the field tells', async () => {
      await show({
        profile: {
          ...PROFILE,
          text: 'https://example.org/9-bar',
          tools: ['link'],
        },
      });

      tap(page.find('app-profile-field'), 'Seite öffnen');

      expect(page.host.told).toEqual([{ do: 'link' }]);
    });
  });

  for (const [width, textSize] of [
    [288, 100],
    [288, 200],
    [PHONE, 200],
  ] as const) {
    for (const dir of ['ltr', 'rtl'] as const) {
      it(`keeps all of it in its card at ${width} and ${textSize} % (${dir})`, async () => {
        page.host.dir.set(dir);
        await show({ machine: AWAY, webhook: WEBHOOK, profile: PROFILE });
        await page.resize(width, textSize);

        expect(page.all('app-choice-row').length).toBe(2);
        for (const part of page.all('app-choice-row *, app-cell, h2')) {
          const { from, to } = page.place(part);
          expect(from).withContext(part.className).toBeGreaterThanOrEqual(0);
          expect(to).withContext(part.className).toBeLessThanOrEqual(width);
        }
        for (const button of page.all('app-choice-row button')) {
          const { top, bottom } = page.place(button);
          expect(bottom - top).toBeGreaterThanOrEqual(44);
        }
      });
    }
  }
});
