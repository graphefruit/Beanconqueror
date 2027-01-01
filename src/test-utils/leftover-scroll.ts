/**
 * A browser tells of a scroll with the next frame, also when the page has gone by then. So the
 * content of a page that a test has scrolled would start its timer in the test after it, whose
 * fake clock reports that one as left behind. Called before the pages of a test are removed.
 */
export function muteScrollOnceRemoved(root: ParentNode = document): void {
  for (const content of root.querySelectorAll('ion-content')) {
    content.shadowRoot?.addEventListener(
      'scroll',
      (event) => {
        if (!content.isConnected) {
          event.stopImmediatePropagation();
        }
      },
      { capture: true },
    );
  }
}
