import { DestroyRef, effect, inject, untracked } from '@angular/core';

import { isLookedFor } from '../../../brew-session/rules/machine-capabilities';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { MACHINE_OF_BREW } from './form-machine';

/**
 * A phone can want its user to allow the network before the webhook may be called. That is asked
 * once for the page, as soon as the webhook is to stop the brew: at that weight it is too late for
 * a question. Beside a machine in the network the search for that has asked already, and the answer
 * goes for the whole network. Call in the injection context of the page.
 */
export function injectWebhookAccess(): void {
  const { settings } = inject(BrewFormSources);
  const { state, stopsAt } = inject(BREW_SESSION);
  const machine = inject(MACHINE_OF_BREW);
  const network = inject(LocalNetworkAccess);
  const page = inject(DestroyRef);
  let isAsked = false;
  effect(() => {
    const connection = machine.connection();
    const isAskedForMachine =
      connection && connection.type !== PreparationDeviceType.MOVE2;
    const isWanted =
      stopsAt()?.by === 'webhook' &&
      state().phase === 'before' &&
      !isAskedForMachine &&
      !isLookedFor(connection);
    if (isWanted && !isAsked) {
      isAsked = true;
      untracked(() => {
        void network.allowedOrTold(
          settings().brew_by_weight_webhook.url,
          'unasked',
          () => !page.destroyed && !isUnderWay(state()),
        );
      });
    }
  });
}
