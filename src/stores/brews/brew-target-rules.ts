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

type StopFacts = Omit<TargetFacts, 'style'>;

/**
 * What the weight is that a brew leads to, so where a number goes that is typed there: into the
 * settings of the machine that is stopped at it, to the webhook, or into the water of any brew
 * but an espresso. Undefined where nothing stops an espresso but a tap or its machine itself.
 */
export function targetOf(
  entry: BrewEntry,
  { style, ...facts }: TargetFacts,
): BrewTarget['by'] | undefined {
  const by = stoppedBy(entry, facts);
  return by !== 'machine' && style !== PREPARATION_STYLE_TYPE.ESPRESSO
    ? 'water'
    : by;
}

/** Whose weight stops a brew, whatever is made with it; undefined where none does. */
function stoppedBy(
  { machine }: BrewEntry,
  { faces, webhook }: StopFacts,
): 'machine' | 'webhook' | undefined {
  if (machineStop(machine, faces)?.now) {
    return 'machine';
  }
  const choice = (machine?.params ?? {}) as MachineChoice;
  const isEnded = machine && endsItself({ type: machine.type, choice });
  const isWebhookOn = webhook?.active === true && !!webhook.url?.trim();
  return isWebhookOn && !isEnded ? 'webhook' : undefined;
}

/**
 * The grams that a brew leads to and that the app ends its shot at, 0 for none: those of its
 * machine, or those of the webhook, which has one weight for this brew and one for all.
 */
export function stopGrams(entry: BrewEntry, facts: TargetFacts): number {
  return targetOf(entry, facts) === 'water' ? 0 : (stopAt(entry, facts) ?? 0);
}

/**
 * The grams at which something stops a brew, 0 where it is there and switched off; undefined where
 * nothing does. The webhook also goes by the water of a filter, which leads elsewhere.
 */
export function stopAt(entry: BrewEntry, facts: StopFacts): number | undefined {
  switch (stoppedBy(entry, facts)) {
    case 'machine':
      return machineStop(entry.machine, facts.faces).now.weight;
    case 'webhook':
      return entry.webhookGrams ?? webhookDefaultWeight(facts.webhook);
    default:
      return undefined;
  }
}
