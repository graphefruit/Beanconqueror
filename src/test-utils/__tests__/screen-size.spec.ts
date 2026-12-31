import { setScreen, useScreen } from '../screen-size';

const sizeNow = () => [window.innerWidth, window.innerHeight];
const isUpright = () => window.matchMedia('(orientation: portrait)').matches;

describe('useScreen', () => {
  const usual = sizeNow();

  describe('with a phone', () => {
    useScreen(390, 844);

    it('has its size for media queries and for the units of the screen', () => {
      expect(sizeNow()).toEqual([390, 844]);
      expect(isUpright()).toBeTrue();
      const half = document.createElement('div');
      half.style.cssText = 'width: 50vw; height: 50vh';
      document.body.append(half);
      expect([half.offsetWidth, half.offsetHeight]).toEqual([195, 422]);
      half.remove();
    });

    it('can be turned', () => {
      setScreen(844, 390);
      expect(sizeNow()).toEqual([844, 390]);
      expect(isUpright()).toBeFalse();
    });
  });

  it('leaves the others the one that they had', () => {
    expect(sizeNow()).toEqual(usual);
  });
});
