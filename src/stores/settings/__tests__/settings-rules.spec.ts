import { BluetoothTypes } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { DEFAULT_GRAPH_COLORS } from '../../../data/defaultGraphColors';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { VISUALIZER_SERVER_ENUM } from '../../../enums/settings/visualizerServer';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { beanCardSource } from '../../beans/bean-field-rows-rules';
import { brewCardSource } from '../../brews/brew-card-rules';
import {
  DEFAULT_BREW_FIELD_ORDER,
  readBrewFieldOrder,
} from '../../brews/brew-field-order-rules';
import {
  cardLevelSections,
  CardLevelSource,
} from '../../core/card-level-rules';
import { DeepReadonly } from '../../core/read-only';
import {
  aiProviderChange,
  applyPatch,
  forgottenDevice,
  graphColorReset,
  isPlainHttpUrl,
  modelPlaceholder,
  newInstallationSettings,
  normalizedVisualizerUrl,
  notUploadedToVisualizer,
  repairImportedSettings,
  resetFilters,
  storedLanguage,
  visualizerServerChange,
  webhookDefaultWeight,
  webhookLag,
  webhookLearns,
  webhookTarget,
  webhookUrlWithScheme,
  withPatch,
} from '../settings-rules';

function plain(fields: Partial<ISettings> = {}): ISettings {
  return JSON.parse(
    JSON.stringify(Object.assign(new Settings(), fields)),
  ) as ISettings;
}

function filtered(): ISettings {
  const settings = plain({ brew_rating: 10, bean_rating: 8 });
  settings.brew_filter.OPEN.favourite = true;
  settings.bean_filter.OPEN.favourite = true;
  settings.bean_filter_selection.OPEN.favourite = true;
  settings.bean_sort.OPEN.sort_after = BEAN_SORT_AFTER.NAME;
  return settings;
}

describe('settings rules', () => {
  // The sync knows a new device by these values (first binding to an
  // account), so they are named in one place.
  describe('newInstallationSettings', () => {
    it('keeps the display on and sorts the brew fields by topic', () => {
      const created = withPatch<ISettings>(plain(), newInstallationSettings());

      expect(created.wake_lock).toBeTrue();
      expect(readBrewFieldOrder(created.brew_order)).toEqual([
        ...DEFAULT_BREW_FIELD_ORDER,
      ]);
    });

    it('starts a brew with the last one, without what was measured in it', () => {
      const before = plain();

      const created = withPatch<ISettings>(plain(), newInstallationSettings());

      expect(created.manage_parameters).toEqual({
        ...before.manage_parameters,
        set_last_coffee_brew: true,
      });
      expect(created.default_last_coffee_parameters).toEqual({
        ...before.default_last_coffee_parameters,
        brew_time: false,
        coffee_blooming_time: false,
        coffee_first_drip_time: false,
        brew_beverage_quantity: false,
      });
    });

    it('repeats no rating and no note', () => {
      const created = withPatch<ISettings>(plain(), newInstallationSettings());

      expect(created.repeat_coffee_parameters).toEqual({
        ...plain().repeat_coffee_parameters,
        rating: false,
        note: false,
      });
    });

    it('starts both cards with five of six values in standard', () => {
      const created = withPatch<ISettings>(plain(), newInstallationSettings());
      const standardOf = <K extends string>(source: CardLevelSource<K>) =>
        cardLevelSections(source)
          .find(({ group }) => group === 'standard')
          .rows.map(({ key }) => key)
          .sort();

      expect(standardOf(brewCardSource(created, false))).toEqual([
        'brew_beverage_quantity',
        'brew_temperature',
        'brew_time',
        'grind_size',
        'rating',
      ]);
      // An espresso has its beverage in compact and no water.
      expect(standardOf(brewCardSource(created, true))).toEqual([
        'brew_temperature',
        'brew_time',
        'grind_size',
        'rating',
      ]);
      expect(standardOf(beanCardSource(created))).toEqual([
        'aromatics',
        'bean_roasting_type',
        'rating',
        'roast_range',
        'roaster',
      ]);
      const over = [
        ...cardLevelSections(brewCardSource(created, false)),
        ...cardLevelSections(brewCardSource(created, true)),
        ...cardLevelSections(beanCardSource(created)),
      ].filter(({ count, max }) => count > (max ?? count));
      expect(over).toEqual([]);
    });

    it('gives a new copy each time', () => {
      const first = newInstallationSettings();
      first.brew_order.fields.reverse();

      expect(newInstallationSettings().brew_order.fields[0]).toBe(
        DEFAULT_BREW_FIELD_ORDER[0],
      );
    });
  });

  describe('withPatch', () => {
    it('merges nested fields and keeps the objects the patch leaves out', () => {
      const settings = plain() as DeepReadonly<ISettings>;

      const shown = withPatch(settings, {
        wake_lock: true,
        graph: { FILTER: { weight: false } },
      });

      expect(shown.wake_lock).toBeTrue();
      expect(shown.graph.FILTER.weight).toBeFalse();
      expect(shown.graph.FILTER.calc_flow).toBe(
        settings.graph.FILTER.calc_flow,
      );
      expect(shown.graph.ESPRESSO).toBe(settings.graph.ESPRESSO);
      expect(shown.statistics).toBe(settings.statistics);
      expect(settings.graph.FILTER.weight).toBeTrue();
    });

    it('replaces a range as a whole', () => {
      const shown = withPatch(plain() as DeepReadonly<ISettings>, {
        graph_pressure: { lower: 1, upper: 9 },
      });

      expect(shown.graph_pressure).toEqual({ lower: 1, upper: 9 });
    });
  });

  describe('applyPatch', () => {
    it('writes nested fields into the settings', () => {
      const draft = plain();
      const statistics = draft.statistics;

      applyPatch(draft, { statistics: { show_archived_mills: true } });

      expect(draft.statistics).toBe(statistics);
      expect(draft.statistics.show_archived_mills).toBeTrue();
    });

    for (const patch of [
      { brew_rating: 20 },
      { bean_rating: 20 },
      { best_brew: true },
    ]) {
      it(`shows all brews and beans again after ${Object.keys(patch)[0]} changed`, () => {
        const draft = filtered();

        applyPatch(draft, patch);

        expect(draft.brew_filter.OPEN.favourite).toBeFalse();
        expect(draft.bean_filter.OPEN.favourite).toBeFalse();
        expect(draft.bean_filter_selection.OPEN.favourite).toBeFalse();
        expect(draft.brew_filter.OPEN.rating.upper).toBe(draft.brew_rating);
        expect(draft.bean_filter.OPEN.rating.upper).toBe(draft.bean_rating);
        expect(draft.bean_sort.OPEN.sort_after).toBe(BEAN_SORT_AFTER.NAME);
      });
    }

    it('also resets the bean sort when bean freezing is switched', () => {
      const draft = filtered();

      applyPatch(draft, { freeze_coffee_beans: true });

      expect(draft.freeze_coffee_beans).toBeTrue();
      expect(draft.bean_filter.OPEN.favourite).toBeFalse();
      expect(draft.bean_sort.OPEN.sort_after).toBe(BEAN_SORT_AFTER.UNKOWN);
      expect(draft.bean_sort_selection.OPEN.sort_after).toBe(
        BEAN_SORT_AFTER.UNKOWN,
      );
    });

    it('leaves the filters for other settings', () => {
      const draft = filtered();

      applyPatch(draft, { wake_lock: true });

      expect(draft.brew_filter.OPEN.favourite).toBeTrue();
    });
  });

  it('empties key, model and address for another AI provider', () => {
    expect(aiProviderChange(AI_PROVIDER_ENUM.OPENAI)).toEqual({
      ai_provider: AI_PROVIDER_ENUM.OPENAI,
      cloud_ai_api_key: '',
      cloud_ai_model: '',
      cloud_ai_base_url: '',
    });
  });

  it('suggests a model of each provider', () => {
    expect(modelPlaceholder(AI_PROVIDER_ENUM.OPENAI)).toBe('gpt-4o-mini');
    expect(modelPlaceholder(AI_PROVIDER_ENUM.GOOGLE)).toBe('gemini-2.0-flash');
    expect(modelPlaceholder(AI_PROVIDER_ENUM.ANTHROPIC)).toBe(
      'claude-haiku-5-5',
    );
    expect(modelPlaceholder(AI_PROVIDER_ENUM.MISTRAL)).toBe(
      'mistral-small-latest',
    );
    expect(modelPlaceholder(AI_PROVIDER_ENUM.OPENROUTER)).toBe(
      'openai/gpt-4o-mini',
    );
    expect(modelPlaceholder(AI_PROVIDER_ENUM.CUSTOM)).toBe('model-name');
    expect(modelPlaceholder(AI_PROVIDER_ENUM.NO_PROVIDER)).toBe('');
  });

  describe('visualizer address', () => {
    it('is the one of visualizer.coffee for that server', () => {
      expect(
        visualizerServerChange(VISUALIZER_SERVER_ENUM.VISUALIZER, 'http://x'),
      ).toEqual({
        visualizer_server: VISUALIZER_SERVER_ENUM.VISUALIZER,
        visualizer_url: 'https://visualizer.coffee/',
      });
    });

    it('stays for another server and ends with a slash', () => {
      expect(
        visualizerServerChange(VISUALIZER_SERVER_ENUM.CUSTOM, 'http://x'),
      ).toEqual({
        visualizer_server: VISUALIZER_SERVER_ENUM.CUSTOM,
        visualizer_url: 'http://x/',
      });
    });

    it('is visualizer.coffee when emptied', () => {
      expect(normalizedVisualizerUrl('')).toBe('https://visualizer.coffee/');
      expect(normalizedVisualizerUrl('http://x/')).toBe('http://x/');
      expect(normalizedVisualizerUrl('http://x')).toBe('http://x/');
    });
  });

  describe('webhook address', () => {
    it('gets http:// when the scheme is left out', () => {
      expect(webhookUrlWithScheme(' 192.168.1.50/relay ')).toBe(
        'http://192.168.1.50/relay',
      );
    });

    it('stays when it has a scheme or is empty', () => {
      expect(webhookUrlWithScheme('https://plug/off')).toBeUndefined();
      expect(webhookUrlWithScheme('  ')).toBeUndefined();
      expect(webhookUrlWithScheme(undefined)).toBeUndefined();
    });

    it('is plain http only with http://', () => {
      expect(isPlainHttpUrl(' http://plug')).toBeTrue();
      expect(isPlainHttpUrl('https://plug')).toBeFalse();
      expect(isPlainHttpUrl(undefined)).toBeFalse();
    });
  });

  describe('graph colors', () => {
    it('resets one graph', () => {
      const colors = plain().graph_colors;

      expect(graphColorReset(colors, 'pressure')).toEqual({
        graph_colors: { pressure: DEFAULT_GRAPH_COLORS.pressure },
      });
    });

    it('sets all defaults when none were stored', () => {
      expect(graphColorReset(undefined, 'pressure')).toEqual({
        graph_colors: JSON.parse(
          JSON.stringify(DEFAULT_GRAPH_COLORS),
        ) as ISettings['graph_colors'],
      });
    });
  });

  it('forgets each kind of device', () => {
    expect(forgottenDevice(BluetoothTypes.SCALE)).toEqual({
      scale_id: '',
      scale_type: null,
    });
    expect(forgottenDevice(BluetoothTypes.PRESSURE)).toEqual({
      pressure_id: '',
      pressure_type: null,
    });
    expect(forgottenDevice(BluetoothTypes.TEMPERATURE)).toEqual({
      temperature_id: '',
      temperature_type: null,
    });
    expect(forgottenDevice(BluetoothTypes.TDS)).toEqual({
      refractometer_id: '',
      refractometer_type: null,
    });
    expect(forgottenDevice(BluetoothTypes.MACHINE)).toEqual({});
  });

  it('uploads the brews with a graph that visualizer.coffee does not have', () => {
    const brews = [
      { flow_profile: 'a', customInformation: { visualizer_id: '' } },
      { flow_profile: 'b', customInformation: { visualizer_id: 'v1' } },
      { flow_profile: '', customInformation: { visualizer_id: '' } },
      // Stored by an older version, without the custom information.
      { flow_profile: 'c' },
    ];

    expect(notUploadedToVisualizer(brews)).toEqual([brews[0], brews[3]]);
  });

  it('skips stored brews that are no object when counting the uploads', () => {
    const brews: unknown[] = [
      null,
      'broken',
      { flow_profile: 'a', customInformation: null },
    ];

    expect(notUploadedToVisualizer(brews)).toEqual([brews[2]]);
  });

  describe('resetFilters', () => {
    // The roasted beans of an archived or deleted green bean reset the filters
    // like the legacy settings did: both lists, for the highest ratings.
    it('leaves the brew and bean filters as the legacy reset does', () => {
      const legacy = Object.assign(new Settings(), filtered());
      legacy.resetFilter();
      const settings = filtered();

      resetFilters(settings);

      expect(settings.brew_filter).toEqual(plain(legacy).brew_filter);
      expect(settings.bean_filter).toEqual(plain(legacy).bean_filter);
      expect(settings.bean_filter_selection).toEqual(
        plain(legacy).bean_filter_selection,
      );
      expect(settings.brew_filter.OPEN.rating.upper).toBe(10);
      expect(settings.bean_filter.OPEN.rating.upper).toBe(8);
      expect(settings.bean_sort.OPEN.sort_after).toBe(BEAN_SORT_AFTER.NAME);
    });
  });

  describe('repairImportedSettings', () => {
    it('sets rating steps of 1 where there are none and resets the filters', () => {
      const settings = filtered();
      settings.brew_rating_steps = null;
      settings.bean_rating_steps = undefined;

      repairImportedSettings(settings);

      expect(settings.brew_rating_steps).toBe(1);
      expect(settings.bean_rating_steps).toBe(1);
      expect(settings.brew_filter.OPEN.favourite).toBeFalse();
      expect(settings.brew_filter.OPEN.rating.upper).toBe(10);
      expect(settings.bean_filter.OPEN.favourite).toBeFalse();
      expect(settings.bean_filter_selection.OPEN.favourite).toBeFalse();
      // Only bean freezing resets the sort.
      expect(settings.bean_sort.OPEN.sort_after).toBe(BEAN_SORT_AFTER.NAME);
    });

    it('keeps the rating steps the settings have', () => {
      const settings = plain({
        brew_rating_steps: 0.5,
        bean_rating_steps: 0.1,
      });

      repairImportedSettings(settings);

      expect(settings.brew_rating_steps).toBe(0.5);
      expect(settings.bean_rating_steps).toBe(0.1);
    });
  });
});

describe('webhookLag', () => {
  it('uses the learned lag', () => {
    expect(webhookLag({ learnedLagTime: 0.65 })).toBe(0.65);
  });

  it('keeps a stored 0 as 0 s, as the stop always read it', () => {
    // Installations before 0.5 s became the start value stored 0; their
    // predictive stop must not move.
    expect(webhookLag({ learnedLagTime: 0 })).toBe(0);
  });

  it('starts from half a second while nothing is stored', () => {
    expect(webhookLag(undefined)).toBe(0.5);
    expect(webhookLag({ learnedLagTime: undefined })).toBe(0.5);
    expect(webhookLag({ learnedLagTime: Number.NaN })).toBe(0.5);
    expect(webhookLag({ learnedLagTime: -1 })).toBe(0.5);
  });
});

describe('webhookLearns', () => {
  const shot = {
    webhook: { active: true, predictiveMode: true },
    baristaMode: false,
    called: true,
    machineHadWeight: false,
    frames: 12,
  };

  it('learns from a new brew whose stop the webhook predicted', () => {
    expect(webhookLearns(shot)).toBeTrue();
  });

  it('learns nothing in the barista mode, which does not use the webhook', () => {
    expect(webhookLearns({ ...shot, baristaMode: true })).toBeFalse();
  });

  it('learns nothing from a shot it was not called in, as one whose machine the app stops itself', () => {
    // Then the frames are those of the machine, not of the webhook.
    expect(webhookLearns({ ...shot, called: false })).toBeFalse();
  });

  it('learns nothing where the machine had a weight, too, as a Xenia for a script of its own', () => {
    // Then the first frame that is enough can be that of the script.
    expect(webhookLearns({ ...shot, machineHadWeight: true })).toBeFalse();
  });

  it('learns nothing without predictive mode, webhook or frames', () => {
    expect(
      webhookLearns({
        ...shot,
        webhook: { active: true, predictiveMode: false },
      }),
    ).toBeFalse();
    expect(
      webhookLearns({
        ...shot,
        webhook: { active: false, predictiveMode: true },
      }),
    ).toBeFalse();
    expect(webhookLearns({ ...shot, webhook: undefined })).toBeFalse();
    expect(webhookLearns({ ...shot, frames: 0 })).toBeFalse();
  });
});

describe('webhookDefaultWeight', () => {
  it('reads the default target weight in grams', () => {
    expect(webhookDefaultWeight({ defaultTargetWeight: 36 })).toBe(36);
  });

  it('reads the text that earlier versions stored from the field', () => {
    expect(webhookDefaultWeight({ defaultTargetWeight: '36.5' as never })).toBe(
      36.5,
    );
    expect(webhookDefaultWeight({ defaultTargetWeight: '36,5' as never })).toBe(
      36.5,
    );
  });

  it('is off (0) for nothing, 0, negative or no number', () => {
    expect(webhookDefaultWeight(undefined)).toBe(0);
    expect(webhookDefaultWeight({ defaultTargetWeight: 0 })).toBe(0);
    expect(webhookDefaultWeight({ defaultTargetWeight: -2 })).toBe(0);
    expect(webhookDefaultWeight({ defaultTargetWeight: '' as never })).toBe(0);
    expect(webhookDefaultWeight({ defaultTargetWeight: 'x' as never })).toBe(0);
  });
});

describe('webhookTarget', () => {
  const brew = {
    webhook: {
      active: true,
      url: 'http://192.168.1.50/relay/0?turn=off',
      defaultTargetWeight: 36,
    },
    baristaMode: false,
    machineEnds: false,
    quantity: 0,
  };

  it('stops a new brew at the default target weight', () => {
    expect(webhookTarget(brew)).toBe(36);
  });

  it('stops at the weight the brew was given', () => {
    expect(webhookTarget({ ...brew, quantity: 40 })).toBe(40);
  });

  it('never stops in the barista mode', () => {
    expect(webhookTarget({ ...brew, baristaMode: true })).toBe(0);
    expect(webhookTarget({ ...brew, baristaMode: true, quantity: 40 })).toBe(0);
  });

  it('stays out while the machine ends the shot', () => {
    expect(webhookTarget({ ...brew, machineEnds: true })).toBe(0);
  });

  it('stays out when switched off, without an address or a weight', () => {
    expect(
      webhookTarget({ ...brew, webhook: { ...brew.webhook, active: false } }),
    ).toBe(0);
    expect(
      webhookTarget({ ...brew, webhook: { ...brew.webhook, url: '  ' } }),
    ).toBe(0);
    expect(webhookTarget({ ...brew, webhook: undefined })).toBe(0);
    expect(
      webhookTarget({
        ...brew,
        webhook: { ...brew.webhook, defaultTargetWeight: 0 },
      }),
    ).toBe(0);
  });
});

describe('storedLanguage', () => {
  it('reads the language of the stored settings', () => {
    expect(storedLanguage([{ language: 'de' }])).toBe('de');
  });

  it('gives undefined without stored settings or a language', () => {
    for (const stored of [null, undefined, [], [{}], [{ language: '' }], {}]) {
      expect(storedLanguage(stored)).toBeUndefined();
    }
  });
});
