import type { Brew } from '../../../../classes/brew/brew';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';

/**
 * The form of a graph that a spec makes without Angular. What is measured gets into the brew
 * by the methods of the real one; `differs` has all else that the graph asks of it. It goes
 * with the old graph, as those specs do.
 */
export function formOf(data: Brew, differs: object = {}): BrewBrewingComponent {
  const form = Object.create(
    BrewBrewingComponent.prototype,
  ) as BrewBrewingComponent;
  return Object.assign(form, {
    data,
    measured: new Map(),
    checkChanges: () => undefined,
    ...differs,
  });
}
