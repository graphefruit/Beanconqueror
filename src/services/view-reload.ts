import { DOCUMENT, inject, Service } from '@angular/core';

/** Loads the page of the app again, which connects it to the database anew. */
@Service()
export class ViewReload {
  private readonly view = inject(DOCUMENT).defaultView;

  /**
   * Whether the app was just started and its page not loaded again since. Not
   * when the web view does not tell, so the start never reloads without end.
   */
  public isFirstLoad(): boolean {
    const [load] = this.view.performance.getEntriesByType(
      'navigation',
    ) as PerformanceNavigationTiming[];
    return load?.type === 'navigate';
  }

  /** Never resolves: the page goes away. */
  public reload(): Promise<never> {
    this.view.location.reload();
    return new Promise(() => undefined);
  }
}
