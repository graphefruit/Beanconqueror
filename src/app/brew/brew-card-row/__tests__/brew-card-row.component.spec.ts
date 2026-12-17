import {
  ChangeDetectionStrategy,
  Component,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { IonContent } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../classes/brew/brew';
import { BREW_ACTION } from '../../../../enums/brews/brewAction';
import { ReducedMotion } from '../../../../services/a11y/reduced-motion.service';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import {
  BrewCardRow,
  withDayHeads,
} from '../../../../stores/brews/brew-list-view-rules';
import { BrewListStore } from '../../../../stores/brews/brew-list.store';
import { FakeStoreSource } from '../../../../stores/core/__tests__/fake-store-source';
import { CardLevel } from '../../../../stores/core/card-level-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import { BrewCardComponent } from '../../brew-card/brew-card.component';
import { BrewMenu } from '../../brew-menu';
import {
  BrewCardRowComponent,
  BrewStateHeads,
} from '../brew-card-row.component';
import { BrewCards } from '../brew-cards';

const measure = jasmine.createSpy('measure');

@Component({
  imports: [BrewCardRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of rows(); track row.key) {
      <app-brew-card-row [row]="row" [cards]="cards" [stateHeads]="heads()" />
    }
  `,
})
class HostComponent {
  public readonly rows = signal<readonly BrewCardRow[]>([]);
  public readonly level = signal<CardLevel>('standard');
  public readonly heads = signal<BrewStateHeads | undefined>(undefined);
  private readonly content = viewChild(IonContent);
  public readonly cards = new BrewCards(
    this.level,
    this.content,
    signal({ measure }),
  );
}

describe('BrewCardRowComponent', () => {
  let brews: FakeStoreSource;
  let menu: jasmine.SpyObj<BrewMenu>;

  beforeEach(async () => {
    brews = new FakeStoreSource();
    measure.calls.reset();
    menu = jasmine.createSpyObj<BrewMenu>('BrewMenu', ['pick', 'run']);
    menu.pick.and.resolveTo(BREW_ACTION.EDIT);
    menu.run.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: new FakeStoreSource() },
        { provide: UIMillStorage, useValue: new FakeStoreSource() },
        { provide: UIPreparationStorage, useValue: new FakeStoreSource() },
        { provide: SettingsStore, useValue: { settings: signal({}) } },
        { provide: WaterStore, useValue: { entries: signal([]) } },
        { provide: VesselStore, useValue: { entries: signal([]) } },
        { provide: BrewMenu, useValue: menu },
        { provide: ReducedMotion, useValue: { on: signal(true) } },
      ],
    });
    // The card itself is tested with the brew list; here, how it is wired.
    TestBed.overrideComponent(BrewCardComponent, {
      set: { template: '', imports: [] },
    });
    // 14 December 2026 twice and the day before, at noon UTC.
    const dec14 = Date.UTC(2026, 11, 14, 12) / 1000;
    await brews.load([
      { config: { uuid: 'new', unix_timestamp: dec14 } },
      { config: { uuid: 'mid', unix_timestamp: dec14 - 3600 } },
      { config: { uuid: 'old', unix_timestamp: dec14 - 86_400 } },
    ]);
  });

  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.componentInstance;
    host.rows.set(withDayHeads(TestBed.inject(BrewListStore).rows()));
    fixture.detectChanges();
    const cards = () =>
      fixture.debugElement
        .queryAll(By.directive(BrewCardComponent))
        .map((card) => card.componentInstance as BrewCardComponent);
    return { fixture, host, cards };
  }

  it('shows the heads of the first card of a day and the cards in the view of the list', () => {
    const { fixture, host, cards } = render();
    const element = fixture.nativeElement as HTMLElement;

    expect(cards().map((card) => card.brew().config.uuid)).toEqual([
      'new',
      'mid',
      'old',
    ]);
    expect(cards().map((card) => card.timeOnly())).toEqual([true, true, true]);
    expect(
      element.querySelectorAll('app-brew-day-head[kind="day"]').length,
    ).toBe(2);
    expect(
      element.querySelectorAll('app-brew-card[data-list-key]').length,
    ).toBe(3);

    host.level.set('compact');
    fixture.detectChanges();
    expect(cards().map((card) => card.level())).toEqual([
      'compact',
      'compact',
      'compact',
    ]);
    // Lower cards: the list measures them anew.
    expect(measure).toHaveBeenCalledTimes(1);
    expect(host.cards.estimate()(host.rows()[1])).toBe(100);
  });

  it('heads the first card of a state above the head of its day', () => {
    const { fixture, host } = render();
    const [first, ...rest] = host.rows();
    host.rows.set([
      { ...first, head: { state: 'archive', count: 3 } },
      ...rest,
    ]);
    host.heads.set({
      open: { label: 'Open', say: 'Open, 0 brews' },
      archive: { label: 'Archived', say: 'Archived, 3 brews' },
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const heads = element.querySelectorAll('app-group-head');
    expect(heads.length).toBe(1);
    expect(heads[0].querySelector('h2').getAttribute('aria-label')).toBe(
      'Archived, 3 brews',
    );
    // Before the heads of the day, in the order they are read.
    expect(
      heads[0].compareDocumentPosition(
        element.querySelector('app-brew-day-head'),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(host.cards.estimate()(host.rows()[0])).toBe(200 + 52 + 43);
  });

  it('insets the head of a state as the heads of the days below it', () => {
    const { fixture, host } = render();
    const [first, ...rest] = host.rows();
    host.rows.set([
      { ...first, head: { state: 'archive', count: 3 } },
      ...rest,
    ]);
    host.heads.set({
      open: { label: 'Open', say: 'Open, 0 brews' },
      archive: { label: 'Archived', say: 'Archived, 3 brews' },
    });
    const element = fixture.nativeElement as HTMLElement;
    element.style.setProperty('--bq-gutter', '16px');
    element.style.setProperty('--bq-space-1', '4px');
    fixture.detectChanges();
    const inset = (selector: string) =>
      getComputedStyle(element.querySelector(selector)).paddingInlineStart;
    expect(inset('app-group-head')).toBe('20px');
    expect(inset('app-group-head')).toBe(inset('app-brew-day-head'));
  });

  it('opens one card at a time and runs its heart, its buttons and its sheet', async () => {
    const { fixture, cards } = render();
    const [first, second] = cards();

    first.toggled.emit();
    fixture.detectChanges();
    expect(cards().map((card) => card.expanded())).toEqual([
      true,
      false,
      false,
    ]);
    second.toggled.emit();
    fixture.detectChanges();
    expect(cards().map((card) => card.expanded())).toEqual([
      false,
      true,
      false,
    ]);

    second.favourite.emit();
    second.action.emit(BREW_ACTION.REPEAT);
    await fixture.whenStable();
    expect(menu.run.calls.allArgs()).toEqual([
      [second.brew(), BREW_ACTION.TOGGLE_FAVOURITE],
      [second.brew(), BREW_ACTION.REPEAT],
    ]);

    let picked!: (role: BREW_ACTION | undefined) => void;
    menu.pick.and.returnValue(new Promise((resolve) => (picked = resolve)));
    second.more.emit();
    fixture.detectChanges();
    expect(cards().map((card) => card.menuOpen())).toEqual([
      false,
      true,
      false,
    ]);
    picked(BREW_ACTION.DELETE);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cards().map((card) => card.menuOpen())).toEqual([
      false,
      false,
      false,
    ]);
    expect(menu.run.calls.mostRecent().args).toEqual([
      second.brew(),
      BREW_ACTION.DELETE,
    ]);
  });

  it('closes the menu of a card also when its sheet fails to open', async () => {
    const { host } = render();
    menu.pick.and.rejectWith(new Error('sheet failed'));
    await expectAsync(host.cards.more(new Brew(), 'new')).toBeRejected();
    expect(host.cards.menuFor()).toBeNull();
    expect(menu.run.calls.count()).toBe(0);
  });
});
