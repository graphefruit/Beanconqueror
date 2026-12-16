import { BREW_ACTION } from '../../../enums/brews/brewAction';
import {
  brewActions,
  BrewActionSettings,
  brewBar,
  brewMenu,
  MenuBrew,
  shotActions,
} from '../brew-action-rules';

const A = BREW_ACTION;

/** A located brew with a graph and a photo, not yet on Visualizer. */
function brew(fields: Partial<MenuBrew> = {}): MenuBrew {
  return {
    favourite: false,
    best_brew: false,
    flow_profile: 'brews/flow.json',
    attachments: ['photo.jpg'],
    coordinates: { latitude: 48.1 },
    customInformation: {},
    ...fields,
  } as MenuBrew;
}

/** Everything on, with a Visualizer account for manual uploads. */
const EVERYTHING: BrewActionSettings = {
  fast_brew_repeat: true,
  best_brew: true,
  track_brew_coordinates: true,
  visualizer_active: true,
  visualizer_upload_automatic: false,
  visualizer_username: 'user',
  visualizer_password: 'secret',
};

const NOTHING: BrewActionSettings = {
  fast_brew_repeat: false,
  best_brew: false,
  track_brew_coordinates: false,
  visualizer_active: false,
  visualizer_upload_automatic: false,
  visualizer_username: '',
  visualizer_password: '',
};

function roles(
  fields: Partial<MenuBrew> = {},
  settings: Partial<BrewActionSettings> = {},
  context: { ratingVisible?: boolean; archived?: boolean } = {},
): BREW_ACTION[] {
  return brewActions(brew(fields), {
    settings: { ...EVERYTHING, ...settings },
    ratingVisible: context.ratingVisible ?? true,
    archived: context.archived ?? false,
  }).map((entry) => entry.role);
}

function shotRoles(
  fields: Partial<MenuBrew> = {},
  settings: Partial<BrewActionSettings> = {},
): BREW_ACTION[] {
  return shotActions(brew(fields), { ...EVERYTHING, ...settings }).map(
    (entry) => entry.role,
  );
}

describe('brew action rules', () => {
  describe('brewActions', () => {
    it('lists the actions of a brew in the order of the menu', () => {
      expect(
        brewActions(brew({ favourite: true }), {
          settings: EVERYTHING,
          ratingVisible: true,
          archived: false,
        }),
      ).toEqual([
        {
          role: A.REPEAT,
          translationKey: 'POPOVER_BREWS_OPTION_REPEAT',
          icon: 'beanconqueror-repeat',
        },
        {
          role: A.FAST_REPEAT,
          translationKey: 'POPOVER_BREWS_OPTION_FAST_REPEAT',
          icon: 'beanconqueror-fast-repeat',
        },
        {
          role: A.TOGGLE_FAVOURITE,
          translationKey: 'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
          icon: 'heart',
        },
        {
          role: A.TOGGLE_BEST_BREW,
          translationKey: 'POPOVER_BEST_BREW',
          icon: 'trophy-outline',
        },
        {
          role: A.DETAIL,
          translationKey: 'POPOVER_BREWS_OPTION_DETAIL',
          icon: 'beanconqueror-detail',
        },
        {
          role: A.EDIT,
          translationKey: 'POPOVER_BREWS_OPTION_EDIT',
          icon: 'beanconqueror-edit',
        },
        {
          role: A.RATING,
          translationKey: 'BREW_DATA_RATING',
          icon: 'beanconqueror-brew-rating-empty',
        },
        {
          role: A.CUPPING,
          translationKey: 'POPOVER_BREWS_OPTION_CUPPING',
          icon: 'beanconqueror-cupping',
        },
        {
          role: A.SHARE,
          translationKey: 'SHARE_CARD.MENU',
          icon: 'share-social-outline',
        },
        {
          role: A.SHOW_MAP_COORDINATES,
          translationKey: 'POPOVER_BREWS_OPTION_MAP_COORDINATES',
          icon: 'beanconqueror-map',
        },
        {
          role: A.PHOTO_GALLERY,
          translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
          icon: 'beanconqueror-photo-gallery',
        },
        {
          role: A.VISUALIZER,
          translationKey: 'MANUAL_EXPORT_TO_VISUALIZER',
          icon: 'beanconqueror-visualizer',
        },
        {
          role: A.SHOW_GRAPH,
          translationKey: 'SHOW_GRAPH',
          icon: 'analytics-outline',
        },
        {
          role: A.DELETE,
          translationKey: 'POPOVER_BREWS_OPTION_DELETE',
          icon: 'beanconqueror-delete',
        },
      ]);
    });

    it('marks favourite and best brew in their icons', () => {
      const icons = brewActions(brew({ favourite: false, best_brew: true }), {
        settings: EVERYTHING,
        ratingVisible: true,
        archived: false,
      }).map((entry) => entry.icon);

      expect(icons).toContain('heart-outline');
      expect(icons).toContain('trophy');
    });

    it('leaves out what the settings switch off', () => {
      expect(roles({}, NOTHING)).toEqual([
        A.REPEAT,
        A.TOGGLE_FAVOURITE,
        A.DETAIL,
        A.EDIT,
        A.RATING,
        A.CUPPING,
        A.SHARE,
        A.PHOTO_GALLERY,
        A.SHOW_GRAPH,
        A.DELETE,
      ]);
    });

    it('offers fast repeat only for a brew that is not archived', () => {
      expect(roles({}, {}, { archived: true })).not.toContain(A.FAST_REPEAT);
    });

    it('offers rating only when the rating field is shown', () => {
      expect(roles({}, {}, { ratingVisible: false })).not.toContain(A.RATING);
    });

    for (const latitude of [undefined, null, 0]) {
      it(`shows no map for the latitude ${latitude}`, () => {
        expect(
          roles({ coordinates: { latitude } as MenuBrew['coordinates'] }),
        ).not.toContain(A.SHOW_MAP_COORDINATES);
      });
    }

    it('shows the photos only for a brew with photos', () => {
      expect(roles({ attachments: [] })).not.toContain(A.PHOTO_GALLERY);
    });

    it('shows the graph only for a brew with a graph', () => {
      expect(roles({ flow_profile: '' })).not.toContain(A.SHOW_GRAPH);
    });
  });

  describe('brewMenu', () => {
    const menu = (
      fields: Partial<MenuBrew> = {},
      context: { ratingVisible?: boolean; archived?: boolean } = {},
    ) =>
      brewMenu(brew(fields), {
        settings: EVERYTHING,
        ratingVisible: context.ratingVisible ?? true,
        archived: context.archived ?? false,
      }).map((group) => group.map((entry) => entry.role));

    it('puts details and editing first, then repeating and the rest by use, deleting last', () => {
      expect(menu()).toEqual([
        [A.DETAIL, A.EDIT],
        [
          A.REPEAT,
          A.FAST_REPEAT,
          A.RATING,
          A.TOGGLE_BEST_BREW,
          A.CUPPING,
          A.SHOW_GRAPH,
          A.PHOTO_GALLERY,
          A.SHOW_MAP_COORDINATES,
          A.SHARE,
          A.VISUALIZER,
        ],
        [A.DELETE],
      ]);
    });

    it('has seven entries for a brew without extras, eight with a graph', () => {
      const plain = brewMenu(brew({ flow_profile: '', attachments: [] }), {
        settings: NOTHING,
        ratingVisible: true,
        archived: false,
      });
      expect(plain.map((group) => group.map((entry) => entry.role))).toEqual([
        [A.DETAIL, A.EDIT],
        [A.REPEAT, A.RATING, A.CUPPING, A.SHARE],
        [A.DELETE],
      ]);
      expect(
        brewMenu(brew({ attachments: [] }), {
          settings: NOTHING,
          ratingVisible: true,
          archived: false,
        }).flat(),
      ).toHaveSize(8);
    });

    it('starts the middle with the main action of the bar', () => {
      expect(menu({}, { archived: true })[1][0]).toBe(brewBar()[1].role);
      expect(menu()[1][0]).toBe(brewBar()[1].role);
    });

    it('offers at most thirteen entries, an uploaded brew shown instead of uploaded', () => {
      const uploaded = menu({ customInformation: { visualizer_id: 'v1' } });
      expect(uploaded.flat()).toHaveSize(13);
      expect(uploaded[1].at(-1)).toBe(A.SHOW_VISUALIZER);
      expect(menu().flat()).toHaveSize(13);
    });

    it('keeps every entry of the former menu but the favourite, which the card toggles', () => {
      const former = roles().filter((role) => role !== A.TOGGLE_FAVOURITE);
      expect(menu().flat().sort()).toEqual([...former].sort());
    });

    it('draws deleting as destructive and keeps the rules of the former menu', () => {
      const groups = brewMenu(brew(), {
        settings: EVERYTHING,
        ratingVisible: false,
        archived: true,
      });
      expect(groups[2]).toEqual([
        jasmine.objectContaining({ role: A.DELETE, danger: true }),
      ]);
      const shown = groups.flat().map((entry) => entry.role);
      expect(shown).not.toContain(A.RATING);
      expect(shown).not.toContain(A.FAST_REPEAT);
    });

    it('leaves details and editing to the head of the details and offers the graph there', () => {
      const inDetail = (fields: Partial<MenuBrew> = {}) =>
        brewMenu(brew(fields), {
          settings: EVERYTHING,
          ratingVisible: true,
          archived: false,
          inDetail: true,
        }).map((group) => group.map((entry) => entry.role));
      expect(inDetail()).toEqual([
        [
          A.REPEAT,
          A.FAST_REPEAT,
          A.RATING,
          A.TOGGLE_BEST_BREW,
          A.CUPPING,
          A.CUT_GRAPH,
          A.SHARE_GRAPH,
          A.EXPORT_GRAPH,
          A.PHOTO_GALLERY,
          A.SHOW_MAP_COORDINATES,
          A.SHARE,
          A.VISUALIZER,
        ],
        [A.DELETE],
      ]);
      const plain = inDetail({ flow_profile: '' }).flat();
      expect(plain).not.toContain(A.CUT_GRAPH);
      expect(plain).not.toContain(A.SHARE_GRAPH);
      expect(plain).not.toContain(A.EXPORT_GRAPH);
    });

    it('opens the export of the graph with "…", as its choices follow', () => {
      const entries = brewMenu(brew(), {
        settings: EVERYTHING,
        ratingVisible: true,
        archived: false,
        inDetail: true,
      }).flat();
      expect(
        entries
          .filter((entry) =>
            [A.CUT_GRAPH, A.SHARE_GRAPH, A.EXPORT_GRAPH].includes(entry.role),
          )
          .map((entry) => entry.translationKey),
      ).toEqual([
        'BREW_DETAIL_CUT_GRAPH',
        'BREW_DETAIL_SHARE_GRAPH',
        'BREW_DETAIL_EXPORT_GRAPH',
      ]);
    });

    it('puts edit and repeat on the bar of an opened card', () => {
      expect(brewBar().map((entry) => entry.role)).toEqual([A.EDIT, A.REPEAT]);
    });
  });

  describe('Visualizer entries', () => {
    it('opens an uploaded brew instead of uploading it again', () => {
      const uploaded = { customInformation: { visualizer_id: 'v1' } };

      for (const list of [roles(uploaded), shotRoles(uploaded)]) {
        expect(list).toContain(A.SHOW_VISUALIZER);
        expect(list).not.toContain(A.VISUALIZER);
      }
    });

    const noManualUpload: [string, Partial<BrewActionSettings>][] = [
      ['Visualizer is off', { visualizer_active: false }],
      ['uploads are automatic', { visualizer_upload_automatic: true }],
      ['the user name is missing', { visualizer_username: '' }],
      ['the password is missing', { visualizer_password: '' }],
    ];
    for (const [reason, settings] of noManualUpload) {
      it(`offers no manual upload when ${reason}`, () => {
        expect(roles({}, settings)).not.toContain(A.VISUALIZER);
        expect(shotRoles({}, settings)).not.toContain(A.VISUALIZER);
      });
    }

    it('offers no manual upload without a graph', () => {
      expect(roles({ flow_profile: '' })).not.toContain(A.VISUALIZER);
      expect(shotRoles({ flow_profile: '' })).not.toContain(A.VISUALIZER);
    });
  });

  describe('shotActions', () => {
    it('lists the actions of a shot in the order of its menu', () => {
      expect(
        shotActions(brew({ customInformation: { visualizer_id: 'v1' } }), {
          ...EVERYTHING,
        }),
      ).toEqual([
        {
          role: A.SHOW_GRAPH,
          translationKey: 'SHOW_GRAPH',
          icon: 'analytics-outline',
        },
        {
          role: A.DOWNLOAD_XLSX,
          translationKey: 'DOWNLOAD_XLSX',
          icon: 'download',
        },
        {
          role: A.SHOW_VISUALIZER,
          translationKey: 'SHOW_VISUALIZER',
          icon: 'beanconqueror-visualizer-logo',
        },
        {
          role: A.DELETE,
          translationKey: 'POPOVER_BREWS_OPTION_DELETE',
          icon: 'beanconqueror-delete',
        },
      ]);
    });

    it('offers the graph, the Excel file and the upload for a shot with a graph', () => {
      expect(shotRoles()).toEqual([
        A.SHOW_GRAPH,
        A.DOWNLOAD_XLSX,
        A.VISUALIZER,
        A.DELETE,
      ]);
    });

    it('offers only deleting for a shot without a graph', () => {
      expect(shotRoles({ flow_profile: '' }, NOTHING)).toEqual([A.DELETE]);
    });
  });
});
