import { beanconquerorIcons } from '../../../../generated/icon-registry';
import { contrastRatio } from '../../../../services/graphHelper/line-contrast';
import { drawingOf } from '../drawn-areas';

/** The drawings of the grinders and of the methods. */
const DRAWINGS = beanconquerorIcons.filter(({ name }) =>
  /^beanconqueror-(mill|mill-.+|preparation-.+)$/.test(name),
);
const SIDE = 200;
/** The tile of light mode; on that of dark mode a drawing stands off a little less. */
const SAND = 'rgb(243, 233, 220)';

/** The points of a square of 200, four values each. */
type Points = Uint8ClampedArray;

interface Drawn {
  readonly wide: number;
  readonly high: number;
  /** The middle of the drawn part, from the start and the top of the square. */
  readonly x: number;
  readonly y: number;
  /** The contrast to the sand that half of its outline stays below. */
  readonly outline: number;
  /** The share of the drawn part that the ground shows through. */
  readonly seeThrough: number;
}

/** The file `path` whole in the square, as the app shows one that is wider than high. */
async function points(path: string): Promise<{ bare: Points; onSand: Points }> {
  const image = new Image();
  image.src = `/assets/custom-ion-icons/${path}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const { naturalWidth, naturalHeight } = image;
  const scale = SIDE / Math.max(naturalWidth, naturalHeight);
  const [width, height] = [naturalWidth * scale, naturalHeight * scale];
  const [left, top] = [(SIDE - width) / 2, (SIDE - height) / 2];
  context.drawImage(image, left, top, width, height);
  const bare = context.getImageData(0, 0, SIDE, SIDE).data;
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = SAND;
  context.fillRect(0, 0, SIDE, SIDE);
  return { bare, onSand: context.getImageData(0, 0, SIDE, SIDE).data };
}

/** What is drawn in the file `path`, as shares of its square. */
async function measured(path: string): Promise<Drawn> {
  const { bare, onSand } = await points(path);
  const isDrawn = (x: number, y: number) =>
    Math.min(x, y) >= 0 &&
    Math.max(x, y) < SIDE &&
    bare[(y * SIDE + x) * 4 + 3] > 40;
  const contrasts: number[] = [];
  let [drawnPoints, thinPoints] = [0, 0];
  let [left, top, right, bottom] = [SIDE, SIDE, 0, 0];
  for (let at = 0; at < SIDE * SIDE; at++) {
    const [x, y] = [at % SIDE, Math.floor(at / SIDE)];
    if (!isDrawn(x, y)) {
      continue;
    }
    drawnPoints++;
    thinPoints += Number(bare[at * 4 + 3] < 230);
    [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
    [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)];
    const isInside =
      isDrawn(x - 3, y) &&
      isDrawn(x + 3, y) &&
      isDrawn(x, y - 3) &&
      isDrawn(x, y + 3);
    if (!isInside) {
      const [red, green, blue] = onSand.subarray(at * 4);
      contrasts.push(contrastRatio(`rgb(${red}, ${green}, ${blue})`, SAND));
    }
  }
  return {
    wide: (right - left) / SIDE,
    high: (bottom - top) / SIDE,
    x: (left + right) / 2 / SIDE,
    y: (top + bottom) / 2 / SIDE,
    outline: contrasts.sort((a, b) => a - b)[contrasts.length >> 1],
    seeThrough: thinPoints / drawnPoints,
  };
}

describe('drawingOf', () => {
  it('has the drawings of the app to go by', () => {
    expect(DRAWINGS.length).toBeGreaterThan(45);
  });

  for (const { name, path } of DRAWINGS) {
    it(`knows where ${name} is drawn in its square, and whether it needs an edge`, async () => {
      const { place, needsEdge, isGlass } = drawingOf(name);
      const drawn = await measured(path);

      expect(place['--wide']).toBeCloseTo(drawn.wide, 1.5);
      expect(place['--high']).toBeCloseTo(drawn.high, 1.5);
      expect(0.5 - place['--aside']).toBeCloseTo(drawn.x, 1.5);
      expect(0.5 - place['--down']).toBeCloseTo(drawn.y, 1.5);
      // The shadows of an edge would show through glass and darken it.
      expect(needsEdge)
        .withContext(
          `outline ${drawn.outline.toFixed(2)}:1, see-through ${drawn.seeThrough.toFixed(2)}`,
        )
        .toBe(drawn.outline < 2 && drawn.seeThrough < 0.3);
      expect(isGlass).toBe(drawn.outline < 2 && drawn.seeThrough >= 0.3);
    });
  }

  it('knows a drawing by the path of its file as well', () => {
    expect(
      drawingOf('assets/custom-ion-icons/beanconqueror-preparation-v60.svg'),
    ).toEqual(drawingOf('beanconqueror-preparation-v60'));
  });

  it('gives a wide dark machine a little less of the width', () => {
    const most = (name: string) => drawingOf(name).place['--most'];
    expect(most('beanconqueror-preparation-v60')).toBe(92);
    expect(most('beanconqueror-preparation-sanremo-you')).toBe(82);
  });

  it('knows no sign and no picture that is none of the drawings', () => {
    for (const other of [
      '',
      'beanconqueror-nodo-droplet',
      'beanconqueror-nodo-coffee-bean',
      'beanconqueror-nodo-moka-pot',
      'assets/img/water-presets/empirical-water-spring.png',
    ]) {
      expect(drawingOf(other)).withContext(other).toBeNull();
    }
  });
});
