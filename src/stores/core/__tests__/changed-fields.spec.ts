import { changedFields } from '../changed-fields';

describe('changedFields', () => {
  it('gives only the fields whose stored value differs', () => {
    expect(
      changedFields(
        { name: 'Kenya', weight: 250, origins: [{ country: 'Kenya' }] },
        { name: 'Kenya', weight: 200, origins: [{ country: 'Kenya' }] },
      ),
    ).toEqual({ weight: 200 });
  });

  it('sees a change inside a nested value', () => {
    expect(
      changedFields(
        { origins: [{ country: 'Kenya' }] },
        { origins: [{ country: 'Kenia' }] },
      ),
    ).toEqual({ origins: [{ country: 'Kenia' }] });
  });

  it('gives nothing for an unchanged draft, and never clears a field the draft lacks', () => {
    const start: { name: string; note?: string } = { name: 'A', note: 'n' };

    expect(changedFields(start, { name: 'A', note: 'n' })).toEqual({});
    expect(changedFields(start, { name: 'A' })).toEqual({});
  });
});
