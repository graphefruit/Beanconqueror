import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { ISettings } from '../interfaces/settings/iSettings';
import { DeepReadonly } from './core/read-only';
import { SettingsPatch } from './settings/settings-rules';

/** Translation key and parameters of an entry's count line. */
export interface CountLine {
  key: string;
  params: { count: number };
}

/** An entry that opens a page; title and description are translation keys. */
export interface HubEntry {
  link: string;
  icon: string;
  title: string;
  description: string;
}

/** The sections the profile hub lists only while they are switched on. */
export type SectionField =
  'show_roasting_section' | 'show_water_section' | 'show_graph_section';

/**
 * The line for the active (not archived) entries of a section, or none when
 * there are none: the entry then says so itself.
 */
export function countLine(
  prefix: string,
  entries: readonly { readonly finished: boolean }[],
): CountLine | undefined {
  const count = entries.filter((entry) => entry.finished === false).length;
  if (count === 0) {
    return undefined;
  }
  return {
    key: `${prefix}_COUNT_${count === 1 ? 'ONE' : 'OTHER'}`,
    params: { count },
  };
}

export const BARISTA_MODE: HubEntry = {
  link: '/baristamode',
  icon: 'beanconqueror-preparation-sanremo-you',
  title: 'NAV_BARISTAMODE_SECTION',
  description: 'PROFILE_BARISTA_MODE_DESCRIPTION',
};

/** The barista mode is listed while an active Sanremo YOU method exists. */
export function baristaModeEntry(
  preparations: readonly {
    readonly finished: boolean;
    readonly type: PREPARATION_TYPES;
  }[],
): HubEntry | undefined {
  return preparations.some(
    (preparation) =>
      preparation.finished === false &&
      preparation.type === PREPARATION_TYPES.SANREMO_YOU,
  )
    ? BARISTA_MODE
    : undefined;
}

const GRAPHS: HubEntry = {
  link: '/home/profile/graph',
  icon: 'beanconqueror-graph',
  title: 'NAV_GRAPH_SECTION',
  description: 'PROFILE_GRAPHS_DESCRIPTION',
};

const ROASTING: HubEntry = {
  link: '/roasting-section',
  icon: 'beanconqueror-coffee-roaster',
  title: 'NAV_ROASTING_SECTION',
  description: 'PROFILE_ROASTING_DESCRIPTION',
};

const SECTION_SWITCHES: HubEntry = {
  link: '/home/profile/sections',
  icon: 'apps-outline',
  title: 'PAGE_SETTINGS_MANAGE_SECTIONS',
  description: 'PROFILE_SECTIONS_DESCRIPTION',
};

const ALWAYS_SHOWN_SECTIONS: readonly HubEntry[] = [
  {
    link: '/home/profile/statistic',
    icon: 'stats-chart-outline',
    title: 'NAV_STATISTICS',
    description: 'PROFILE_STATISTICS_DESCRIPTION',
  },
  {
    link: '/home/profile/brew-parameter',
    icon: 'beanconqueror-brew',
    title: 'NAV_BREW_PARAMS',
    description: 'PROFILE_BREW_PARAMETERS_DESCRIPTION',
  },
  {
    link: '/home/profile/bean-parameter',
    icon: 'beanconqueror-bean',
    title: 'NAV_BEAN_PARAMS',
    description: 'PROFILE_BEAN_PARAMETERS_DESCRIPTION',
  },
  {
    link: '/helper',
    icon: 'calculator-outline',
    title: 'NAV_HELPER',
    description: 'PROFILE_CALCULATIONS_DESCRIPTION',
  },
];

/**
 * Statistics, parameters and calculations, then the optional sections that
 * are switched on, and last the page that switches them.
 */
export function hubSections(
  settings: Pick<
    DeepReadonly<ISettings>,
    'show_graph_section' | 'show_roasting_section'
  >,
): HubEntry[] {
  return [
    ...ALWAYS_SHOWN_SECTIONS,
    ...(settings.show_graph_section ? [GRAPHS] : []),
    ...(settings.show_roasting_section ? [ROASTING] : []),
    SECTION_SWITCHES,
  ];
}

/**
 * Switching a section. With the water section on, brews record their water,
 * so the general brew parameters take the water field along.
 */
export function sectionSwitch(field: SectionField, on: boolean): SettingsPatch {
  return field === 'show_water_section' && on
    ? { [field]: on, manage_parameters: { water: true } }
    : { [field]: on };
}
