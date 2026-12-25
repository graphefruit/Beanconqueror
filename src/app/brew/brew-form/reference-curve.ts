import type { OpenSources } from '../../../stores/brews/brew-entry-open-rules';

/**
 * What a stored brew says of the curve it was compared with, by its key. To be called in an
 * injection context.
 *
 * TODO: looks a curve up once one can be chosen in the form. Until then a stored one keeps its
 * place without a name.
 */
export function storedReferenceOf(): OpenSources['curveOf'] {
  return () => undefined;
}
