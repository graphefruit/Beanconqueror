import type { MachineLine } from '../../machines/machine-face';

/** The row of the webhook in the card "Brewing": what it does, and at which weight. */
export type WebhookLine = Pick<MachineLine, 'title' | 'below'>;

/** Undefined where it is not called. */
export function webhookLine(): WebhookLine | undefined {
  return undefined;
}
