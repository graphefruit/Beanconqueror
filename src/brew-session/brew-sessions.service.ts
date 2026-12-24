import type { BrewSession, BrewSessionOptions } from './brew-session';

/**
 * Opens a session for a screen: `inject(BrewSessions).open({ … })` as a field, so in an
 * injection context. The session ends with the screen.
 */
export abstract class BrewSessions {
  public abstract open(options: BrewSessionOptions): BrewSession;
}
