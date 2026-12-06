import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import {
  SANREMO_PROFILE_NOTE_KEY,
  SanremoProfileProblem,
  sanremoProfileProblemKey,
} from '../profile-rules';
import { SanremoLinkError, sanremoLinkErrorKey } from '../profile-share';

function translated(json: object, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown>)?.[part],
      json,
    );
}

describe('Sanremo profile texts', () => {
  it('has an English and a German text for every problem, note and link error', () => {
    const problems: SanremoProfileProblem['code'][] = [
      'NOT_A_PROFILE',
      'STAGE_COUNT',
      'CEILING_RANGE',
      'CEILING_ABOVE_MAX',
      'STAGE_MODE',
      'STAGE_SHAPE',
      'EXIT_KIND',
      'STAGE_TEMPERATURE',
      'PRESSURE_ABOVE_MAX',
    ];
    const linkErrors: SanremoLinkError[] = [
      'ENCODING',
      'MAGIC',
      'TRUNCATED',
      'CHECKSUM',
      'PROFILE',
    ];
    const keys = [
      ...problems.map((code) =>
        sanremoProfileProblemKey({ code } as SanremoProfileProblem),
      ),
      ...Object.values(SANREMO_PROFILE_NOTE_KEY),
      ...linkErrors.map(sanremoLinkErrorKey),
    ];

    for (const key of keys) {
      expect(typeof translated(en, key))
        .withContext(key)
        .toBe('string');
      expect(typeof translated(de, key))
        .withContext(key)
        .toBe('string');
    }
  });
});
