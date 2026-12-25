import { beanconquerorIcons } from '../../../../generated/icon-registry';
import { drawingPlace } from '../drawn-areas';

/** The drawings of the grinders and of the methods. */
const DRAWINGS = beanconquerorIcons.filter(({ name }) =>
  /^beanconqueror-(mill|mill-.+|preparation-.+)$/.test(name),
);
const SIDE = 200;

interface Drawn {
  readonly wide: number;
  readonly high: number;
  /** The middle of the drawn part, from the start and the top of the square. */
  readonly x: number;
  readonly y: number;
}

/** What is drawn in the file `path`, as shares of its square. */
async function measured(path: string): Promise<Drawn> {
  const image = new Image();
  image.src = `/assets/custom-ion-icons/${path}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d');
  // Whole in the square, as the app shows a file that is wider than high.
  const { naturalWidth, naturalHeight } = image;
  const scale = SIDE / Math.max(naturalWidth, naturalHeight);
  const [width, height] = [naturalWidth * scale, naturalHeight * scale];
  context.drawImage(
    image,
    (SIDE - width) / 2,
    (SIDE - height) / 2,
    width,
    height,
  );
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  let [left, top, right, bottom] = [SIDE, SIDE, 0, 0];
  for (let at = 0; at < SIDE * SIDE; at++) {
    if (data[at * 4 + 3] > 40) {
      const [x, y] = [at % SIDE, Math.floor(at / SIDE)];
      [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
    }
  }
  return {
    wide: (right - left) / SIDE,
    high: (bottom - top) / SIDE,
    x: (left + right) / 2 / SIDE,
    y: (top + bottom) / 2 / SIDE,
  };
}

describe('drawingPlace', () => {
  it('has the drawings of the app to go by', () => {
    expect(DRAWINGS.length).toBeGreaterThan(45);
  });

  for (const { name, path } of DRAWINGS) {
    it(`knows where ${name} is drawn in its square`, async () => {
      const place = drawingPlace(name);
      const drawn = await measured(path);

      expect(place).not.toBeNull();
      expect(place['--wide']).toBeCloseTo(drawn.wide, 1.5);
      expect(place['--high']).toBeCloseTo(drawn.high, 1.5);
      expect(0.5 - place['--aside']).toBeCloseTo(drawn.x, 1.5);
      expect(0.5 - place['--down']).toBeCloseTo(drawn.y, 1.5);
    });
  }

  it('knows a drawing by the path of its file as well', () => {
    expect(
      drawingPlace('assets/custom-ion-icons/beanconqueror-preparation-v60.svg'),
    ).toEqual(drawingPlace('beanconqueror-preparation-v60'));
  });

  it('gives a wide dark machine a little less of the width', () => {
    expect(drawingPlace('beanconqueror-preparation-v60')['--most']).toBe(92);
    expect(
      drawingPlace('beanconqueror-preparation-sanremo-you')['--most'],
    ).toBe(82);
  });

  it('places no sign and no picture that is none of the drawings', () => {
    for (const other of [
      '',
      'water-outline',
      'beanconqueror-beans',
      'beanconqueror-preparation',
      'assets/img/water-presets/empirical-water-spring.png',
    ]) {
      expect(drawingPlace(other)).withContext(other).toBeNull();
    }
  });
});
