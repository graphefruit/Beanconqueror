import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../../interfaces/bean/iBeanRoastInformation';
import {
  changedBeans,
  roastChanges,
  roastEditOf,
  undoneBeans,
} from '../roast-edit-rules';
import { roastDraftOf } from '../roast-rules';

const ROAST: IBeanRoastInformation = {
  drop_temperature: 212.5,
  roast_length: 580.4,
  roaster_machine: 'nano',
  green_bean_weight: 40,
  outside_temperature: -5,
  humidity: 48,
  bean_uuid: 'kenya',
  first_crack_minute: 475,
  first_crack_temperature: 196,
  second_crack_minute: 560,
  second_crack_temperature: 205,
};

function bean(
  uuid: string,
  fields: Partial<IBean> = {},
  roast: Partial<IBeanRoastInformation> | null = {},
): IBean {
  return {
    config: { uuid, unix_timestamp: 1 },
    name: 'Kenya',
    weight: 33.7,
    roastingDate: '2026-12-10T08:00:00.000Z',
    bean_roasting_type: 'FILTER',
    roast_range: 2,
    roast: 'CITY_ROAST',
    roast_custom: '',
    note: '',
    frozenGroupId: 'bag',
    bean_roast_information: roast === null ? null : { ...ROAST, ...roast },
    ...fields,
  } as IBean;
}

describe('roast edit rules', () => {
  const beans = [
    bean('p1', {}, { humidity: 70 }),
    bean('other', { frozenGroupId: '' }),
    bean('p2'),
    bean('p3', {}, null),
  ];
  const start = roastDraftOf(beans[2], 'de');

  describe('roastEditOf', () => {
    it('writes nothing that was only shown, even values the fields cannot show', () => {
      expect(roastEditOf(start, start)).toEqual({ shared: {}, own: {} });
    });

    it('reads typed numbers with the grouping of the language', () => {
      expect(
        roastEditOf(
          {
            ...start,
            outside_temperature: '-2,5',
            green_bean_weight: '1.250',
            weight: '1.040,5',
          },
          start,
          'de',
        ),
      ).toEqual({
        shared: { outside_temperature: -2.5 },
        own: { green_bean_weight: 1250, weight: 1040.5 },
      });
    });

    it('writes what was typed anew, a room temperature below zero included', () => {
      expect(
        roastEditOf(
          {
            ...start,
            roast_length: '10:00',
            outside_temperature: '-2,5',
            roaster_machine: 'other',
            green_bean_weight: '45',
            weight: '',
          },
          start,
        ),
      ).toEqual({
        shared: {
          roast_length: 600,
          outside_temperature: -2.5,
          roaster_machine: 'other',
        },
        own: { green_bean_weight: 45, weight: 0 },
      });
    });
  });

  describe('roastChanges', () => {
    const edit = {
      shared: { roast_length: 600, humidity: 48 },
      own: { green_bean_weight: 45, weight: 38 },
    };

    it('gives the shared fields to all portions and the weights to the edited one, each only where they differ', () => {
      expect(roastChanges(beans, 'p2', edit)).toEqual([
        {
          uuid: 'p1',
          before: { roast_length: 580.4, humidity: 70 },
          after: { roast_length: 600, humidity: 48 },
        },
        {
          uuid: 'p2',
          before: { roast_length: 580.4, green_bean_weight: 40, weight: 33.7 },
          after: { roast_length: 600, green_bean_weight: 45, weight: 38 },
        },
        {
          uuid: 'p3',
          before: { roast_length: undefined, humidity: undefined },
          after: { roast_length: 600, humidity: 48 },
        },
      ]);
    });

    it('changes no bean with nothing new, and none for an unknown bean', () => {
      expect(roastChanges(beans, 'p2', { shared: {}, own: {} })).toEqual([]);
      expect(
        roastChanges(beans, 'p2', { shared: { humidity: 48 }, own: {} }),
      ).toEqual([
        { uuid: 'p1', before: { humidity: 70 }, after: { humidity: 48 } },
        {
          uuid: 'p3',
          before: { humidity: undefined },
          after: { humidity: 48 },
        },
      ]);
      expect(roastChanges(beans, 'none', edit)).toEqual([]);
    });

    it('writes the changes into copies and leaves the stored beans as they are', () => {
      const changes = roastChanges(beans, 'p2', edit);
      const [p1, p2, p3] = changedBeans(beans, changes);

      expect(p1.bean_roast_information).toEqual({
        ...ROAST,
        roast_length: 600,
        humidity: 48,
      });
      expect(p2.weight).toBe(38);
      expect(p2.bean_roast_information.green_bean_weight).toBe(45);
      expect(p3.bean_roast_information).toEqual({
        roast_length: 600,
        humidity: 48,
      } as IBeanRoastInformation);
      expect(beans[2].bean_roast_information.roast_length).toBe(580.4);
      expect(changedBeans([], changes)).toEqual([]);
    });

    it('takes back only what still holds what the edit wrote', () => {
      const changes = roastChanges(beans, 'p2', edit);
      const changed = changedBeans(beans, changes);
      // Changed elsewhere since: the humidity of p1.
      changed[0].bean_roast_information.humidity = 55;

      const [p1, p2] = undoneBeans(changed, changes);

      expect(p1.bean_roast_information.roast_length).toBe(580.4);
      expect(p1.bean_roast_information.humidity).toBe(55);
      expect(p2).toEqual(beans[2]);
      expect(undoneBeans(beans, changes).length).toBe(0);
      expect(undoneBeans([], changes)).toEqual([]);
    });
  });
});
