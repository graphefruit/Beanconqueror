import { ServerBean } from '../../../models/bean/serverBean';
import { BeanMapper } from '../beanMapper';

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
