import { TestBed } from '@angular/core/testing';

import { GreenBean } from '../../../../../classes/green-bean/green-bean';
import { IBeanInformation } from '../../../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../../../interfaces/green-bean/iGreenBean';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { GreenBeanCommands } from '../../../../../stores/green-beans/green-bean-commands';
import { BeanFormHarness } from '../../../../../test-utils/bean-form-harness';
import { GreenBeanEditComponent } from '../green-bean-edit.component';

/** The template is left out: the tabs have their own specs. */
describe('GreenBeanEditComponent', () => {
  const sort = (country: string) => ({ country }) as IBeanInformation;
  let harness: BeanFormHarness;
  let steps: string[];
  let edit: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let report: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    harness = new BeanFormHarness();
    edit = harness.command('edit');
    ({ steps, showMessage, report, trackEvent } = harness);
    harness.withoutTemplate(GreenBeanEditComponent);
    TestBed.configureTestingModule({
      providers: [
        ...harness.providers(),
        { provide: GreenBeanCommands, useValue: { edit } },
      ],
    });
  });

  /** A stored green bean as the store hands it out: frozen in dev mode. */
  function stored(fields: Partial<IGreenBean> = {}): DeepReadonly<IGreenBean> {
    const greenBean = Object.assign(new GreenBean(), {
      name: 'Kenya',
      bean_information: [sort('Kenya'), sort('Ethiopia')],
      ...fields,
    });
    greenBean.config.uuid = 'stored';
    return freezeInDev(JSON.parse(JSON.stringify(greenBean)) as IGreenBean);
  }

  function open(greenBean: DeepReadonly<IGreenBean>): GreenBeanEditComponent {
    const fixture = TestBed.createComponent(GreenBeanEditComponent);
    fixture.componentRef.setInput('greenBean', greenBean);
    const form = fixture.componentInstance;
    form.ionViewWillEnter();
    return form;
  }

  it('works on a copy, so the stored green bean stays as it is until it is saved', () => {
    const entry = stored();

    const form = open(entry);
    form.data().name = 'Brazil';
    form.data().bean_information[0].country = 'Brazil';
    form.data().bean_information.splice(1, 1);
    form.data().bean_information.push(sort('Peru'));

    expect(form.data()).toBeInstanceOf(GreenBean);
    expect(entry.name).toBe('Kenya');
    expect(entry.bean_information).toEqual([sort('Kenya'), sort('Ethiopia')]);
    expect(form.data().bean_information).toEqual([
      sort('Brazil'),
      sort('Peru'),
    ]);
    expect(trackEvent).toHaveBeenCalledOnceWith('GREEN_BEAN', 'EDIT');
  });

  it('saves the draft through the commands, then deletes removed photos, tells, tracks and closes', async () => {
    const form = open(stored());
    form.data().name = 'Brazil';

    await form.editBean();

    expect(edit).toHaveBeenCalledOnceWith(form.data());
    expect(steps).toEqual([
      'edit Brazil',
      'delete removed photos',
      'toast TOAST_GREEN_BEAN_EDITED_SUCCESSFULLY',
      'dismiss undefined green-bean-edit',
    ]);
    expect(trackEvent).toHaveBeenCalledWith('GREEN_BEAN', 'EDIT_FINISH');
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stays open with one message, no toast and the removed photos kept when nothing was saved', async () => {
    harness.saved = false;
    const form = open(stored());

    await form.editBean();

    expect(steps).toEqual(['edit Kenya']);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(trackEvent).not.toHaveBeenCalledWith('GREEN_BEAN', 'EDIT_FINISH');
  });

  it('stays open without a second message when the collection told of the failure', async () => {
    harness.saved = false;
    harness.reported = 1;
    const form = open(stored());

    await form.editBean();

    expect(steps).toEqual(['edit Kenya']);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('saves nothing without a name and points to the general tab', async () => {
    const form = open(stored());
    form.data().name = ' ';
    form.segment.set('sortinformation');
    report.and.callFake((_host: HTMLElement, show: () => void) => {
      show();
      return Promise.resolve();
    });

    await form.editBean();

    expect(edit).not.toHaveBeenCalled();
    expect(form.segment()).toBe('general');
    expect(steps).toEqual([]);
  });

  it('closes without storing anything on cancel', () => {
    const form = open(stored());
    form.data().name = 'Dropped';

    form.dismiss();

    expect(edit).not.toHaveBeenCalled();
    expect(steps).toEqual(['dismiss undefined green-bean-edit']);
  });
});
