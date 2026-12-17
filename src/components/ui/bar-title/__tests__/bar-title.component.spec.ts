import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { BarTitleComponent } from '../bar-title.component';

@Component({
  imports: [BarTitleComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <div class="ion-page">
      <header><app-bar-title title="Mühlen" titleId="mill-title" /></header>
      <ion-content>
        <h1 id="mill-title" tabindex="-1">Mühlen</h1>
      </ion-content>
    </div>
  `,
})
class HostComponent {}

describe('BarTitleComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  /** Whether the title is in view, as the test tells it. */
  let seen: (inView: boolean) => void;
  let watched: { target: Element; root: Element | Document | null }[];
  let stopped: number;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function bar(): HTMLButtonElement {
    return element().querySelector('app-bar-title button');
  }

  beforeEach(async () => {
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
          seen = (inView) =>
            callback(
              [{ isIntersecting: inView } as IntersectionObserverEntry],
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
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('watches the large title of its page within the content', () => {
    expect(watched).toEqual([
      {
        target: element().querySelector('h1'),
        root: element().querySelector('ion-content'),
      },
    ]);
  });

  it('shows the title in the bar only while the large title is away', async () => {
    expect(bar().hidden).toBeTrue();
    seen(false);
    await fixture.whenStable();
    expect(bar().hidden).toBeFalse();
    expect(bar().textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Mühlen. LIST_HEAD_TO_TOP',
    );
    seen(true);
    await fixture.whenStable();
    expect(bar().hidden).toBeTrue();
  });

  it('leads to the top without motion and puts the focus on the large title', async () => {
    const content = element().querySelector('ion-content') as HTMLElement & {
      scrollToTop: (duration?: number) => Promise<void>;
    };
    content.scrollToTop = jasmine
      .createSpy('scrollToTop')
      .and.resolveTo(undefined);
    seen(false);
    await fixture.whenStable();

    bar().click();

    expect(content.scrollToTop).toHaveBeenCalledOnceWith(0);
    expect(document.activeElement).toBe(element().querySelector('h1'));
  });

  it('stops watching when it goes', () => {
    fixture.destroy();
    expect(stopped).toBe(1);
  });
});
