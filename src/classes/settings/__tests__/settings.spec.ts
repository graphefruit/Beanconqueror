import { EXPERIENCE_MODE_ENUM } from '../../../enums/settings/experienceMode';
import { Settings } from '../settings';

describe('Settings', () => {
  it('defaults the cloud AI prompt appendix to an empty string', () => {
    // Arrange

    // Act
    const settings = new Settings();

    // Assert
    expect(settings.cloud_ai_prompt_appendix).toBe('');
  });

  it('defaults the cloud AI prompt appendix when hydrating legacy settings', () => {
    // Arrange
    const legacySettings = new Settings();
    Reflect.deleteProperty(legacySettings, 'cloud_ai_prompt_appendix');
    const hydratedSettings = new Settings();
    hydratedSettings.cloud_ai_prompt_appendix = 'stale appendix';

    // Act
    hydratedSettings.initializeByObject(legacySettings);

    // Assert
    expect(hydratedSettings.cloud_ai_prompt_appendix).toBe('');
  });

  it('keeps the views of the brew and bean card of a backup, and stores none it was not given', () => {
    const stored = {
      ...JSON.parse(JSON.stringify(new Settings())),
      card_view: { compact: ['rating'], order: ['tds'] },
      bean_card_view: { detailed: ['cost'] },
    } as Settings;
    const settings = new Settings();

    settings.initializeByObject(stored);

    const saved = JSON.parse(JSON.stringify(settings));
    expect(saved.card_view).toEqual({ compact: ['rating'], order: ['tds'] });
    expect(saved.bean_card_view).toEqual({ detailed: ['cost'] });
    expect(
      Object.keys(JSON.parse(JSON.stringify(new Settings()))),
    ).not.toContain('card_view');
  });

  it('shows the bean feed when the card was stored before the field, and leaves the stored set alone', () => {
    const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
    const card = {
      brew_time: false,
    } as Settings['visible_list_view_parameters'];
    stored.visible_list_view_parameters = card;
    const settings = new Settings();

    settings.initializeByObject(stored);

    expect({ ...settings.visible_list_view_parameters } as object).toEqual({
      brew_time: false,
      mill_feed: true,
    });
    expect({ ...card } as object).toEqual({ brew_time: false });

    card.mill_feed = false;
    settings.initializeByObject(stored);
    expect(settings.visible_list_view_parameters.mill_feed).toBeFalse();
  });

  it('loads stored settings that still hold the removed safety question switch', () => {
    const stored = {
      ...JSON.parse(JSON.stringify(new Settings())),
      security_check_when_going_back: true,
    } as Settings;
    const settings = new Settings();

    expect(() => settings.initializeByObject(stored)).not.toThrow();
    expect(settings.wake_lock).toBeFalse();
  });

  it('keeps the stored fields of the bean form over the defaults', () => {
    const saved = JSON.parse(JSON.stringify(new Settings())) as Settings;
    const stored = {
      roast_range: !saved.bean_manage_parameters.roast_range,
      roast: !saved.bean_manage_parameters.roast,
      bean_information: !saved.bean_manage_parameters.bean_information,
      url: !saved.bean_manage_parameters.url,
    };
    Object.assign(saved.bean_manage_parameters, stored);
    const settings = new Settings();

    settings.initializeByObject(saved);

    expect(settings.bean_manage_parameters).toEqual(
      jasmine.objectContaining(stored),
    );
  });

  it('shows roast degree, roast type and origin in the bean form of a new installation, the website not', () => {
    const form = new Settings().bean_manage_parameters;

    expect(form.roast_range).toBeTrue();
    expect(form.roast).toBeTrue();
    expect(form.bean_information).toBeTrue();
    expect(form.url).toBeFalse();
    expect(form.certification).toBeFalse();
    expect(form.purchasing_price).toBeFalse();
    expect(form.fob_price).toBeFalse();
  });

  describe('Bluetooth log', () => {
    function stored(fields: Record<string, unknown>): Settings {
      const saved = JSON.parse(JSON.stringify(new Settings())) as Record<
        string,
        unknown
      >;
      delete saved.bluetooth_log;
      return { ...saved, ...fields } as unknown as Settings;
    }

    it('is off for a new installation', () => {
      expect(new Settings().bluetooth_log).toBeFalse();
    });

    it('stays on for settings stored while a device log was on, also from a backup', () => {
      const settings = new Settings();

      settings.initializeByObject(stored({ temperature_log: true }));

      expect(settings.bluetooth_log).toBeTrue();
    });

    it('stays off when it was switched off, whatever the device logs say', () => {
      const settings = new Settings();

      settings.initializeByObject(
        stored({ scale_log: true, bluetooth_log: false }),
      );

      expect(settings.bluetooth_log).toBeFalse();
    });
  });

  for (const url of ['', undefined]) {
    it(`gives settings with the Visualizer address ${JSON.stringify(url)} the default server`, () => {
      const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
      stored.visualizer_url = url;
      const settings = new Settings();

      settings.initializeByObject(stored);

      expect(settings.visualizer_url).toBe('https://visualizer.coffee/');
    });
  }

  it('keeps an own Visualizer address', () => {
    const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
    stored.visualizer_url = 'https://visualizer.example.com/';
    const settings = new Settings();

    settings.initializeByObject(stored);

    expect(settings.visualizer_url).toBe('https://visualizer.example.com/');
  });

  describe('spoken brew values of settings saved before their switches', () => {
    /** Settings as an older version saved them, with the given speech fields. */
    function saved(speech: object): Settings {
      const old = JSON.parse(JSON.stringify(new Settings()));
      for (const field of [
        'text_to_speech_weight',
        'text_to_speech_whole_grams',
        'text_to_speech_brew_time',
        'text_to_speech_brew_time_interval',
        'text_to_speech_brew_start_end',
      ]) {
        delete old[field];
      }
      const settings = new Settings();
      settings.initializeByObject({ ...old, ...speech });
      return settings;
    }

    const switches = (settings: Settings) => ({
      weight: settings.text_to_speech_weight,
      wholeGrams: settings.text_to_speech_whole_grams,
      time: settings.text_to_speech_brew_time,
      every: settings.text_to_speech_brew_time_interval,
      startAndEnd: settings.text_to_speech_brew_start_end,
      weightEveryMs: settings.text_to_speech_interval_rate,
    });

    it('say the weight, the time every 5 s, start and end as before', () => {
      const settings = saved({
        text_to_speech_active: true,
        text_to_speech_interval_rate: 400,
      });

      expect(settings.text_to_speech_active).toBeTrue();
      expect(switches(settings)).toEqual({
        weight: true,
        wholeGrams: false,
        time: true,
        every: 5,
        startAndEnd: true,
        weightEveryMs: 400,
      });
    });
  });

  describe('pitch of the voice', () => {
    it('is normal for a new installation', () => {
      expect(new Settings().text_to_speech_pitch).toBe(1);
    });

    it('keeps a stored pitch outside the range the voice takes', () => {
      const settings = new Settings();

      settings.initializeByObject({
        ...JSON.parse(JSON.stringify(new Settings())),
        text_to_speech_pitch: 3,
      });

      expect(settings.text_to_speech_pitch).toBe(3);
    });
  });

  describe('user profile', () => {
    function storedSettingsWithUser(_user: unknown): Settings {
      const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
      if (_user === undefined) {
        Reflect.deleteProperty(stored, 'user');
      } else {
        (stored as any).user = _user;
      }
      return stored;
    }

    it('defaults new installations to the beginner mode', () => {
      // Act
      const settings = new Settings();

      // Assert
      expect(settings.user).toEqual({
        experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
        nickname: '',
        whats_new_seen: '',
        mode_hint_pending: false,
      });
    });

    it('keeps the beginner mode when a new installation stores its first settings', () => {
      // Arrange
      const firstStored = JSON.parse(JSON.stringify(new Settings()));
      const hydrated = new Settings();

      // Act
      hydrated.initializeByObject(firstStored);

      // Assert
      expect(hydrated.user.experience_mode).toBe(EXPERIENCE_MODE_ENUM.BEGINNER);
      expect(hydrated.user.mode_hint_pending).toBeFalse();
    });

    for (const [label, value] of [
      ['missing', undefined],
      ['null', null],
      ['an array', []],
      ['a string', 'beginner'],
    ] as [string, unknown][]) {
      it(`treats stored settings with a ${label} profile as an existing installation`, () => {
        // Arrange
        const stored = storedSettingsWithUser(value);
        const hydrated = new Settings();

        // Act
        hydrated.initializeByObject(stored);

        // Assert
        expect(hydrated.user).toEqual({
          experience_mode: EXPERIENCE_MODE_ENUM.ADVANCED,
          nickname: '',
          whats_new_seen: '',
          mode_hint_pending: true,
        });
      });
    }

    it('falls back to the advanced mode for an unknown experience mode', () => {
      // Arrange
      const stored = storedSettingsWithUser({
        experience_mode: 'expert',
        nickname: 'Kim',
        whats_new_seen: 42,
        mode_hint_pending: false,
      });
      const hydrated = new Settings();

      // Act
      hydrated.initializeByObject(stored);

      // Assert
      expect(hydrated.user).toEqual({
        experience_mode: EXPERIENCE_MODE_ENUM.ADVANCED,
        nickname: 'Kim',
        whats_new_seen: '',
        // The app chose the mode, so the note about it is still to be shown.
        mode_hint_pending: true,
      });
    });

    it('takes over a valid stored profile as a new object', () => {
      // Arrange
      const storedUser = {
        experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
        nickname: 'Kim',
        whats_new_seen: '9.0.0',
        mode_hint_pending: true,
      };
      const stored = storedSettingsWithUser(storedUser);
      const hydrated = new Settings();

      // Act
      hydrated.initializeByObject(stored);

      // Assert
      expect(hydrated.user).toEqual(storedUser);
      expect(hydrated.user).not.toBe(storedUser);
    });

    for (const [label, value] of [
      ['missing', undefined],
      ['not a boolean', 'yes'],
    ] as [string, unknown][]) {
      it(`does not show the note for a chosen mode when the flag is ${label}`, () => {
        // Arrange
        const stored = storedSettingsWithUser({
          experience_mode: EXPERIENCE_MODE_ENUM.BEGINNER,
          nickname: '',
          whats_new_seen: '',
          mode_hint_pending: value,
        });
        const hydrated = new Settings();

        // Act
        hydrated.initializeByObject(stored);

        // Assert
        expect(hydrated.user.mode_hint_pending).toBeFalse();
      });
    }
  });

  it('moves stored graph colours at a former default, keeps chosen ones', () => {
    const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
    stored.graph_colors.weight.active.light = '#cdc2ac';
    stored.graph_colors.pressure.active.light = '#ff00ff';
    const settings = new Settings();

    settings.initializeByObject(stored);

    expect(settings.graph_colors.weight.active.light).toBe(
      new Settings().graph_colors.weight.active.light,
    );
    expect(settings.graph_colors.pressure.active.light).toBe('#ff00ff');
  });

  describe('lag of the brew by weight webhook', () => {
    it('starts a new installation at half a second', () => {
      expect(new Settings().brew_by_weight_webhook.learnedLagTime).toBe(0.5);
    });

    it('starts settings saved before the webhook at half a second', () => {
      const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
      Reflect.deleteProperty(stored, 'brew_by_weight_webhook');
      const settings = new Settings();

      settings.initializeByObject(stored);

      expect(settings.brew_by_weight_webhook.learnedLagTime).toBe(0.5);
    });

    for (const lag of [0, 0.65]) {
      it(`keeps a stored lag of ${lag} s`, () => {
        const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
        stored.brew_by_weight_webhook.learnedLagTime = lag;
        const settings = new Settings();

        settings.initializeByObject(stored);

        expect(settings.brew_by_weight_webhook.learnedLagTime).toBe(lag);
      });
    }
  });

  describe('live view on start', () => {
    it('opens the live view on start in a new installation', () => {
      expect(new Settings().bluetooth_scale_maximize_on_start_timer).toBe(true);
    });

    it('keeps a stored choice to stay in the form', () => {
      const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
      stored.bluetooth_scale_maximize_on_start_timer = false;
      const settings = new Settings();

      settings.initializeByObject(stored);

      expect(settings.bluetooth_scale_maximize_on_start_timer).toBe(false);
    });
  });

  describe('Acaia connection mode', () => {
    it('starts a new installation in the open protocol mode', () => {
      expect(new Settings().bluetooth_scale_acaia_connection_mode).toBe('V3');
    });

    for (const [label, mode] of [
      ['no mode, as versions before the choice stored them', undefined],
      ['an empty mode', ''],
    ] as const) {
      it(`keeps the former routine for settings with ${label}`, () => {
        const stored = JSON.parse(
          JSON.stringify({
            ...new Settings(),
            bluetooth_scale_acaia_connection_mode: mode,
          }),
        ) as Settings;
        const settings = new Settings();

        settings.initializeByObject(stored);

        expect(settings.bluetooth_scale_acaia_connection_mode).toBe('V2');
      });
    }

    for (const mode of ['V1', 'V2', 'V3']) {
      it(`keeps an existing stored mode ${mode}`, () => {
        const stored = JSON.parse(JSON.stringify(new Settings())) as Settings;
        stored.bluetooth_scale_acaia_connection_mode = mode;
        const settings = new Settings();

        settings.initializeByObject(stored);

        expect(settings.bluetooth_scale_acaia_connection_mode).toBe(mode);
      });
    }
  });

  describe('black and white', () => {
    function read(fields: Record<string, unknown>): Settings {
      const saved = JSON.parse(JSON.stringify(new Settings())) as Record<
        string,
        unknown
      >;
      delete saved.black_and_white;
      const settings = new Settings();
      settings.initializeByObject({
        ...saved,
        ...fields,
      } as unknown as Settings);
      return settings;
    }

    it('is off for a new installation', () => {
      expect(new Settings().black_and_white).toBeFalse();
    });

    for (const [label, fields] of [
      ['nothing, as in an old backup', {}],
      ['null', { black_and_white: null }],
      ['a text', { black_and_white: 'true' }],
      ['a number', { black_and_white: 1 }],
    ] as const) {
      it(`stays off when the settings hold ${label}`, () => {
        expect(read(fields).black_and_white).toBeFalse();
      });
    }

    it('keeps a stored choice', () => {
      expect(read({ black_and_white: true }).black_and_white).toBeTrue();
      expect(read({ black_and_white: false }).black_and_white).toBeFalse();
    });
  });
});
