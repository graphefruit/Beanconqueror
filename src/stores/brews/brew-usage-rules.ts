/**
 * What the brews made with one grinder, one preparation method or one water
 * add up to.
 */
export interface EquipmentUsage {
  readonly brews: number;
  /** Sum of `grind_weight`, in grams. */
  readonly grindWeight: number;
  /** Sum of the beverage quantity, of the brew quantity where there is none. */
  readonly quantity: number;
  /** The different beans of the brews: `bean`, or each of several. */
  readonly beans: ReadonlySet<unknown>;
  /**
   * The stored brew with the latest `config.unix_timestamp`; of several
   * with that time the one stored first, as a stable sort leaves it in front.
   */
  readonly lastBrew: Record<string, unknown>;
  /** Whether a brew has a grinder speed, or a grinding time, above 0. */
  readonly speedUsed: boolean;
  readonly timerUsed: boolean;
}

/**
 * When a grinder, method or water was used last: the time of its last brew,
 * -1 when that brew has none (damaged import), undefined without brews.
 */
export function lastUseOf(
  usage: EquipmentUsage | undefined,
): number | undefined {
  if (!usage) {
    return undefined;
  }
  const config = usage.lastBrew.config as { unix_timestamp?: number } | null;
  return config?.unix_timestamp ?? -1;
}
