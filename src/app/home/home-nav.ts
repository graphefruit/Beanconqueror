/** The main sections of the app, in the order of the tab bar and the navigation rail. */
export type HomeTab = 'dashboard' | 'brews' | 'beans' | 'profile';

export interface HomeNavItem {
  readonly tab: HomeTab;
  readonly href: string;
  readonly icon: string;
  readonly label: string;
  /** Words for screen readers while the section shows a red mark. */
  readonly hint?: string;
}

/** What the sections need to brew with, see `hasActive`. */
export interface HomeNavState {
  readonly beansExist: boolean;
  readonly preparationsExist: boolean;
  readonly millsExist: boolean;
}

/**
 * The sections of the tab bar, which the navigation rail of landscape tablets
 * shows the same way. A section that misses something to brew with gets a red
 * mark and a hint.
 */
export function homeNavItems(state: HomeNavState): readonly HomeNavItem[] {
  return [
    item('dashboard', 'beanconqueror-home', 'NAV_HOME'),
    item('brews', 'beanconqueror-nodo-coffee', 'NAV_BREWS'),
    item(
      'beans',
      'beanconqueror-nodo-coffee-bean',
      'NAV_BEANS',
      state.beansExist ? undefined : 'A11Y.TAB_HINT_NO_BEAN',
    ),
    item(
      'profile',
      'person-outline',
      'NAV_PROFILE',
      state.preparationsExist && state.millsExist
        ? undefined
        : 'A11Y.TAB_HINT_NO_PREPARATION_OR_MILL',
    ),
  ];
}

function item(
  tab: HomeTab,
  icon: string,
  label: string,
  hint?: string,
): HomeNavItem {
  return { tab, href: `/home/${tab}`, icon, label, hint };
}
