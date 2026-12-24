import { computed, inject, untracked, type Signal } from '@angular/core';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import type { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import {
  startAxes,
  withStartAxes,
} from '../../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import type { AxisSettings } from '../../graph/axis-scale';

/** What a chart asks of the method of its brew. */
export type ChartMethod = Pick<IPreparation, 'config' | 'style_type'>;

/**
 * Where the axes of a live graph begin: at the ranges of the settings, the
 * weight at that of the last brews of the method. The graph is built anew for
 * other ones, so they stay the same objects whatever else is stored while a
 * brew runs. Call it in an injection context.
 */
export function liveAxisSettings(
  method: Signal<ChartMethod | undefined>,
): Signal<AxisSettings> {
  const { settings } = inject(SettingsStore);
  const usage = inject(BrewUsageStore);
  const uuid = computed(() => method()?.config.uuid);
  const espresso = computed(
    () => method()?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  );
  // One by one: the store hands out the same object until this very one is changed.
  const time = computed(() => settings().graph_time);
  const weight = computed(() => settings().graph_weight);
  const flow = computed(() => settings().graph_flow);
  const pressure = computed(() => settings().graph_pressure);
  const lastBrews = computed(() => {
    const asked = uuid();
    const isEspresso = espresso();
    // Once for a method: a brew that is stored moves no axis under a curve.
    return untracked(() =>
      startAxes(
        usage.storedBrewsOf('method_of_preparation', asked),
        isEspresso,
      ),
    );
  });
  return computed(() =>
    withStartAxes(
      {
        graph_time: time(),
        graph_weight: weight(),
        graph_flow: flow(),
        graph_pressure: pressure(),
      },
      espresso(),
      lastBrews(),
    ),
  );
}
