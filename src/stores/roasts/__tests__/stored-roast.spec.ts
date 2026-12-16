import { storedRoast } from '../stored-roast';

describe('storedRoast', () => {
  const cases: [string, unknown, object][] = [
    ['null', null, {}],
    ['missing', undefined, {}],
    ['no object', 'roast', {}],
    [
      'numbers as text, texts as null and numbers',
      {
        green_bean_weight: '300',
        drop_temperature: '212,5',
        humidity: null,
        roaster_machine: null,
        bean_uuid: 7,
        roast_length: 'none',
      },
      {
        green_bean_weight: 300,
        drop_temperature: 212.5,
        humidity: 0,
        roaster_machine: '',
        bean_uuid: '7',
        roast_length: 0,
      },
    ],
    [
      'a field it does not know',
      { green_bean_weight: '120', roast_profile: { points: [1, 2] } },
      { green_bean_weight: 120, roast_profile: { points: [1, 2] } },
    ],
    [
      'a roast as the app stores it',
      { green_bean_weight: 120, roast_length: 580, bean_uuid: 'kenya' },
      { green_bean_weight: 120, roast_length: 580, bean_uuid: 'kenya' },
    ],
  ];
  for (const [name, stored, read] of cases) {
    it(`reads ${name}, leaving out what is missing`, () => {
      expect(storedRoast(stored)).toEqual(read);
    });
  }
});
