import { Bean } from '../classes/bean/bean';
import { IBeanInformation } from '../interfaces/bean/iBeanInformation';

/**
 * Create a Bean with default values.
 * Override specific properties as needed.
 */
export function createBean(overrides: Partial<Bean> = {}): Bean {
  const bean = new Bean();
  Object.assign(bean, overrides);
  return bean;
}

/**
 * Create an IBeanInformation with empty/default values.
 */
export function createEmptyBeanInformation(): IBeanInformation {
  return {
    country: '',
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing: '',
    certification: '',
    purchasing_price: 0,
    fob_price: 0,
  } as IBeanInformation;
}
