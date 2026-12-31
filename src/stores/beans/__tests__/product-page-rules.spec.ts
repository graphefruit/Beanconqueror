import {
  PRODUCT_PAGE_MAX_TEXT,
  productPageText,
  productPageUrl,
} from '../product-page-rules';
import {
  ELBGOLD_PAGE,
  KAFFEESURIUM_PAGE,
  LA_CABRA_PAGE,
  THE_BARN_PAGE,
} from './product-pages.fixture';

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

    it('keeps the description where a shop has the reviews in the same block', () => {
      const text = productPageText(`<body><main><h1>Kiambu</h1>
        <div class="cms-element-product-description-reviews"><p>${story}</p>
        <div class="product-detail-review">Great!</div>
        <div id="review-pane">Five stars</div></div>
        <p>${story} More of it.</p></main></body>`);

      expect(text).toContain(`Kiambu\n${story}\n`);
      expect(text).not.toContain('Five stars');
    });

    it('keeps the head of the product and drops the head of the shop', () => {
      const text = productPageText(`<body><header>Shop menu</header><main>
        <div class="has-sticky-add-to-cart"><header><h1>Kiambu</h1><p>Plum</p>
        </header><p>${story}</p></div></main></body>`);

      expect(text).toBe(`Kiambu\nPlum\n${story}`);
    });

    it('keeps what the coffees of a blend have in common', () => {
      const text = productPageText(`<body><p>${story}</p><ul><li>Brazil</li>
        <li>Natural</li><li>Ethiopia</li><li>Natural</li></ul></body>`);

      expect(text).toBe(`${story}\nBrazil\nNatural\nEthiopia\nNatural`);
    });

    it('does not send the description twice', () => {
      const data = JSON.stringify({
        '@type': 'Product',
        description: `${story} Washed.`,
      });

      expect(
        productPageText(
          `<head><script type="application/ld+json">${data}</script></head><body><p>${story}</p><p>Washed.</p></body>`,
        ),
      ).toBe(`${story}\nWashed.`);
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

    it('leaves out the text for search engines where the product has a description', () => {
      const shown = `${story} Washed.`;
      const data = JSON.stringify({ '@type': 'Product', description: shown });
      const stale =
        '<meta name="description" content="Guatemala, Bourbon"><meta property="og:description" content="Guatemala, Bourbon">';
      const pages = [
        `<head>${stale}</head><body><div itemprop="description"><p>${shown}</p></div></body>`,
        `<head>${stale}<script type="application/ld+json">${data}</script></head><body><p>${shown}</p></body>`,
      ];

      for (const page of pages) {
        expect(productPageText(page)).toBe(shown);
      }
    });

    describe('of roasters', () => {
      function rows(text: string | undefined, first: string, count: number) {
        const lines = text?.split('\n') ?? [];
        const at = lines.indexOf(first);
        return at < 0 ? [] : lines.slice(at, at + count);
      }

      it('reads the origin the page shows, not the one left for search engines', () => {
        const text = productPageText(KAFFEESURIUM_PAGE);

        expect(rows(text, 'Prozess: washed', 4)).toEqual([
          'Prozess: washed',
          'Varietät: Castillo, Colombia',
          'Farm: CORPCAES, Sol de Atardecer, 1700 - 1900 m',
          'Region:Tolima',
        ]);
        expect(text).toContain('Milchschokolade // Krokant // Früchte-Tee');
        expect(text).not.toMatch(/Guatemala|Tzintelaj|Catuai|Huehuetenango/);
      });

      it('reads the technical details of The Barn, with its text for search engines', () => {
        const text = productPageText(THE_BARN_PAGE);

        expect(rows(text, 'Varietal:', 4)).toEqual([
          'Varietal:',
          'Castillo',
          'Process:',
          'Cherry Co-Ferment',
        ]);
        // No product data and no description of the product to say it is stale.
        expect(text).toContain('Flavour: Cherry Candy. Cola. Vanilla.');
      });

      it('reads the technical details of La Cabra', () => {
        expect(
          rows(productPageText(LA_CABRA_PAGE), 'Varietal SL28', 2),
        ).toEqual(['Varietal SL28', 'Process Honey']);
      });

      it('reads the technical details of Elbgold, without its text for search engines', () => {
        const text = productPageText(ELBGOLD_PAGE);

        expect(rows(text, 'Varietät: Sudan Rume', 2)).toEqual([
          'Varietät: Sudan Rume',
          'Aufbereitung: Yeast Inoculated Fermentation',
        ]);
        expect(text).not.toContain('Direkt gehandelt | elbgold');
      });
    });

    it('takes no more than its share of the prompt', () => {
      const lines = Array.from({ length: 3000 }, (_, i) => `<p>Line ${i}</p>`);

      expect(productPageText(`<body>${lines.join('')}</body>`)?.length).toBe(
        PRODUCT_PAGE_MAX_TEXT,
      );
    });
  });
});
