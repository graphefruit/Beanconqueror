import {
  PRODUCT_PAGE_MAX_TEXT,
  productPageText,
  productPageUrl,
} from '../product-page-rules';

describe('product page rules', () => {
  describe('productPageUrl', () => {
    it('takes a web address, with or without its scheme', () => {
      expect(productPageUrl(' https://roaster.example/kiambu?v=1 ')).toBe(
        'https://roaster.example/kiambu?v=1',
      );
      expect(productPageUrl('http://roaster.example/')).toBe(
        'http://roaster.example/',
      );
      expect(productPageUrl('roaster.example/kiambu')).toBe(
        'https://roaster.example/kiambu',
      );
    });

    for (const typed of [
      '',
      'kiambu',
      'my coffee',
      'ftp://roaster.example/a',
      'javascript:alert(1)',
      'file:///etc/hosts',
      'https://user:secret@roaster.example/',
      'mail@roaster.example',
    ]) {
      it(`refuses "${typed}"`, () => {
        expect(productPageUrl(typed)).toBeUndefined();
      });
    }
  });

  describe('productPageText', () => {
    const story =
      'Grown by smallholders around the Karatu factory and dried slowly on raised beds for three weeks.';

    it('reads title, description and the main part, a line for each block', () => {
      const text = productPageText(`<html><head><title>Kiambu</title>
        <meta name="description" content="Notes of plum."></head>
        <body><main><h1>Kiambu AA</h1><dl><dt>Region</dt><dd>Kiambu,
        Kenya</dd></dl><p>${story}</p></main></body></html>`);

      expect(text?.split('\n')).toEqual([
        'Kiambu',
        'Notes of plum.',
        'Kiambu AA',
        'Region',
        'Kiambu, Kenya',
        story,
      ]);
    });

    it('leaves out menus, scripts and other coffees of the shop', () => {
      const text = productPageText(`<body><header>Shop menu</header><main>
        <h1>Kiambu</h1><p>${story}</p><script>var secret = 1</script>
        <div class="related-products">Sidamo</div>
        <section id="cart-drawer">Your cart</section></main>
        <footer>Imprint</footer></body>`);

      expect(text).toBe(`Kiambu\n${story}`);
    });

    it('keeps a wrapper around the product whatever its name', () => {
      const text = productPageText(
        `<body><div class="has-cart"><h1>Kiambu</h1><p>${story}</p></div></body>`,
      );

      expect(text).toBe(`Kiambu\n${story}`);
    });

    it('reads the product data for search engines, also in a graph', () => {
      const data = JSON.stringify({
        '@graph': [
          { '@type': 'Organization', name: 'Not a coffee' },
          {
            '@type': 'Product',
            name: 'Kiambu AA',
            brand: { name: 'Nord' },
            description: `<p>${story}</p><p>Washed</p>`,
          },
        ],
      });

      const text = productPageText(
        `<head><script type="application/ld+json">${data}</script></head><body></body>`,
      );

      expect(text).toBe(`Kiambu AA\nNord\n${story}\nWashed`);
    });

    it('goes on without product data that is broken', () => {
      expect(
        productPageText(
          `<body><script type="application/ld+json">{"@type":</script><p>${story}</p>${'<p>Washed and sorted by hand.</p>'}</body>`,
        ),
      ).toBe(`${story}\nWashed and sorted by hand.`);
    });

    it('reads the whole page where the main part is next to empty', () => {
      expect(
        productPageText(
          `<body><main></main><div><p>${story}</p><p>Kiambu</p></div></body>`,
        ),
      ).toBe(`${story}\nKiambu`);
    });

    it('gives nothing for a page that draws itself by script', () => {
      expect(
        productPageText(
          '<title>Shop</title><body><div id="root"></div><noscript>Please enable JavaScript</noscript></body>',
        ),
      ).toBeUndefined();
    });

    it('takes no more than its share of the prompt', () => {
      const lines = Array.from({ length: 3000 }, (_, i) => `<p>Line ${i}</p>`);

      expect(productPageText(`<body>${lines.join('')}</body>`)?.length).toBe(
        PRODUCT_PAGE_MAX_TEXT,
      );
    });
  });
});
