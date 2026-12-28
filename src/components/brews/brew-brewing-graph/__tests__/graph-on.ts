import { signal } from '@angular/core';

import { Subscription } from 'rxjs';

import type { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { BrewEvent } from '../../../../brew-session/brew-session';
import type { FormerForm } from '../../../../brew-session/former-form';
import type { SeriesId } from '../../graph/series-def';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';

/**
 * A graph that a spec makes without Angular, on a session that it runs by hand. `differs` has all
 * else that the graph has or asks for. It goes with the old graph, as those specs do.
 */
export function graphOn(
  hand: SessionByHand,
  differs: object = {},
): BrewBrewingGraphComponent {
  const graph = Object.assign(
    Object.create(
      BrewBrewingGraphComponent.prototype,
    ) as BrewBrewingGraphComponent,
    {
      session: () => hand.run,
      chart: () => hand.chart,
      machine: () => hand.machine,
      deviceState: hand.devices,
      settings: hand.settings(),
      importedSeries: signal<readonly SeriesId[]>([]),
      formText: new CoveredText(),
      changeDetectorRef: { markForCheck: () => undefined },
      hears: new Subscription(),
    },
    differs,
  );
  const form = graph as unknown as {
    transitions(): FormerForm;
    brewTells(event: BrewEvent): void;
    readonly hears: Subscription;
  };
  hand.run.follow(form.transitions());
  form.hears.add(hand.run.events$.subscribe((event) => form.brewTells(event)));
  return graph;
}
