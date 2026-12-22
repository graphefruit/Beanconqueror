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

const NOT_SHOWN = 'script, style, noscript, template, svg, iframe';
const NOT_CONTENT = 'nav, aside, dialog, select, button';
/** Blocks of a shop that name other coffees or none, by a word of their name. */
const OTHER_BLOCKS =
  /(^|[^a-z])(related|recommend[a-z]*|upsells?|cross-?sells?|recently|cart|cookies?|newsletter|reviews?|breadcrumbs?|mega-?menu)(?![a-z])/i;
/** Shops keep the description and the reviews in one block. */
const PRODUCT_BLOCKS = /descri|detail|propert/i;
const MAIN = 'main, [role="main"]';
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
  const product = productData(page);
  const data = product.texts.flatMap(linesOf);
  // Shops leave the text for search engines of another coffee there, with
  // its origin, so it counts only where the product has no description.
  const described =
    product.described || !!page.querySelector('[itemprop="description"]');
  const head = [
    page.title,
    metaContent(page, 'og:title'),
    ...(described
      ? []
      : [
          metaContent(page, 'description'),
          metaContent(page, 'og:description'),
        ]),
  ].flatMap(linesOf);
  // Repeated lines stay: each coffee of a blend has its own "Washed".
  const content = linesOf(contentText(page));
  const shown = squeezed(content.join(''));
  const text = [
    ...new Set(head),
    ...content,
    // Mostly the text of the page once more, so only what is not shown.
    ...new Set(data.filter((line) => !shown.includes(squeezed(line)))),
  ].join('\n');
  return text.length < MIN_TEXT
    ? undefined
    : text.slice(0, PRODUCT_PAGE_MAX_TEXT);
}

function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');
}

function squeezed(text: string): string {
  return text.replace(/\s/g, '');
}

function metaContent(page: Document, name: string): string {
  return (
    page
      .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
      ?.getAttribute('content') ?? ''
  );
}

interface ProductData {
  readonly texts: string[];
  described: boolean;
}

/** Name, brand and description of the schema.org products of the page. */
function productData(page: Document): ProductData {
  const data: ProductData = { texts: [], described: false };
  for (const script of Array.from(
    page.querySelectorAll('script[type="application/ld+json"]'),
  )) {
    try {
      collectProducts(JSON.parse(script.textContent ?? ''), data);
    } catch {
      // Broken data of the shop: the text of the page is still there.
    }
  }
  return data;
}

function collectProducts(data: unknown, product: ProductData): void {
  if (Array.isArray(data)) {
    data.forEach((entry) => collectProducts(entry, product));
    return;
  }
  if (data === null || typeof data !== 'object') {
    return;
  }
  const entry = data as Record<string, unknown>;
  collectProducts(entry['@graph'], product);
  const type = entry['@type'];
  if (type !== 'Product' && type !== 'ProductGroup') {
    return;
  }
  const brand = entry.brand as { name?: unknown } | null | undefined;
  for (const text of [entry.name, brand?.name, entry.description]) {
    if (typeof text === 'string') {
      product.texts.push(plainText(text));
    }
  }
  product.described ||=
    typeof entry.description === 'string' && entry.description.trim() !== '';
}

/** A description may hold markup. */
function plainText(text: string): string {
  return blockText(new DOMParser().parseFromString(text, 'text/html').body);
}

/** The main part of the page; the whole page where that holds next to nothing. */
function contentText(page: Document): string {
  removeAll(page.querySelectorAll(NOT_SHOWN));
  const half = textLength(page.querySelector(MAIN) ?? page.body) / 2;
  removeAll(
    page.body.querySelectorAll('[id], [class]'),
    (element) =>
      isOtherBlock(element) &&
      // A wrapper around the product can carry such a name too.
      !element.querySelector('h1') &&
      textLength(element) < half,
  );
  removeAll(page.querySelectorAll(NOT_CONTENT));
  // Those of the product hold its name and notes.
  removeAll(
    page.querySelectorAll('header, footer'),
    (element) => !element.closest(`${MAIN}, article`),
  );
  const main = page.querySelector(MAIN);
  const text = main ? blockText(main) : '';
  return text.trim().length < MIN_TEXT ? blockText(page.body) : text;
}

function isOtherBlock(element: Element): boolean {
  const names = `${element.id} ${element.getAttribute('class') ?? ''}`;
  return OTHER_BLOCKS.test(names) && !PRODUCT_BLOCKS.test(names);
}

function textLength(element: Element): number {
  return squeezed(element.textContent ?? '').length;
}

function removeAll(
  elements: NodeListOf<Element>,
  when: (element: Element) => boolean = () => true,
): void {
  elements.forEach((element) => {
    if (when(element)) {
      element.remove();
    }
  });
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
