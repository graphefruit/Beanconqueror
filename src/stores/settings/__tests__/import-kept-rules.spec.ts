import { keptOnImport } from '../import-kept-rules';

describe('keptOnImport', () => {
  const backup = {
    language: 'de',
    matomo_analytics: true,
    matomo_analytics_id: 'backup-id',
    matomo_analytics_last_question: 100,
    welcome_page_showed: false,
    user: { nickname: 'Kim', whats_new_seen: '8.0.0' },
  };

  it('keeps the analytics answer, its id and what was seen of this device', () => {
    const device = {
      matomo_analytics: false,
      matomo_analytics_id: '',
      matomo_analytics_last_question: 200,
      user: { whats_new_seen: '9.0.0' },
    };

    expect(keptOnImport(backup, device)).toEqual({
      language: 'de',
      matomo_analytics: false,
      matomo_analytics_id: '',
      matomo_analytics_last_question: 200,
      welcome_page_showed: true,
      user: { nickname: 'Kim', whats_new_seen: '9.0.0' },
    });
  });

  it('asks again when this device never answered', () => {
    const kept = keptOnImport(backup, { user: {} });

    expect('matomo_analytics' in kept).toBeFalse();
    expect('matomo_analytics_id' in kept).toBeFalse();
    expect(kept.user).toEqual({ nickname: 'Kim', whats_new_seen: '8.0.0' });
  });

  it('takes the answers of the backup when the device holds no settings', () => {
    expect(keptOnImport(backup, undefined)).toEqual({
      ...backup,
      welcome_page_showed: true,
    });
  });

  it('gives a backup without a profile the one of the device', () => {
    const { user: _user, ...withoutUser } = backup;

    const kept: { user?: unknown } = keptOnImport<object>(withoutUser, {
      user: { whats_new_seen: '9.0.0' },
    });

    expect(kept.user).toEqual({ whats_new_seen: '9.0.0' });
  });

  it('leaves the backup unchanged', () => {
    const copy = structuredClone(backup);

    keptOnImport(backup, { matomo_analytics: false, user: {} });

    expect(backup).toEqual(copy);
  });

  it('returns a value that is no settings object as it is', () => {
    expect(keptOnImport(null, {})).toBeNull();
    expect(keptOnImport([1], {})).toEqual([1]);
  });
});
