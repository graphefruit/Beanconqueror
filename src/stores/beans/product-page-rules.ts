/** What the text of a product page may take of the prompt. */
export const PRODUCT_PAGE_MAX_TEXT = 12_000;
/** A page with less text is a check for bots or draws itself by script. */
const MIN_TEXT = 100;

/** The web address the user typed or pasted; nothing when it is none. */
export function productPageUrl(typed: string): string | undefined {
  const text = typed.trim();
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`,
    );
  } catch {
    return undefined;
  }
  const web = url.protocol === 'https:' || url.protocol === 'http:';
  return web && url.hostname.includes('.') && !url.username
    ? url.href
    : undefined;
}

const NOT_CONTENT =
  'script, style, noscript, template, svg, iframe, nav, header, footer, aside, dialog, select, button';
/** Blocks of a shop that name other coffees or none. */
const OTHER_BLOCKS =
  /related|recommend|upsell|cross-?sell|recently|cart|cookie|newsletter|review|breadcrumb|mega-?menu/i;
const BLOCKS =
  'address, article, br, dd, details, div, dl, dt, figcaption, h1, h2, h3, h4, h5, h6, li, main, ol, p, section, summary, table, td, th, tr, ul';

/**
 * What a product page says about its coffee: title, description, the product
 * data for search engines and the text of the page without menus, scripts and
 * other products; nothing when it holds too little to read.
 */
export function productPageText(html: string): string | undefined {
  // A parsed document runs no script and loads no picture.
  const page = new DOMParser().parseFromString(html, 'text/html');
  const lines = [
    page.title,
    metaContent(page, 'og:title'),
    metaContent(page, 'description'),
    metaContent(page, 'og:description'),
    ...productData(page),
    ...contentText(page),
  ]
    .flatMap((text) => text.split('\n'))
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');
  const text = [...new Set(lines)].join('\n');
  return text.length < MIN_TEXT
    ? undefined
    : text.slice(0, PRODUCT_PAGE_MAX_TEXT);
}

function metaContent(page: Document, name: string): string {
  return (
    page
      .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
      ?.getAttribute('content') ?? ''
  );
}

/** Name, brand and description of the schema.org products of the page. */
function productData(page: Document): string[] {
  const texts: string[] = [];
  for (const script of Array.from(
    page.querySelectorAll('script[type="application/ld+json"]'),
  )) {
    try {
      collectProducts(JSON.parse(script.textContent ?? ''), texts);
    } catch {
      // Broken data of the shop: the text of the page is still there.
    }
  }
  return texts;
}

function collectProducts(data: unknown, texts: string[]): void {
  if (Array.isArray(data)) {
    data.forEach((entry) => collectProducts(entry, texts));
    return;
  }
  if (data === null || typeof data !== 'object') {
    return;
  }
  const entry = data as Record<string, unknown>;
  collectProducts(entry['@graph'], texts);
  const type = entry['@type'];
  if (type !== 'Product' && type !== 'ProductGroup') {
    return;
  }
  const brand = entry.brand as { name?: unknown } | null | undefined;
  for (const text of [entry.name, brand?.name, entry.description]) {
    if (typeof text === 'string') {
      texts.push(plainText(text));
    }
  }
}

/** A description may hold markup. */
function plainText(text: string): string {
  return blockText(new DOMParser().parseFromString(text, 'text/html').body);
}

/** The main part of the page; the whole page where that holds next to nothing. */
function contentText(page: Document): string[] {
  page.querySelectorAll(NOT_CONTENT).forEach((element) => element.remove());
  page.body.querySelectorAll('[id], [class]').forEach((element) => {
    const names = `${element.id} ${element.getAttribute('class') ?? ''}`;
    // A wrapper around the product can carry such a name too.
    if (OTHER_BLOCKS.test(names) && !element.querySelector('h1')) {
      element.remove();
    }
  });
  const main = page.querySelector('main, [role="main"]');
  const text = main ? blockText(main) : '';
  return [text.trim().length < MIN_TEXT ? blockText(page.body) : text];
}

/** The text with a line for each block, as it is read on the page. */
function blockText(element: Element): string {
  // Line breaks of the source are spaces on the page.
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    text.data = text.data.replace(/\s+/g, ' ');
  }
  element.querySelectorAll(BLOCKS).forEach((block) => {
    block.before('\n');
    block.after('\n');
  });
  return element.textContent ?? '';
}
