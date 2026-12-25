import type { MachineFaces } from '../../app/brew/machines/machine-face';
import {
  endsItself,
  type MachineChoice,
} from '../../brew-session/rules/machine-capabilities';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { BrewByWeightWebhookConfig } from '../../interfaces/settings/iSettings';
import { webhookDefaultWeight } from '../settings/settings-rules';
import type { BrewEntry } from './brew-entry';
import type { BrewTarget } from './live-view-rules';
import { machineStop } from './machine-choice-rules';

/** What the target of a brew follows from besides its entry. */
export interface TargetFacts {
  /** That of its method; undefined while none is chosen. */
  readonly style: PREPARATION_STYLE_TYPE | undefined;
  readonly faces: MachineFaces;
  /** Of the settings; it can be missing in older ones. */
  readonly webhook:
    | Pick<BrewByWeightWebhookConfig, 'active' | 'url' | 'defaultTargetWeight'>
    | undefined;
}

/**
 * What the weight is that a brew leads to, so where a number goes that is typed there: into the
 * settings of the machine that is stopped at it, to the webhook, or into the water of any brew
 * but an espresso. Undefined where nothing stops an espresso but a tap or its machine itself.
 */
export function targetOf(
  { machine }: BrewEntry,
  { style, faces, webhook }: TargetFacts,
): BrewTarget['by'] | undefined {
  if (machineStop(machine, faces)?.now) {
    return 'machine';
  }
  if (style !== PREPARATION_STYLE_TYPE.ESPRESSO) {
    return 'water';
  }
  const choice = (machine?.params ?? {}) as MachineChoice;
  const isEnded = machine && endsItself({ type: machine.type, choice });
  const isWebhookOn = webhook?.active === true && !!webhook.url?.trim();
  return isWebhookOn && !isEnded ? 'webhook' : undefined;
}

/**
 * The grams at which the app ends the shot of a brew, 0 for none: those of its machine, or those
 * of the webhook, which has one weight for this brew and one for all.
 */
export function stopGrams(entry: BrewEntry, facts: TargetFacts): number {
  const { faces, webhook } = facts;
  switch (targetOf(entry, facts)) {
    case 'machine':
      return machineStop(entry.machine, faces).now.weight;
    case 'webhook':
      return entry.webhookGrams ?? webhookDefaultWeight(webhook);
    default:
      return 0;
  }
}
