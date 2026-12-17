import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { GreenBean } from '../../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../../classes/settings/settings';
import { BeanInformationComponent } from '../../../../../components/bean-information/bean-information.component';
import { BeanDetailSortInformationComponent } from '../../../../../components/beans/detail/bean-detail-sort-information/bean-detail-sort-information.component';
import { IGreenBean } from '../../../../../interfaces/green-bean/iGreenBean';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { BeanStore } from '../../../../../stores/beans/bean.store';
import {
  DeepReadonly,
  freezeInDev,
} from '../../../../../stores/core/read-only';
import { SettingsStore } from '../../../../../stores/settings/settings.store';
import { GreenBeanDetailComponent } from '../green-bean-detail.component';

/** The bean card is covered on its own. */
@Component({ selector: 'bean-information', template: '' })
class BeanInformationStubComponent {
  public readonly bean = input<unknown>();
}

/** The varieties are covered on their own. */
@Component({ selector: 'bean-detail-sort-information', template: '' })
class SortInformationStubComponent {
  public readonly data = input<unknown>();
}

function greenBean(fields: Partial<IGreenBean> = {}): DeepReadonly<IGreenBean> {
  const entry = new GreenBean();
  entry.config.uuid = 'brazil';
  entry.name = 'Brazil';
  Object.assign(entry, fields);
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IGreenBean);
}

const roast = (uuid: string, greenBeanUuid: string) => ({
  config: { uuid },
  bean_roast_information: { bean_uuid: greenBeanUuid },
});

describe('GreenBeanDetailComponent', () => {
  const beans = signal<readonly unknown[]>([]);
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    beans.set([
      roast('first', 'brazil'),
      roast('other', 'kenya'),
      roast('second', 'brazil'),
    ]);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [GreenBeanDetailComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({ ...new Settings(), date_format: 'D.M.YY' }),
          },
        },
      ],
    });
    TestBed.overrideComponent(GreenBeanDetailComponent, {
      remove: {
        imports: [BeanInformationComponent, BeanDetailSortInformationComponent],
      },
      add: {
        imports: [BeanInformationStubComponent, SortInformationStubComponent],
      },
    });
  });

  function render(entry: DeepReadonly<IGreenBean>) {
    const fixture = TestBed.createComponent(GreenBeanDetailComponent);
    fixture.componentRef.setInput('greenBean', entry);
    fixture.detectChanges();
    return fixture;
  }

  const values = (element: HTMLElement) =>
    [...element.querySelectorAll('.field-value, pre')].map((value) =>
      value.textContent?.trim(),
    );

  it('shows the fields of the green bean it was opened with', () => {
    const fixture = render(
      greenBean({
        date: '2026-01-30',
        weight: 5000,
        cost: 45,
        aromatics: 'Nuts',
        cupping_points: '86',
        decaffeinated: true,
        url: 'https://example.com',
        ean_article_number: '4006',
        note: 'Cooperative',
      }),
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(values(element)).toEqual([
      'Brazil',
      '30.1.26',
      '5000',
      '45',
      'Nuts',
      '86',
      'https://example.com',
      '4006',
      'Cooperative',
    ]);
    const checked = [...element.querySelectorAll('ion-checkbox')].map(
      (box) => (box as HTMLElement & { checked: boolean }).checked,
    );
    expect(checked).toEqual([true, false]);
    expect(values(render(greenBean()).nativeElement as HTMLElement)[1]).toBe(
      '-',
    );
  });

  it('shows the varieties and the beans roasted from it in their tabs, following the beans', () => {
    const entry = greenBean();
    const fixture = render(entry);
    const element = fixture.nativeElement as HTMLElement;

    fixture.componentInstance.segment.set('sortinformation');
    fixture.detectChanges();
    const varieties = fixture.debugElement.query(
      (node) => node.componentInstance instanceof SortInformationStubComponent,
    ).componentInstance as SortInformationStubComponent;
    expect(varieties.data()).toBe(entry);

    fixture.componentInstance.segment.set('linked');
    fixture.detectChanges();
    const shown = () =>
      fixture.debugElement
        .queryAll(
          (node) =>
            node.componentInstance instanceof BeanInformationStubComponent,
        )
        .map((node) => {
          const card = node.componentInstance as BeanInformationStubComponent;
          return (card.bean() as { config: { uuid: string } }).config.uuid;
        });
    expect(shown()).toEqual(['first', 'second']);
    expect(element.textContent).not.toContain(
      'ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET',
    );

    beans.set([roast('other', 'kenya')]);
    fixture.detectChanges();
    expect(shown()).toEqual([]);
    expect(element.textContent).toContain(
      'ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET',
    );
  });

  it('shows each frozen portion and the empty rest of the bag as a bean of its own, in stored order', () => {
    const portion = (uuid: string, date: string, fields = {}) => ({
      ...roast(uuid, 'brazil'),
      roastingDate: date,
      ...fields,
    });
    beans.set([
      portion('newer', '2026-12-12'),
      portion('portion-1', '2026-11-28', { frozenGroupId: 'bag', weight: 78 }),
      portion('rest', '2026-11-28', { weight: 0 }),
      portion('older', '2026-10-31'),
      portion('portion-2', '2026-11-28', { frozenGroupId: 'bag', weight: 39 }),
    ]);
    const fixture = render(greenBean());
    fixture.componentInstance.segment.set('linked');
    fixture.detectChanges();

    expect(
      fixture.debugElement
        .queryAll(
          (node) =>
            node.componentInstance instanceof BeanInformationStubComponent,
        )
        .map(
          (node) =>
            (
              (
                node.componentInstance as BeanInformationStubComponent
              ).bean() as {
                config: { uuid: string };
              }
            ).config.uuid,
        ),
    ).toEqual(['newer', 'portion-1', 'rest', 'older', 'portion-2']);
  });

  it('tracks the view and closes as its own dialog', () => {
    const detail = render(greenBean()).componentInstance;

    detail.ionViewWillEnter();
    detail.dismiss();

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      GreenBeanDetailComponent.COMPONENT_ID,
    );
  });
});
