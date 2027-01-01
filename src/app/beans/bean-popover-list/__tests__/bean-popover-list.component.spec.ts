import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { VirtualListComponent } from '../../../../components/virtual-list/virtual-list.component';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { AllRowsComponent } from '../../../../test-utils/all-rows';
import { BeanCardComponent } from '../../bean-card/bean-card.component';
import { BeanPopoverListComponent } from '../bean-popover-list.component';

@Component({ selector: 'app-bean-card', template: '{{ bean().name }}' })
class CardStubComponent {
  public readonly bean = input.required<Bean>();
  public readonly level = input('');
  public readonly withActions = input(true);
  public readonly expanded = input(false);
  public readonly toggled = output<void>();
}

describe('BeanPopoverListComponent', () => {
  const beans = ['Kiambu AA', 'Daterra'].map((name) => {
    const bean = new Bean();
    bean.name = name;
    bean.config.uuid = name;
    return bean;
  });
  let dismiss: jasmine.Spy;

  async function shown() {
    const fixture = TestBed.createComponent(BeanPopoverListComponent);
    fixture.componentRef.setInput('beansList', beans);
    await fixture.whenStable();
    const cards = () =>
      fixture.debugElement
        .queryAll(By.directive(CardStubComponent))
        .map((each) => each.componentInstance as CardStubComponent);
    return { fixture, cards };
  }

  beforeEach(() => {
    localStorage.removeItem('CARD_LEVEL_BEANS');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [BeanPopoverListComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
      ],
    }).overrideComponent(BeanPopoverListComponent, {
      remove: { imports: [BeanCardComponent, VirtualListComponent] },
      add: { imports: [CardStubComponent, AllRowsComponent] },
    });
  });

  it('shows the beans of the import on the cards of the list, only to look at', async () => {
    const { cards } = await shown();
    expect(cards().map((card) => card.bean().name)).toEqual([
      'Kiambu AA',
      'Daterra',
    ]);
    for (const card of cards()) {
      expect(card.withActions()).toBeFalse();
      expect(card.level()).toBe('compact');
    }
  });

  it('opens one card at a time and closes it again', async () => {
    const { fixture, cards } = await shown();
    const open = () => cards().map((card) => card.expanded());

    cards()[0].toggled.emit();
    await fixture.whenStable();
    expect(open()).toEqual([true, false]);
    cards()[1].toggled.emit();
    await fixture.whenStable();
    expect(open()).toEqual([false, true]);
    cards()[1].toggled.emit();
    await fixture.whenStable();
    expect(open()).toEqual([false, false]);
  });

  it('closes its own dialog', async () => {
    const { fixture } = await shown();
    fixture.componentInstance.dismiss();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BeanPopoverListComponent.COMPONENT_ID,
    );
  });
});
