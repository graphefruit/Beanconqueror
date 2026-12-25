import { starFill, STARS, steppedRating, tappedRating } from '../star-rules';

describe('tappedRating', () => {
  const cases: [string, number, number, boolean, number][] = [
    ['gives the star that is tapped', 4, 0, false, 4],
    ['gives another star', 2, 4, false, 2],
    ['takes the star back with the next tap on it', 4, 4, false, 0],
    ['gives the star that is tapped, with halves', 4, 0, true, 4],
    ['gives another star, with halves', 5, 3.5, true, 5],
    ['gives half of the star with the next tap on it', 4, 4, true, 3.5],
    ['takes the rating back with the third tap', 4, 3.5, true, 0],
    ['gives half a star at the least', 1, 1, true, 0.5],
    ['takes half a star back', 1, 0.5, true, 0],
    ['fills a star that a stored rating reaches into', 4, 3.7, true, 4],
    ['begins anew where a rating was never given', 1, -1, true, 1],
  ];
  for (const [name, tapped, now, halves, next] of cases) {
    it(name, () => {
      expect(tappedRating(tapped, now, halves)).toBe(next);
    });
  }
});

describe('steppedRating', () => {
  const cases: [string, number, 1 | -1, boolean, number][] = [
    ['goes to the next star', 3, 1, false, 4],
    ['goes to the star before', 3, -1, false, 2],
    ['goes by half stars', 3, 1, true, 3.5],
    ['goes back by half stars', 3, -1, true, 2.5],
    ['goes round behind the last star', 5, 1, false, 1],
    ['goes round before the first star', 1, -1, false, 5],
    ['goes round behind the last star, with halves', 5, 1, true, 0.5],
    ['goes round before the first half star', 0.5, -1, true, 5],
    ['leaves out no star after a stored half one', 3.5, 1, false, 4],
    ['leaves out no star before a stored half one', 3.5, -1, false, 3],
    ['leaves out no half star after a finer rating', 3.7, 1, true, 4],
    ['leaves out no half star before a finer rating', 3.7, -1, true, 3.5],
  ];
  for (const [name, now, direction, halves, next] of cases) {
    it(name, () => {
      expect(steppedRating(now, direction, halves)).toBe(next);
    });
  }
});

describe('starFill', () => {
  const cases: [string, number, ReturnType<typeof starFill>[]][] = [
    ['fills the stars up to a rating', 3, [1, 1, 1, 0, 0]],
    ['fills half of the star a rating reaches into', 3.5, [1, 1, 1, 0.5, 0]],
    ['shows what lies between two stars as half', 3.7, [1, 1, 1, 0.5, 0]],
    ['fills all of them', 5, [1, 1, 1, 1, 1]],
    ['fills none without a rating', 0, [0, 0, 0, 0, 0]],
    ['fills none for the rating of -1 of older brews', -1, [0, 0, 0, 0, 0]],
  ];
  for (const [name, rating, fills] of cases) {
    it(name, () => {
      expect(STARS.map((star) => starFill(star, rating))).toEqual(fills);
    });
  }
});
