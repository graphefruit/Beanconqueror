/**
 * Live values written straight into the DOM, such as the tiles of the brew
 * form. While a full-screen view covers them, a write would still make the
 * WebView paint and raster them on every reading, which on an older phone
 * costs the visible graph frames. So covered elements keep their text, and
 * each gets its last one when uncovered. For the same reason a text that stands
 * there already is not written again.
 */
export class CoveredText {
  private covered = false;
  private readonly pending = new Map<Element, string>();

  public write(el: Element | undefined, text: string): void {
    if (!el) {
      return;
    }
    if (this.covered) {
      this.pending.set(el, text);
    } else {
      show(el, text);
    }
  }

  public setCovered(covered: boolean): void {
    this.covered = covered;
    if (!covered) {
      this.pending.forEach((text, el) => show(el, text));
      this.pending.clear();
    }
  }
}

function show(el: Element, text: string): void {
  if (el.textContent !== text) {
    el.textContent = text;
  }
}
