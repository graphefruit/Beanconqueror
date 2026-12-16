import { ServerBean } from '../../../models/bean/serverBean';
import { BeanMapper } from '../beanMapper';

/** A roaster's bean as the server sends it for a scanned code. */
function serverBean(changes: Partial<ServerBean> = {}): ServerBean {
  return Object.assign(new ServerBean(), {
    name: 'Roaster bean',
    roaster: 'Roastery',
    roast: 0,
    roast_custom: '',
    roast_range: 3,
    roastingDate: '2026-03-01T08:00:00.000Z',
    note: 'Note',
    aromatics: 'Cherry',
    weight: 250,
    cost: 12.5,
    cupping_points: 88,
    decaffeinated: false,
    url: 'https://roaster.example/bean',
    ean_article_number: '4006381333931',
    bean_roasting_type: 0,
    beanMix: 1,
    qr_code: 'QR-1',
    bean_information: [],
    attachment: [],
    error: null,
    ...changes,
  });
}

describe('BeanMapper: a bean scanned from a roaster', () => {
  const mapped = (changes: Partial<ServerBean> = {}) =>
    new BeanMapper().mapServerToClientBean(serverBean(changes));

  it('reads the roast degree from its number', async () => {
    const roasts = [
      'UNKNOWN',
      'CINNAMON_ROAST',
      'AMERICAN_ROAST',
      'NEW_ENGLAND_ROAST',
      'HALF_CITY_ROAST',
      'MODERATE_LIGHT_ROAST',
      'CITY_ROAST',
      'CITY_PLUS_ROAST',
      'FULL_CITY_ROAST',
      'FULL_CITY_PLUS_ROAST',
      'ITALIAN_ROAST',
      'VIEANNA_ROAST',
      'FRENCH_ROAST',
      'CUSTOM_ROAST',
    ];
    for (const [code, roast] of roasts.entries()) {
      expect((await mapped({ roast: code })).roast)
        .withContext(String(code))
        .toBe(roast as never);
    }
  });

  it('reads blend or single origin from its number', async () => {
    expect((await mapped({ beanMix: 0 })).beanMix).toBe('UNKNOWN' as never);
    expect((await mapped({ beanMix: 1 })).beanMix).toBe(
      'SINGLE_ORIGIN' as never,
    );
    expect((await mapped({ beanMix: 2 })).beanMix).toBe('BLEND' as never);
  });

  it('reads the roasting type from its number', async () => {
    const types = ['FILTER', 'ESPRESSO', 'OMNI', 'UNKNOWN'];
    for (const [code, type] of types.entries()) {
      expect((await mapped({ bean_roasting_type: code })).bean_roasting_type)
        .withContext(String(code))
        .toBe(type as never);
    }
  });

  it('takes over the data of the roaster, the cupping points as text', async () => {
    const bean = await mapped({ co2e_kg: 1.4 });

    expect(bean.name).toBe('Roaster bean');
    expect(bean.roaster).toBe('Roastery');
    expect(bean.roast_range).toBe(3);
    expect(bean.roastingDate).toBe('2026-03-01T08:00:00.000Z');
    expect(bean.note).toBe('Note');
    expect(bean.aromatics).toBe('Cherry');
    expect(bean.weight).toBe(250);
    expect(bean.cost).toBe(12.5);
    expect(bean.cupping_points).toBe('88');
    expect(bean.url).toBe('https://roaster.example/bean');
    expect(bean.ean_article_number).toBe('4006381333931');
    expect(bean.qr_code).toBe('QR-1');
    expect(bean.co2e_kg).toBe(1.4);
  });

  it('leaves the roasting date empty when the roaster sends none', async () => {
    expect((await mapped({ roastingDate: null })).roastingDate).toBe('');
    expect((await mapped({ roastingDate: '' })).roastingDate).toBe('');
  });

  it('takes over every variety of a blend', async () => {
    const variety = (country: string, percentage: number) => ({
      country,
      region: 'Region',
      farm: 'Farm',
      farmer: 'Farmer',
      elevation: '1800',
      harvest_time: '2025',
      variety: 'SL28',
      processing: 'Washed',
      certification: 'Organic',
      percentage,
      fob_price: 5,
      purchasing_price: 7,
    });

    const bean = await mapped({
      beanMix: 2,
      bean_information: [variety('Kenya', 60), variety('Brazil', 40)],
    });

    expect(bean.bean_information).toEqual([
      variety('Kenya', 60),
      variety('Brazil', 40),
    ]);
  });

  it('gives no bean for an answer it cannot read', async () => {
    expect(await mapped({ bean_information: undefined })).toBeNull();
  });
});

describe('BeanMapper.mapServerToClientBean', () => {
  async function cuppingPointsOf(points: number | null): Promise<string> {
    const fromServer = new ServerBean();
    fromServer.cupping_points = points;
    fromServer.bean_information = [];
    return (await new BeanMapper().mapServerToClientBean(fromServer))
      .cupping_points;
  }

  it('takes the cupping points of the roaster', async () => {
    expect(await cuppingPointsOf(86)).toBe('86');
  });

  it('leaves the cupping points empty when the server has none', async () => {
    expect(await cuppingPointsOf(0)).toBe('');
    expect(await cuppingPointsOf(null)).toBe('');
  });
});
