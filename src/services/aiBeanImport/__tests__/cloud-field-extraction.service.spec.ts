import { TestBed } from '@angular/core/testing';

import { Settings } from '../../../classes/settings/settings';
import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { KAFFEESURIUM_PAGE } from '../../../stores/beans/__tests__/product-pages.fixture';
import { productPageText } from '../../../stores/beans/product-page-rules';
import { UIAnalytics } from '../../uiAnalytics';
import { UILog } from '../../uiLog';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { CloudFieldExtractionService } from '../cloud-field-extraction.service';
import { CloudLLMConfig } from '../cloud-llm-communication.service';

describe('CloudFieldExtractionService', () => {
  let service: CloudFieldExtractionService;
  let mockConfig: CloudLLMConfig;
  let mockLogger: { log: jasmine.Spy };
  let fetchSpy: jasmine.Spy;
  let allowed: jasmine.Spy;

  const defaultConfig: CloudLLMConfig = {
    provider: AI_PROVIDER_ENUM.OPENAI,
    apiKey: 'test-key',
    model: 'gpt-4o',
  };

  /** Helper: configure fetchSpy to answer with this text, word for word. */
  function mockFetchWithContent(content: string): void {
    fetchSpy.and.returnValue(
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            choices: [{ message: { content } }],
            model: 'gpt-4o',
            usage: { prompt_tokens: 100, completion_tokens: 50 },
          }),
      } as unknown as Response),
    );
  }

  /**
   * Helper: wrap bean JSON in an OpenAI-compatible API response
   * and configure fetchSpy to return it.
   */
  function mockFetchWithBeanJson(beanJson: object): void {
    mockFetchWithContent(JSON.stringify(beanJson));
  }

  /**
   * Helper: wrap bean JSON in markdown code block, then in API response.
   */
  function mockFetchWithMarkdownWrappedJson(beanJson: object): void {
    mockFetchWithContent('```json\n' + JSON.stringify(beanJson) + '\n```');
  }

  beforeEach(() => {
    mockConfig = { ...defaultConfig };
    mockLogger = { log: jasmine.createSpy('log') };
    fetchSpy = spyOn(globalThis, 'fetch');

    // Create the service without calling the constructor because inject()
    // requires Angular's injection context (TestBed). This test intentionally
    // avoids TestBed for speed. Config and logger are passed explicitly.
    allowed = jasmine.createSpy('allowed').and.resolveTo(true);
    service = Object.assign(
      Object.create(CloudFieldExtractionService.prototype),
      { network: { allowedOrTold: allowed } },
    );
  });

  // ── Successful extraction ──────────────────────────────────────────

  describe('successful extraction', () => {
    it('should extract all fields from a well-formed single origin response', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'Yirgacheffe',
        roaster: 'Counter Culture',
        weight: '250g',
        bean_roasting_type: 'FILTER',
        aromatics: 'Blueberry, Jasmine, Lemon',
        decaffeinated: false,
        cupping_points: 88.5,
        roasting_date: '2025-01-15',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [
          {
            country: 'Ethiopia',
            region: 'Yirgacheffe',
            variety: 'Heirloom',
            processing: 'Washed',
            elevation: '1900 MASL',
            farm: 'Konga',
            farmer: 'Abebe Bekele',
            percentage: 'NOT_FOUND',
          },
        ],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert — top-level fields
      expect(bean.name).toBe('Yirgacheffe');
      expect(bean.roaster).toBe('Counter Culture');
      expect(bean.weight).toBe(250);
      expect(bean.aromatics).toBe('Blueberry, Jasmine, Lemon');
      expect(bean.decaffeinated).toBe(false);
      expect(bean.cupping_points).toBe('88.5');
      expect(bean.roastingDate).toBe('2025-01-15');

      // Assert — origin fields
      expect(bean.bean_information.length).toBe(1);
      expect(bean.bean_information[0].country).toBe('Ethiopia');
      expect(bean.bean_information[0].region).toBe('Yirgacheffe');
      expect(bean.bean_information[0].variety).toBe('Heirloom');
      expect(bean.bean_information[0].processing).toBe('Washed');
      expect(bean.bean_information[0].elevation).toBe('1900 MASL');
      expect(bean.bean_information[0].farm).toBe('Konga');
      expect(bean.bean_information[0].farmer).toBe('Abebe Bekele');
    });

    it('takes the bean out of a list', async () => {
      mockFetchWithBeanJson([{ name: 'Guji', note: 'Grown high up.' }]);

      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      expect(bean.name).toBe('Guji');
      expect(bean.note).toBe('Grown high up.');
    });

    for (const [paragraphs, note] of [
      [
        ['Grown high up. ', 'NOT_FOUND', 7, 'Washed.'],
        'Grown high up.\n\nWashed.',
      ],
      [['NOT_FOUND'], ''],
      [[], ''],
    ] as const) {
      it(`joins a note that arrives as the paragraphs ${JSON.stringify(paragraphs)}`, async () => {
        mockFetchWithBeanJson({ name: 'Guji', note: paragraphs });

        const bean = await service.extractAllFields(
          'sample OCR text',
          mockConfig,
          mockLogger,
        );

        expect(bean.note).toBe(note);
      });
    }

    it('should handle markdown-wrapped JSON response', async () => {
      // WHY: Some models wrap their JSON in ```json ... ``` code blocks

      // Arrange
      mockFetchWithMarkdownWrappedJson({
        name: 'Geisha',
        roaster: 'Ninety Plus',
        weight: '100g',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [{ country: 'Panama', region: 'Boquete' }],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.name).toBe('Geisha');
      expect(bean.roaster).toBe('Ninety Plus');
      expect(bean.weight).toBe(100);
      expect(bean.bean_information[0].country).toBe('Panama');
      expect(bean.bean_information[0].region).toBe('Boquete');
    });

    it('should map ESPRESSO roasting type correctly', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'Dark Roast',
        roaster: 'Local Roaster',
        weight: '1kg',
        bean_roasting_type: 'ESPRESSO',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [{ country: 'Brazil' }],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.weight).toBe(1000);
      // constructBeanFromExtractedData converts enum values to key strings
      expect(bean.bean_roasting_type).toBe('ESPRESSO' as any);
    });

    it('should handle numeric weight value', async () => {
      // WHY: Some models may return weight as a number instead of string

      // Arrange
      mockFetchWithBeanJson({
        name: 'Test',
        roaster: 'Test',
        weight: 500,
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [{ country: 'Kenya' }],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.weight).toBe(500);
    });

    it('should handle decaffeinated as true', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'Decaf Blend',
        roaster: 'Test Roaster',
        weight: '250g',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: true,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [{ country: 'Mexico' }],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.decaffeinated).toBe(true);
    });

    it('appends the stored prompt appendix to the request but logs only the start of prompt and answer', async () => {
      // Arrange
      const settings = new Settings();
      settings.cloud_ai_prompt_appendix = 'Prioritize explicit farm names.';
      TestBed.configureTestingModule({
        providers: [
          CloudFieldExtractionService,
          {
            provide: UISettingsStorage,
            useValue: { getSettings: () => settings },
          },
          { provide: UILog, useValue: null },
          { provide: UIAnalytics, useValue: null },
        ],
      });
      const injectedService = TestBed.inject(CloudFieldExtractionService);
      mockFetchWithBeanJson({
        name: 'Test',
        roaster: 'Test',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [],
        // Makes the answer longer than the log keeps.
        unused: 'Text from the label of the bag. '.repeat(5),
      });
      const expectedSuffix =
        'Additional extraction instructions from the user:\n' +
        'Prioritize explicit farm names.';

      // Act
      await injectedService.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      const requestOptions = fetchSpy.calls.mostRecent().args[1];
      const requestBody = JSON.parse(String(requestOptions.body));
      const userMessage = requestBody.messages.find(
        (message) => message.role === 'user',
      );
      expect(userMessage.content.endsWith(expectedSuffix)).toBe(true);
      const logged = mockLogger.log.calls
        .allArgs()
        .map((args: string[]) => args[0]);
      expect(logged).toContain(
        jasmine.stringMatching(
          `^\\[Cloud LLM\\] prompt: [\\s\\S]{100}… \\(${userMessage.content.length} chars\\)$`,
        ),
      );
      expect(logged).toContain(
        jasmine.stringMatching(
          /^\[Cloud LLM\] response: [\s\S]{100}… \(\d+ chars\)$/,
        ),
      );
      expect(logged.join('\n')).not.toContain(
        'Prioritize explicit farm names.',
      );
    });

    it('asks no own server the phone keeps the app away from', async () => {
      allowed.and.resolveTo(false);

      await expectAsync(
        service.extractAllFields(
          'text',
          { ...mockConfig, baseUrl: 'http://10.0.0.9/v1' },
          mockLogger,
        ),
      ).toBeRejected();

      expect(allowed).toHaveBeenCalledOnceWith('http://10.0.0.9/v1', 'always');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should log token usage when available', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'Test',
        roaster: 'Test',
        weight: 'NOT_FOUND',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [],
      });

      // Act
      await service.extractAllFields('sample OCR text', mockConfig, mockLogger);

      // Assert
      expect(mockLogger.log).toHaveBeenCalledWith('[Cloud LLM] model: gpt-4o');
      expect(mockLogger.log).toHaveBeenCalledWith(
        'Token usage: 100 prompt, 50 completion',
      );
    });

    it('logs when a rejected temperature triggers a retry without it', async () => {
      // Arrange
      const config = {
        ...mockConfig,
        model: 'temperature-log-test-model',
      };
      const responseContent = JSON.stringify({
        name: 'Test',
        roaster: 'Test',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [],
      });
      fetchSpy.and.returnValues(
        Promise.resolve({
          ok: false,
          status: 400,
          text: () => Promise.resolve('{"error":{"param":"temperature"}}'),
        } as unknown as Response),
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              choices: [{ message: { content: responseContent } }],
              model: config.model,
            }),
        } as unknown as Response),
      );

      // Act
      await service.extractAllFields('sample OCR text', config, mockLogger);

      // Assert
      expect(mockLogger.log).toHaveBeenCalledWith(
        '[Cloud LLM] Temperature rejected; retrying without temperature',
      );
    });
  });

  // ── NOT_FOUND handling ─────────────────────────────────────────────

  describe('NOT_FOUND handling', () => {
    it('should set fields to defaults when all values are NOT_FOUND', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'NOT_FOUND',
        roaster: 'NOT_FOUND',
        weight: 'NOT_FOUND',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: 'NOT_FOUND',
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'NOT_FOUND',
        origins: [],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert — all fields should be at defaults
      expect(bean.name).toBe('');
      expect(bean.roaster).toBe('');
      expect(bean.weight).toBe(0);
      expect(bean.aromatics).toBe('');
      // bean_information should have at least one empty entry (from constructBeanFromExtractedData)
      expect(bean.bean_information.length).toBeGreaterThanOrEqual(1);
    });

    it('should handle null values the same as NOT_FOUND', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: null,
        roaster: null,
        weight: null,
        bean_roasting_type: null,
        aromatics: null,
        decaffeinated: null,
        cupping_points: null,
        roasting_date: null,
        bean_mix: null,
        origins: [],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.name).toBe('');
      expect(bean.roaster).toBe('');
      expect(bean.weight).toBe(0);
    });

    it('should handle "unknown" and "N/A" as null-like values', async () => {
      // WHY: LLMs may return different null-like strings

      // Arrange
      mockFetchWithBeanJson({
        name: 'Actual Name',
        roaster: 'unknown',
        weight: 'N/A',
        bean_roasting_type: 'none',
        aromatics: 'unknown',
        decaffeinated: false,
        cupping_points: 'N/A',
        roasting_date: 'unknown',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [
          {
            country: 'Colombia',
            region: 'unknown',
            variety: 'N/A',
            processing: 'none',
          },
        ],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.name).toBe('Actual Name');
      expect(bean.roaster).toBe('');
      expect(bean.weight).toBe(0);
      expect(bean.bean_information[0].country).toBe('Colombia');
      expect(bean.bean_information[0].region).toBe('');
      expect(bean.bean_information[0].variety).toBe('');
      expect(bean.bean_information[0].processing).toBe('');
    });

    it('should strip NOT_FOUND from origin fields', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'Test Coffee',
        roaster: 'Test Roaster',
        weight: '250g',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'SINGLE_ORIGIN',
        origins: [
          {
            country: 'Ethiopia',
            region: 'NOT_FOUND',
            variety: 'NOT_FOUND',
            processing: 'Washed',
            elevation: 'NOT_FOUND',
            farm: 'NOT_FOUND',
            farmer: 'NOT_FOUND',
            percentage: 'NOT_FOUND',
          },
        ],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.bean_information[0].country).toBe('Ethiopia');
      expect(bean.bean_information[0].region).toBe('');
      expect(bean.bean_information[0].variety).toBe('');
      expect(bean.bean_information[0].processing).toBe('Washed');
      expect(bean.bean_information[0].elevation).toBe('');
      expect(bean.bean_information[0].farm).toBe('');
      expect(bean.bean_information[0].farmer).toBe('');
    });
  });

  // ── Blend handling ─────────────────────────────────────────────────

  describe('blend handling', () => {
    it('should produce multiple origin entries for a blend', async () => {
      // Arrange
      mockFetchWithBeanJson({
        name: 'House Blend',
        roaster: 'Blue Bottle',
        weight: '340g',
        bean_roasting_type: 'ESPRESSO',
        aromatics: 'Chocolate, Caramel, Hazelnut',
        decaffeinated: false,
        cupping_points: 85,
        roasting_date: '2025-02-20',
        bean_mix: 'BLEND',
        origins: [
          {
            country: 'Brazil',
            region: 'Cerrado',
            variety: 'Bourbon',
            processing: 'Natural',
            elevation: '1100 MASL',
            farm: 'Fazenda',
            farmer: 'NOT_FOUND',
            percentage: 60,
          },
          {
            country: 'Ethiopia',
            region: 'Sidamo',
            variety: 'Heirloom',
            processing: 'Washed',
            elevation: '1800 MASL',
            farm: 'NOT_FOUND',
            farmer: 'NOT_FOUND',
            percentage: 40,
          },
        ],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.bean_information.length).toBe(2);

      // First origin
      expect(bean.bean_information[0].country).toBe('Brazil');
      expect(bean.bean_information[0].region).toBe('Cerrado');
      expect(bean.bean_information[0].variety).toBe('Bourbon');
      expect(bean.bean_information[0].processing).toBe('Natural');
      expect(bean.bean_information[0].elevation).toBe('1100 MASL');
      expect(bean.bean_information[0].farm).toBe('Fazenda');
      expect(bean.bean_information[0].farmer).toBe('');
      expect(bean.bean_information[0].percentage).toBe(60);

      // Second origin
      expect(bean.bean_information[1].country).toBe('Ethiopia');
      expect(bean.bean_information[1].region).toBe('Sidamo');
      expect(bean.bean_information[1].variety).toBe('Heirloom');
      expect(bean.bean_information[1].processing).toBe('Washed');
      expect(bean.bean_information[1].elevation).toBe('1800 MASL');
      expect(bean.bean_information[1].farm).toBe('');
      expect(bean.bean_information[1].farmer).toBe('');
      expect(bean.bean_information[1].percentage).toBe(40);
    });

    it('should handle percentage as string with % sign', async () => {
      // WHY: The prompt asks for "N%" format; some models may return it as a string

      // Arrange
      mockFetchWithBeanJson({
        name: 'Blend',
        roaster: 'Roaster',
        weight: '250g',
        bean_roasting_type: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        decaffeinated: false,
        cupping_points: 'NOT_FOUND',
        roasting_date: 'NOT_FOUND',
        bean_mix: 'BLEND',
        origins: [
          { country: 'Brazil', percentage: '70%' },
          { country: 'Colombia', percentage: '30%' },
        ],
      });

      // Act
      const bean = await service.extractAllFields(
        'sample OCR text',
        mockConfig,
        mockLogger,
      );

      // Assert
      expect(bean.bean_information[0].percentage).toBe(70);
      expect(bean.bean_information[1].percentage).toBe(30);
    });
  });

  // ── Error handling ─────────────────────────────────────────────────

  describe('error handling', () => {
    it('fails for an answer of which only a part can be read', async () => {
      mockFetchWithContent(
        '{"name":"Guji","note":"They call it "the best".","origins":[{"country":"Ethiopia"}]}',
      );

      await expectAsync(
        service.extractAllFields('sample OCR text', mockConfig, mockLogger),
      ).toBeRejectedWithError('Failed to parse JSON from cloud LLM response');
    });

    it('should throw on malformed JSON response', async () => {
      // Arrange
      fetchSpy.and.returnValue(
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              choices: [{ message: { content: 'This is not JSON at all' } }],
              model: 'gpt-4o',
            }),
        } as unknown as Response),
      );

      // Act & Assert
      try {
        await service.extractAllFields(
          'sample OCR text',
          mockConfig,
          mockLogger,
        );
        fail('Expected extractAllFields to throw');
      } catch (error) {
        expect(error.message).toBe(
          'Failed to parse JSON from cloud LLM response',
        );
      }
    });

    it('should throw on API error', async () => {
      // Arrange
      fetchSpy.and.returnValue(
        Promise.resolve({
          ok: false,
          status: 500,
          text: () => Promise.resolve('Internal server error'),
        } as unknown as Response),
      );

      // Act & Assert
      try {
        await service.extractAllFields(
          'sample OCR text',
          mockConfig,
          mockLogger,
        );
        fail('Expected extractAllFields to throw');
      } catch (error) {
        expect(error.message).toBe(
          'Cloud LLM API error (500): Internal server error',
        );
      }
    });

    it('should throw on network error', async () => {
      // Arrange
      fetchSpy.and.callFake(() =>
        Promise.reject(new TypeError('Failed to fetch')),
      );

      // Act & Assert
      try {
        await service.extractAllFields(
          'sample OCR text',
          mockConfig,
          mockLogger,
        );
        fail('Expected extractAllFields to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(TypeError);
        expect(error.message).toBe('Failed to fetch');
      }
    });
  });

  describe('label and product page', () => {
    const label = { name: 'Kiambu', roasting_date: '2026-12-01' };
    const website = {
      name: 'Kiambu AA',
      roasting_date: '2026-12-20',
      aromatics: 'Plum',
      origins: [{ country: 'Kenya' }],
    };

    let logSpy: jasmine.Spy;

    beforeEach(() => {
      logSpy = jasmine.createSpy('log');
      const settings = new Settings();
      settings.ai_provider = AI_PROVIDER_ENUM.OPENAI;
      settings.cloud_ai_api_key = 'test-key';
      settings.cloud_ai_model = 'gpt-4o';
      TestBed.configureTestingModule({
        providers: [
          { provide: UILog, useValue: { log: logSpy } },
          { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
          {
            provide: UISettingsStorage,
            useValue: { getSettings: () => settings },
          },
        ],
      });
      service = TestBed.inject(CloudFieldExtractionService);
    });

    it('puts both together in one request', async () => {
      mockFetchWithBeanJson({
        label,
        website: {
          ...website,
          roaster: 'Nord Coffee',
          note: 'Grown in Tolima.',
        },
      });

      const { bean, page } = await service.extractFromLabelAndPage(
        'label text',
        'page text',
      );

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(page).toBe('read');
      expect(bean.name).toBe('Kiambu AA');
      expect(bean.roaster).toBe('Nord Coffee');
      expect(bean.roastingDate).toBe('2026-12-01');
      expect(bean.aromatics).toBe('Plum');
      expect(bean.note).toBe('Grown in Tolima.');
      expect(bean.bean_information[0].country).toBe('Kenya');
      expect(logSpy).toHaveBeenCalledWith(
        '[Product page] extracted: name, roaster, aromatics, note, roastingDate, country',
      );
      expect(logSpy.calls.allArgs().join('\n')).not.toContain('Tolima');
    });

    it('reads both sources where the note of the page has raw line breaks', async () => {
      mockFetchWithContent(`{
        "label": { "name": "Kiambu", "roasting_date": "2026-12-01" },
        "website": { "name": "Kiambu AA", "note": "Grown high up.\n\nWashed." }
      }`);

      const { bean, page } = await service.extractFromLabelAndPage('a', 'b');

      expect(page).toBe('read');
      expect(bean.note).toBe('Grown high up.\n\nWashed.');
      expect(bean.roastingDate).toBe('2026-12-01');
    });

    it('sends the origin a shop page shows and takes it into the bean', async () => {
      mockFetchWithBeanJson({
        label: { ...label, origins: [{ country: 'Kolumbien' }] },
        website: {
          origins: [
            {
              country: 'Kolumbien',
              region: 'Tolima',
              variety: 'Castillo',
              processing: 'washed',
              farm: 'CORPCAES, Sol de Atardecer',
              elevation: '1700 - 1900 MASL',
            },
          ],
        },
        same_coffee: true,
      });

      const { bean, page } = await service.extractFromLabelAndPage(
        'KOLUMBIEN',
        productPageText(KAFFEESURIUM_PAGE) ?? '',
      );

      const prompt = String(fetchSpy.calls.mostRecent().args[1]?.body);
      expect(prompt).toContain('Varietät: Castillo, Colombia');
      expect(prompt).not.toContain('Tzintelaj');
      expect(page).toBe('read');
      expect(bean.bean_information).toEqual([
        jasmine.objectContaining({
          country: 'Kolumbien',
          region: 'Tolima',
          variety: 'Castillo',
          processing: 'washed',
          farm: 'CORPCAES, Sol de Atardecer',
        }),
      ]);
    });

    it('still merges the page even if the model flags same_coffee false', async () => {
      mockFetchWithBeanJson({ label, website, same_coffee: false });

      const { bean, page } = await service.extractFromLabelAndPage(
        'label text',
        'page text',
      );

      expect(page).toBe('read');
      expect(bean.aromatics).toBe('Plum');
      expect(bean.bean_information[0].country).toBe('Kenya');
    });

    it('takes an answer without the two sources as the label, but not its date', async () => {
      mockFetchWithBeanJson([label]);

      const { bean, page } = await service.extractFromLabelAndPage('a', 'b');

      expect(bean.name).toBe('Kiambu');
      expect(bean.roastingDate).toBe('');
      expect(page).toBe('unreadable');
    });

    it('does not claim a page the model left out', async () => {
      mockFetchWithBeanJson({ label, website: null, same_coffee: true });

      const { bean, page } = await service.extractFromLabelAndPage('a', 'b');

      expect(bean.roastingDate).toBe('2026-12-01');
      expect(page).toBe('unreadable');
    });

    it('keeps the label when the page has an empty origin', async () => {
      mockFetchWithBeanJson({ label, website: { origins: [null] } });

      const { bean } = await service.extractFromLabelAndPage('a', 'b');

      expect(bean.name).toBe('Kiambu');
    });

    it('extracts from a product page alone and drops any roasting date', async () => {
      mockFetchWithBeanJson({
        ...website,
        roaster: 'Nord Coffee',
        note: 'Full coffee story.',
      });

      const bean = await service.extractFromPage('page text');

      expect(bean?.name).toBe('Kiambu AA');
      expect(bean?.roaster).toBe('Nord Coffee');
      expect(bean?.roastingDate).toBe('');
      expect(bean?.note).toBe('Full coffee story.');
      expect(logSpy.calls.allArgs().join('\n')).not.toContain('story');
    });

    describe('that shows no coffee', () => {
      /** What a model answers for the start page of a shop or a cookie wall. */
      const nothing = {
        name: 'NOT_FOUND',
        roaster: 'NOT_FOUND',
        weight: 'NOT_FOUND',
        aromatics: 'NOT_FOUND',
        note: 'NOT_FOUND',
        decaffeinated: false,
        bean_mix: 'SINGLE_ORIGIN',
        origins: [{ country: 'NOT_FOUND', percentage: 'NOT_FOUND' }],
      };

      it('gives no bean on its own', async () => {
        mockFetchWithBeanJson(nothing);

        expect(await service.extractFromPage('page text')).toBeUndefined();
        expect(logSpy).toHaveBeenCalledWith(
          '[Product page] extracted: nothing',
        );
      });

      it('counts as unreadable beside the label, whose values stay', async () => {
        mockFetchWithBeanJson({
          label: { ...label, bean_mix: 'BLEND', origins: [] },
          website: nothing,
        });

        const { bean, page } = await service.extractFromLabelAndPage('a', 'b');

        expect(page).toBe('unreadable');
        expect(bean.name).toBe('Kiambu');
        expect(bean.beanMix).toBe('BLEND' as never);
      });
    });

    for (const said of [{}, { decaffeinated: 'NOT_FOUND' }]) {
      it(`takes decaf from the page where the label says ${JSON.stringify(said)}`, async () => {
        mockFetchWithBeanJson({
          label: { ...label, ...said },
          website: { aromatics: 'Plum', decaffeinated: true },
          same_coffee: true,
        });

        const { bean } = await service.extractFromLabelAndPage('a', 'b');

        expect(bean.decaffeinated).toBeTrue();
      });
    }
  });
});
