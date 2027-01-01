import {
  afterNextRender,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Service,
  Signal,
  signal,
  Type,
} from '@angular/core';

import { isInSight } from '../ui/sheet/in-sight';

/** What the head of a page has below its bar and rolls away under it. */
export interface RollingHead<T = unknown> {
  /** The component that draws it. */
  readonly block: T;
  readonly element: HTMLElement;
  /** Whether it has rolled away. */
  readonly rolled: Signal<boolean>;
}

/**
 * The heads on the pages now. The bar of a page lies in its header, what rolls
 * away in its content, often in a template of its own or in another component,
 * so the two find each other here.
 */
@Service()
class RollingHeads {
  public readonly all = signal<readonly RollingHead[]>([]);
}

/**
 * Tells the bar of its page about this block, for as long as it is there, and
 * whether it has rolled away. To be called as the block is made.
 */
export function rollsAwayUnderBar<T>(block: T): RollingHead<T> {
  const { all } = inject(RollingHeads);
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const inSight = isInSight(() => element);
  const head = { block, element, rolled: computed(() => !inSight()) };
  // Once it has its place on the page, by which its bar finds it.
  afterNextRender(() => all.update((heads) => [...heads, head]));
  inject(DestroyRef).onDestroy(() =>
    all.update((heads) => heads.filter((one) => one !== head)),
  );
  return head;
}

/**
 * The block of this kind that rolls away under the bar, or in the page, in which
 * it is called, in an injection context. Ionic keeps earlier pages in the DOM, possibly the
 * same page twice: it is the one on the page, or in the column, whose header
 * holds the bar.
 */
export function headBelowBar<T>(
  kind: Type<T>,
): Signal<RollingHead<T> | undefined> {
  const bar = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const { all } = inject(RollingHeads);
  return computed(() => {
    const page = bar.closest('ion-header')?.parentElement ?? bar;
    return all().find(
      (head): head is RollingHead<T> =>
        head.block instanceof kind && page.contains(head.element),
    );
  });
}
