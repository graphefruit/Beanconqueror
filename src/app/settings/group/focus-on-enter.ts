import { ElementRef, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { focusSetting } from './focus-setting';

/**
 * For a page opened with `?focus=<setting id>` from the settings search: the
 * returned function belongs in `ionViewDidEnter`, since focus set before the
 * transition ends is lost. Each target takes focus once; back on the page,
 * focus stays where the user left it. Call in an injection context.
 */
export function focusOnEnter(): () => Promise<void> {
  const route = inject(ActivatedRoute);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  let focused: string | null = null;
  return async () => {
    const id = route.snapshot.queryParamMap.get('focus');
    if (id === null || id === focused) {
      return;
    }
    focused = id;
    await focusSetting(host, id);
  };
}
