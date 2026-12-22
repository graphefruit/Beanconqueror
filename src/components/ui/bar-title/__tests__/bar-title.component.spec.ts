import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonContent } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UILog } from '../../../../services/uiLog';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../virtual-list/virtual-list.component';
import { BarTitleComponent } from '../bar-title.component';

/**
 * An earlier page Ionic keeps in the DOM, with the same title id, then the
 * page of the bar.
 */
@Component({
  imports: [BarTitleComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <section class="earlier">
      <ion-header></ion-header>
      <ion-content><h1 id="mill-title" tabindex="-1">Mühlen</h1></ion-content>
    </section>
    <section
      class="page"
      style="--bq-type-body: 1rem; --bq-space-1: 4px; --bq-space-2: 8px"
    >
      <ion-header>
        <button type="button" class="back">Profil</button>
        <app-bar-title title="Mühlen" titleId="mill-title" />
      </ion-header>
      <ion-content>
        <h1 id="mill-title" tabindex="-1">Mühlen</h1>
      </ion-content>
    </section>
  `,
})
class HostComponent {}

/** A page whose content is a virtual list. */
@Component({
  imports: [BarTitleComponent, VirtualListComponent, VirtualRowDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <section
      class="page"
      style="--bq-type-body: 1rem; --bq-space-1: 4px; --bq-space-2: 8px"
    >
      <ion-header>
        <app-bar-title title="Brühungen" titleId="brew-title" />
      </ion-header>
      <ion-content>
        <div id="scroller" style="height: 200px; overflow: auto">
          <h1 id="brew-title" tabindex="-1">Brühungen</h1>
          <app-virtual-list [items]="items" [itemKey]="key" [estimateSize]="50">
            <ng-template [appVirtualRow]="items" let-item>
              <p style="height: 50px">{{ item }}</p>
            </ng-template>
          </app-virtual-list>
        </div>
      </ion-content>
    </section>
  `,
  providers: [
    {
      provide: IonContent,
      useValue: {
        getScrollElement: () =>
          Promise.resolve(document.getElementById('scroller')),
      },
    },
  ],
})
class ListHostComponent {
  public readonly items = Array.from({ length: 50 }, (_, i) => `brew-${i}`);
  public readonly key = (item: string) => item;
}

describe('BarTitleComponent', () => {
  let fixture: ComponentFixture<unknown>;
  /** What the observer reports, as the test tells it. */
  let seen: (...inView: boolean[]) => void;
  let watched: { target: Element; root: Element | Document | null }[];
  let stopped: number;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function bar(): HTMLButtonElement {
    return element().querySelector('app-bar-title button');
  }

  async function create(host: new () => unknown): Promise<void> {
    fixture = TestBed.createComponent(host);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    watched = [];
    stopped = 0;
    spyOn(window, 'IntersectionObserver').and.callFake(
      class {
        private readonly root: Element | Document | null;
        public constructor(
          callback: IntersectionObserverCallback,
          options: IntersectionObserverInit,
        ) {
          this.root = options.root;
          seen = (...inView) =>
            callback(
              inView.map(
                (one) => ({ isIntersecting: one }) as IntersectionObserverEntry,
              ),
              this as unknown as IntersectionObserver,
            );
        }
        public observe(target: Element): void {
          watched.push({ target, root: this.root });
        }
        public disconnect(): void {
          stopped += 1;
        }
      } as unknown as (
        callback: IntersectionObserverCallback,
      ) => IntersectionObserver,
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
  });

  describe('on a page without a virtual list', () => {
    beforeEach(() => create(HostComponent));

    it('watches the large title of its own page within its content, not that of an earlier page', () => {
      const page = element().querySelector('.page');
      // The two titles are alike: compared by identity.
      expect(watched.length).toBe(1);
      expect(watched[0].target).toBe(page.querySelector('h1'));
      expect(watched[0].root).toBe(page.querySelector('ion-content'));
    });

    it('shows the title in the bar only while the large title is away', async () => {
      expect(bar().hidden).toBeTrue();
      seen(false);
      await fixture.whenStable();
      expect(bar().hidden).toBeFalse();
      // One name: a hidden part beside the text was read "Mühlen . …".
      expect(bar().getAttribute('aria-label')).toBe('Mühlen. LIST_HEAD_TO_TOP');
      expect(bar().textContent.trim()).toBe('Mühlen');
      seen(true);
      await fixture.whenStable();
      expect(bar().hidden).toBeTrue();
    });

    it('is set in the body size, bold, 2 after Back', () => {
      const style = getComputedStyle(bar());
      expect([style.fontSize, style.fontWeight]).toEqual(['16px', '700']);
      expect(style.marginInlineStart).toBe('2px');
    });

    it('follows the last of several changes reported at once', async () => {
      seen(false, true);
      await fixture.whenStable();
      expect(bar().hidden).toBeTrue();
      seen(true, false);
      await fixture.whenStable();
      expect(bar().hidden).toBeFalse();
    });

    it('leads to the top without motion and puts the focus on the large title', async () => {
      const page = element().querySelector('.page');
      const content = page.querySelector('ion-content') as HTMLElement & {
        scrollToTop: (duration?: number) => Promise<void>;
      };
      content.scrollToTop = jasmine
        .createSpy('scrollToTop')
        .and.resolveTo(undefined);
      seen(false);
      await fixture.whenStable();

      bar().click();

      expect(content.scrollToTop).toHaveBeenCalledOnceWith(0);
      expect(document.activeElement).toBe(page.querySelector('h1'));
    });

    it('stops watching when it goes', () => {
      fixture.destroy();
      expect(stopped).toBe(1);
    });
  });

  describe('on a page with a virtual list', () => {
    beforeEach(() => create(ListHostComponent));

    it('starts 4 in from the bar without Back, its text 8 further', () => {
      const style = getComputedStyle(bar());
      expect([style.marginInlineStart, style.paddingInlineStart]).toEqual([
        '4px',
        '8px',
      ]);
    });

    it('lets the list jump to its top, so it renders the rows there again', async () => {
      const content = element().querySelector('ion-content') as HTMLElement & {
        scrollToTop?: (duration?: number) => Promise<void>;
      };
      content.scrollToTop = jasmine.createSpy('scrollToTop');
      const listTop = spyOn(VirtualListComponent.prototype, 'scrollToTop');
      seen(false);
      await fixture.whenStable();

      bar().click();

      expect(listTop).toHaveBeenCalledTimes(1);
      expect(content.scrollToTop).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(element().querySelector('h1'));
    });
  });
});
