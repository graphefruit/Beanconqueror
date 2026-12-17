import { CardLevelChoice } from '../card-level-choice';

const KEY = 'CARD_LEVEL_BEANS';

describe('CardLevelChoice', () => {
  afterEach(() => localStorage.removeItem(KEY));

  it('shows beans compact and brews standard on a device that chose none', () => {
    expect(new CardLevelChoice('BEANS').level()).toBe('compact');
    expect(new CardLevelChoice('BREWS').level()).toBe('standard');
  });

  it('keeps the view chosen for its list on this device', () => {
    new CardLevelChoice('BEANS').choose('detailed');
    expect(localStorage.getItem(KEY)).toBe('detailed');
    expect(new CardLevelChoice('BEANS').level()).toBe('detailed');
    expect(new CardLevelChoice('BREWS').level()).toBe('standard');
  });

  it('shows the first view for a damaged stored value', () => {
    localStorage.setItem(KEY, 'huge');
    expect(new CardLevelChoice('BEANS').level()).toBe('compact');
  });

  it('keeps the view for the visit only where the device cannot store it', () => {
    spyOn(Storage.prototype, 'getItem').and.throwError('blocked');
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');
    const choice = new CardLevelChoice('BEANS');
    expect(choice.level()).toBe('compact');
    expect(() => choice.choose('detailed')).not.toThrow();
    expect(choice.level()).toBe('detailed');
  });
});
