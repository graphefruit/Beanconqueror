import type { Brew } from '../../classes/brew/brew';
import BEAN_TRACKING from '../../data/tracking/beanTracking';
import BREW_TRACKING from '../../data/tracking/brewTracking';
import type { UIAnalytics } from '../../services/uiAnalytics';

type UsageEvents = Parameters<UIAnalytics['trackBulkEvents']>[0];

const { TITLE, ACTIONS } = BREW_TRACKING;

/** What the usage statistics get of a new brew: its method, and what its bean was brewed with. */
export function addedBrewEvents(brew: Brew): UsageEvents {
  const { type, style_type } = brew.getPreparation();
  return [
    { category: TITLE, action: ACTIONS.ADD_FINISH },
    {
      category: TITLE,
      action: ACTIONS.ADD_FINISH_PREPARATION_TYPE,
      name: type,
    },
    {
      category: TITLE,
      action: ACTIONS.ADD_FINISH_PREPARATION_STYLE,
      name: style_type,
    },
    ...brewedWithEvents(brew),
  ];
}

/** What the usage statistics get of an edited brew. */
export function editedBrewEvents(brew: Brew): UsageEvents {
  const { type, style_type } = brew.getPreparation();
  return [
    { category: TITLE, action: ACTIONS.EDIT_FINISH },
    {
      category: TITLE,
      action: ACTIONS.EDIT_FINISH_PREPARATION_TYPE,
      name: type,
    },
    {
      category: TITLE,
      action: ACTIONS.EDIT_FINISH_PREPARATION_STYLE,
      name: style_type,
    },
  ];
}

/** Nothing for a bean without a roaster, as the events are named after it. */
function brewedWithEvents(brew: Brew): UsageEvents {
  const bean = brew.getBean();
  if (!bean.roaster) {
    return [];
  }
  const { TITLE: BREWED, PARAMETER } = BEAN_TRACKING.ACTIONS.BREW_TRACKED;
  const { name, type, style_type } = brew.getPreparation();
  const water = brew.getWater()?.name;
  const grinder = brew.getMill()?.name;
  const brewedWith: [parameter: string, value: string][] = [
    [PARAMETER.PREPARATION_NAME, name],
    [PARAMETER.PREPARATION_TYPE, type],
    [PARAMETER.PREPARATION_STYLE, style_type],
  ];
  if (water) {
    brewedWith.push([PARAMETER.WATER_NAME, water]);
  }
  if (grinder) {
    brewedWith.push([PARAMETER.GRINDER_NAME, grinder]);
  }
  return brewedWith.map(([parameter, value]) => ({
    category: BEAN_TRACKING.TITLE,
    action: `${BREWED}_${bean.roaster}_${bean.name}`,
    name: `${parameter}_${value}`,
  }));
}
