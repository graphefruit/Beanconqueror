import { ComponentFixture, TestBed } from '@angular/core/testing';

import { StatisticPageId } from '../../../stores/statistics/statistic-card-rules';
import {
  configureStatistics,
  StatisticTestBed,
  useEnglishMonths,
} from '../../../test-utils/statistic-test-setup';
import { StatisticSectionComponent } from '../section/statistic-section.component';

describe('StatisticSectionComponent', () => {
  useEnglishMonths();

  let bed: StatisticTestBed;
  let fixture: ComponentFixture<StatisticSectionComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map(
      (node) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    );
  }

  async function render(page: StatisticPageId, preview = false): Promise<void> {
    fixture = TestBed.createComponent(StatisticSectionComponent);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('base', '/home/profile/statistic');
    fixture.componentRef.setInput('preview', preview);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  }

  beforeEach(() => {
    bed = configureStatistics();
  });

  afterEach(() =>
    (fixture?.nativeElement as HTMLElement | undefined)?.remove(),
  );

  it('shows the cards of a page in their order, each with its title as a heading', async () => {
    await render('beans');

    const headings = [
      ...element().querySelectorAll('app-statistic-card [role=heading]'),
    ];
    expect(headings.map((heading) => heading.textContent?.trim())).toEqual([
      'Beans by Country',
      'Beans by Processing',
      'Beans by Roaster',
      'Average Bean Rating by Country',
    ]);
    expect(headings[0].getAttribute('aria-level')).toBe('2');
    // The heading of a section, larger and stronger than the names it leads.
    element().style.setProperty('--bq-type-section', '20px');
    expect(getComputedStyle(headings[0]).fontSize).toBe('20px');
    expect(getComputedStyle(headings[0]).fontWeight).toBe('700');
    // Each word a box, so only a word wider than its line is hyphenated.
    expect(
      [...headings[3].querySelectorAll('.bq-word')].map(
        (word) => word.textContent,
      ),
    ).toEqual(['Average', 'Bean', 'Rating', 'by', 'Country']);
    expect(texts('app-statistic-card .say')[0]).toBe(
      '41 beans from 2 countries, most from Kenya (2).',
    );
    expect(element().querySelector('canvas')).toBeNull();
  });

  it('works out only the cards that are shown', async () => {
    await bed.change({
      statistics: { cards: { 'beans.processing': { pos: 2, on: false } } },
    });
    await render('beans');

    expect(bed.store.charts['beans.processing']).not.toHaveBeenCalled();
    expect(bed.store.charts['beans.country']).toHaveBeenCalled();
    expect(bed.store.charts['brews.total']).not.toHaveBeenCalled();
    expect(texts('ion-list.customize ion-label')).toEqual([
      'Customize Beans 3 of 4 cards',
    ]);
  });

  it('says so when every card of a page is off, and keeps the way to customize it', async () => {
    await bed.change({
      statistics: {
        cards: {
          'preps.usage': { pos: 1, on: false },
          'preps.timeline': { pos: 2, on: false },
        },
      },
    });
    await render('preps');

    expect(texts('.empty')).toEqual(['All cards of this page are off.']);
    expect(element().querySelector('app-statistic-card')).toBeNull();
    expect(texts('ion-list.customize ion-label')).toEqual([
      'Customize Preparations 0 of 2 cards',
    ]);
  });

  it('shows the numbers of General with their units written out for screen readers', async () => {
    await render('general');

    const values = [...element().querySelectorAll('.values li')];
    expect(values.length).toBe(8);
    expect(values[2].textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Total beans ground 3 kg3 kilograms',
    );
    expect(values[2].querySelector('.value')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(bed.store.general['general.photos']).toHaveBeenCalled();
  });

  it('counts the beans of the period by their date, with the period above', async () => {
    await render('beans');

    expect(element().querySelector('app-statistic-range-row')).not.toBeNull();
    expect(texts('app-statistic-range-row p')).toEqual([
      'All time · since March 2025',
      'by roast date',
    ]);
    const choice = element().querySelector('[role=radiogroup]');
    expect(choice?.getAttribute('aria-labelledby')).toBe(
      'statistic-which-beans',
    );
    // Said once, as the name of the group.
    expect(
      element()
        .querySelector('#statistic-which-beans')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(texts('[role=radio]')).toEqual(['In the period', 'In stock']);
  });

  it('keeps the choice of the available beans, shows their stock instead of the period and says so', async () => {
    await render('beans');
    const available =
      element().querySelectorAll<HTMLElement>('[role=radio]')[1];
    available.focus();

    available.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(bed.change).toHaveBeenCalledOnceWith({
      statistics: { bean_scope: 'active' },
    });
    expect(element().querySelector('app-statistic-range-row')).toBeNull();
    expect(texts('ion-list.stock .stock-value')).toEqual([
      '23 beans · 3.4 kg23 beans, 3.4 kilograms,',
    ]);
    expect(texts('ion-list.stock p')).toEqual(['not archived, not frozen']);
    expect(bed.heard).toEqual([
      'In stock: 23 beans, 3.4 kilograms, not archived, not frozen. The period does not apply here.',
    ]);
    expect(document.activeElement).toBe(
      element().querySelectorAll('[role=radio]')[1],
    );

    element().querySelectorAll<HTMLElement>('[role=radio]')[1].click();
    await fixture.whenStable();
    expect(bed.change).toHaveBeenCalledTimes(1);

    element().querySelectorAll<HTMLElement>('[role=radio]')[0].click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(bed.heard[1]).toBe(
      'In the period: 41 beans, All time, since March 2025, by roast date.',
    );
  });

  it('takes the last choice of beans while the one before is still being saved', async () => {
    await render('beans');
    const saves: ((saved: boolean) => void)[] = [];
    bed.change.and.callFake(
      () => new Promise<boolean>((resolve) => saves.push(resolve)),
    );
    const radios = () =>
      element().querySelectorAll<HTMLElement>('[role=radio]');

    radios()[1].click();
    await fixture.whenStable();
    expect(radios()[1].getAttribute('aria-checked')).toBe('true');

    radios()[0].click();
    await fixture.whenStable();
    expect(bed.change.calls.allArgs()).toEqual([
      [{ statistics: { bean_scope: 'active' } }],
      [{ statistics: { bean_scope: 'range' } }],
    ]);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    saves.forEach((save) => save(true));
  });

  it('counts all time on the pages of brews since the first brew, on General also since the first bean', async () => {
    await render('brews');

    expect(texts('app-statistic-range-row p')).toEqual([
      'All time · since June 2020',
    ]);

    fixture.componentRef.setInput('page', 'general');
    await fixture.whenStable();

    expect(texts('app-statistic-range-row p')).toEqual([
      'All time · since March 2019',
    ]);
  });

  it('shows only the cards in the preview, their tables closed', async () => {
    await render('brews', true);

    expect(element().querySelector('app-statistic-range-row')).toBeNull();
    expect(element().querySelector('ion-list.customize')).toBeNull();
    expect(element().querySelector('.table-toggle')).toBeNull();
    expect(element().querySelectorAll('app-statistic-card').length).toBe(3);
  });

  describe('a card', () => {
    it('opens its values as a real table and closes it again', async () => {
      await render('brews');
      const toggle = element().querySelector<HTMLElement>(
        'app-statistic-card .table-toggle',
      );
      expect(toggle?.getAttribute('aria-expanded')).toBe('false');
      expect(toggle?.getAttribute('aria-label')).toBe('Total brews as a table');
      expect(element().querySelector('table')).toBeNull();

      toggle?.click();
      await fixture.whenStable();

      expect(toggle?.getAttribute('aria-expanded')).toBe('true');
      const table = element().querySelector('table');
      expect(toggle?.getAttribute('aria-controls')).toBe(
        table?.parentElement?.id ?? '',
      );
      expect(
        [...(table?.querySelectorAll('thead th') ?? [])].map((th) =>
          th.getAttribute('scope'),
        ),
      ).toEqual(['col', 'col']);
      expect(table?.querySelector('tbody th')?.getAttribute('scope')).toBe(
        'row',
      );
      expect(table?.querySelector('caption')?.textContent?.trim()).toBe(
        'Total brews',
      );

      toggle?.click();
      await fixture.whenStable();
      expect(element().querySelector('table')).toBeNull();
    });

    it('hides its picture and says each bar with its unit', async () => {
      await render('beans');
      const card = element().querySelector('app-statistic-card');
      expect(card?.querySelector('.track')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(
        card?.querySelector('.bars li .visually-hidden')?.textContent,
      ).toBe(', 2 beans');
      const rating = element().querySelectorAll('app-statistic-card')[3];
      expect(
        rating.querySelector('.bar-value')?.getAttribute('aria-hidden'),
      ).toBe('true');
      expect(
        rating.querySelector('.bars li .visually-hidden')?.textContent,
      ).toBe(', 4 of 5 stars');
    });

    it('shows small series of the methods over time', async () => {
      await render('preps');
      const history = element().querySelectorAll('app-statistic-card')[1];
      expect(history.querySelector('.series-name')?.textContent).toBe('V60');
      expect(
        history.querySelector('.series .visually-hidden')?.textContent,
      ).toBe('V60: 7 brews of 2026, all in March.');
    });

    it('takes the level of its title from the page', async () => {
      fixture = TestBed.createComponent(StatisticSectionComponent);
      fixture.componentRef.setInput('page', 'mills');
      fixture.componentRef.setInput('base', '/home/profile/statistic');
      fixture.componentRef.setInput('level', 3);
      await fixture.whenStable();
      expect(
        element()
          .querySelector('app-statistic-card [role=heading]')
          ?.getAttribute('aria-level'),
      ).toBe('3');
    });
  });
});
