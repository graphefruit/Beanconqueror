import { Bean } from '../../../../classes/bean/bean';
import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { StorageClass } from '../../../../classes/storageClass';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { BeansAddComponent } from '../beans-add.component';

describe('The form for a bean roasted from a green bean', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;

  it('starts with the sorts of the green bean and leaves them as they are', async () => {
    const greenBean = new GreenBean();
    greenBean.bean_information = [sort('Kenya')];
    const form = Object.assign(Object.create(BeansAddComponent.prototype), {
      data: new Bean(),
      greenBean,
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      uiHelper: {
        cloneData: (value: unknown) => StorageClass.cloneData(value),
      },
    }) as BeansAddComponent;

    await form.ionViewWillEnter();
    expect(form.data.bean_information).toEqual([sort('Kenya')]);
    form.data.bean_information[0].country = 'Brazil';
    form.data.bean_information.push(sort('Peru'));

    expect(greenBean.bean_information).toEqual([sort('Kenya')]);
  });
});

describe('The form for a repeated bean', () => {
  it('shows its tabs only once the bean is filled in, photos included', async () => {
    const template = Object.assign(new Bean(), {
      name: 'Guji',
      attachments: ['photo.jpg'],
    });
    let copied: (path: string) => void;
    const form = Object.assign(Object.create(BeansAddComponent.prototype), {
      data: new Bean(),
      bean_template: template,
      settings: { bean_manage_parameters: { bean_information: true } },
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      uiHelper: {
        cloneData: (value: unknown) => StorageClass.cloneData(value),
      },
      uiFileHelper: {
        duplicateInternalFile: () =>
          new Promise<string>((resolve) => (copied = resolve)),
      },
    }) as BeansAddComponent;

    const entered = form.ionViewWillEnter();
    await Promise.resolve();
    expect(form.data.name).toBe('Guji');
    expect(form.loaded).not.toBeTrue();

    copied('copy.jpg');
    await entered;

    expect(form.loaded).toBeTrue();
    expect(form.data.attachments).toEqual(['copy.jpg']);
  });
});
