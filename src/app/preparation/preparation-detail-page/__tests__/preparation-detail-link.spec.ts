import { routes } from '../../../home/home.routes';
import {
  preparationDetailLink,
  preparationMachineLink,
  PREPARATIONS_PATH,
} from '../preparation-detail-link';

describe('preparationDetailLink', () => {
  it('leads to the detail route of the method in the profile tab', () => {
    expect(preparationDetailLink('v60')).toEqual([PREPARATIONS_PATH, 'v60']);
    expect(PREPARATIONS_PATH).toBe('/home/profile/preparations');
    expect(
      routes.some((route) => route.path === 'profile/preparations/:uuid'),
    ).toBeTrue();
  });

  it('leads to the machine page of the method', () => {
    expect(preparationMachineLink('v60')).toEqual([
      PREPARATIONS_PATH,
      'v60',
      'machine',
    ]);
    expect(
      routes.some(
        (route) => route.path === 'profile/preparations/:uuid/machine',
      ),
    ).toBeTrue();
  });
});
