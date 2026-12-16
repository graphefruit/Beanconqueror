import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { RatingScaleComponent } from '../rating-scale.component';

describe('RatingScaleComponent', () => {
  let harness: SectionHarness<RatingScaleComponent>;
  let brews: { rating: number }[];
  let beans: { rating: number }[];

  beforeEach(() => {
    brews = [];
    beans = [];
    harness = new SectionHarness(RatingScaleComponent, [
      { provide: UIBrewStorage, useValue: { getRawEntries: () => brews } },
      { provide: UIBeanStorage, useValue: { getRawEntries: () => beans } },
    ]);
    harness.configure();
    harness.inputs = { kind: 'brew' };
  });

  const brewRating = () => harness.t('PAGE_SETTINGS_BREW_RATING');
  const warning = () =>
    harness.element.querySelector('[id="brew.ratingWarning"]');
  const buttons = () => [
    ...harness.element.querySelectorAll<HTMLElement>('.pending ion-button'),
  ];

  it('shows the scale the stored maximum and step make up, and how it looks', async () => {
    harness.given({ brew_rating: 5, brew_rating_steps: 0.5 });
    await harness.render();

    const row = harness.choiceRow(brewRating());
    expect(row?.getAttribute('aria-label')).toBe(
      `${brewRating()}, ${harness.t('SETTINGS_RATING.STARS_5_HALF')}`,
    );
    expect(row?.getAttribute('aria-describedby')).toContain(
      'brew.rating-description',
    );
    expect(
      harness.element.querySelector('[id="brew.rating-description"]')
        ?.textContent,
    ).toContain(harness.t('SETTINGS_RATING.SHOWN_AS_STARS', { sample: '4.5' }));
    expect(harness.stepper(harness.t('SETTINGS_RATING.MAX'))).toBeUndefined();
  });

  it('offers the scales with how each looks, the stored one marked', async () => {
    await harness.render();

    await harness.choose(brewRating());

    const { options, value } = harness.offered();
    expect(options.map((option) => option.value)).toEqual([
      'stars5',
      'stars5Half',
      'points10',
      'points100',
      'custom',
    ]);
    expect(value).toBe('stars5');
    expect((options[3] as { hint?: string }).hint).toBe(
      harness.t('SETTINGS_RATING.SHOWN_AS', { sample: '90/100' }),
    );
  });

  it('stores a higher scale at once', async () => {
    brews = [{ rating: 4 }];
    await harness.render();

    await harness.choose(brewRating(), 'points10');

    expect(harness.stored().brew_rating).toBe(10);
    expect(harness.stored().brew_rating_steps).toBe(1);
    expect(warning()).toBeNull();
  });

  it('asks before a lower scale hides ratings, and keeps them stored', async () => {
    harness.given({ brew_rating: 10, brew_rating_steps: 1 });
    brews = [{ rating: 8 }, { rating: 9 }, { rating: 3 }];
    await harness.render();

    await harness.choose(brewRating(), 'stars5');

    expect(harness.stored().brew_rating).toBe(10);
    expect(warning()?.textContent).toBe(
      harness.t('SETTINGS_RATING.BREWS_ABOVE', { max: '5', count: '2' }),
    );
    expect(
      harness.choiceRow(brewRating())?.getAttribute('aria-describedby'),
    ).toContain('brew.ratingWarning');

    buttons()[0].click();
    await harness.settle();
    await harness.fixture.whenStable();

    expect(harness.stored().brew_rating).toBe(5);
    expect(warning()).toBeNull();
  });

  it('keeps the scale when lowering is cancelled', async () => {
    harness.given({ brew_rating: 100, brew_rating_steps: 1 });
    brews = [{ rating: 80 }];
    await harness.render();

    await harness.choose(brewRating(), 'points10');
    buttons()[1].click();
    await harness.settle();

    expect(harness.stored().brew_rating).toBe(100);
    expect(warning()).toBeNull();
  });

  it('lowers at once when nothing is rated above', async () => {
    harness.given({ brew_rating: 10, brew_rating_steps: 1 });
    brews = [{ rating: 5 }];
    await harness.render();

    await harness.choose(brewRating(), 'stars5Half');

    expect(harness.stored().brew_rating).toBe(5);
    expect(harness.stored().brew_rating_steps).toBe(0.5);
  });

  describe('custom', () => {
    it('shows the maximum and the step of a scale of its own', async () => {
      harness.given({ brew_rating: 7, brew_rating_steps: 0.25 });
      await harness.render();

      expect(harness.choiceRow(brewRating())?.textContent).toContain(
        harness.t('SETTINGS_RATING.CUSTOM'),
      );
      expect(harness.stepper(harness.t('SETTINGS_RATING.MAX'))?.value).toBe(
        '7',
      );
      const steps = harness.choiceRow(
        harness.t('PAGE_SETTINGS_BREW_RATING_STEPS'),
      );
      expect(steps?.textContent).toContain('0.25');

      await harness.choose(harness.t('PAGE_SETTINGS_BREW_RATING_STEPS'), 0.1);
      expect(harness.stored().brew_rating_steps).toBe(0.1);
      expect(harness.stored().brew_rating).toBe(7);
    });

    it('opens the maximum and the step when custom is chosen', async () => {
      await harness.render();

      await harness.choose(brewRating(), 'custom');

      expect(harness.stored().brew_rating).toBe(5);
      expect(harness.stepper(harness.t('SETTINGS_RATING.MAX'))).toBeDefined();
      expect(harness.choiceRow(brewRating())?.getAttribute('aria-label')).toBe(
        `${brewRating()}, ${harness.t('SETTINGS_RATING.CUSTOM')}`,
      );
    });

    it('closes its own maximum and step when a scale is chosen again', async () => {
      harness.given({ brew_rating: 5, brew_rating_steps: 0.5 });
      await harness.render();
      await harness.choose(brewRating(), 'custom');

      await harness.choose(brewRating(), 'points100');

      expect(harness.stored().brew_rating).toBe(100);
      expect(harness.stepper(harness.t('SETTINGS_RATING.MAX'))).toBeUndefined();
      expect(harness.choiceRow(brewRating())?.getAttribute('aria-label')).toBe(
        `${brewRating()}, ${harness.t('SETTINGS_RATING.POINTS_100')}`,
      );
    });

    it('asks before a typed lower maximum hides ratings', async () => {
      harness.given({ brew_rating: 20, brew_rating_steps: 0.5 });
      brews = [{ rating: 15 }];
      await harness.render();

      await harness.typeInto(
        harness.stepper(harness.t('SETTINGS_RATING.MAX')),
        '12',
      );
      expect(harness.stored().brew_rating).toBe(20);
      expect(warning()).not.toBeNull();

      await harness.typeInto(
        harness.stepper(harness.t('SETTINGS_RATING.MAX')),
        '30',
      );
      expect(harness.stored().brew_rating).toBe(30);
      expect(warning()).toBeNull();
    });
  });

  it('sets the scale of beans in their own fields', async () => {
    harness.inputs = { kind: 'bean' };
    harness.given({ bean_rating: 10, bean_rating_steps: 1 });
    beans = [{ rating: 9 }];
    brews = [{ rating: 1 }];
    await harness.render();
    const name = harness.t('PAGE_SETTINGS_BEAN_RATING');

    expect(harness.choiceRow(name)?.id).toBe('beans.rating');
    await harness.choose(name, 'stars5');

    expect(
      harness.element.querySelector('[id="beans.ratingWarning"]')?.textContent,
    ).toBe(harness.t('SETTINGS_RATING.BEANS_ABOVE', { max: '5', count: '1' }));
    expect(harness.stored().brew_rating).toBe(harness.initial.brew_rating);
  });
});
