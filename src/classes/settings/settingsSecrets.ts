// The credential fields that version 9.0 writes empty into its backup and
// export files.
const SECRET_FIELDS = [
  'visualizer_username',
  'visualizer_password',
  'visualizer_url',
  'cloud_ai_api_key',
  'cloud_ai_base_url',
];
const WEBHOOK_SECRET_FIELDS = [
  'url',
  'bearerToken',
  'basicUsername',
  'basicPassword',
  'customHeaderValue',
];

type PlainObject = Record<string, unknown>;

const isObject = (_value: unknown): _value is PlainObject =>
  typeof _value === 'object' && _value !== null && !Array.isArray(_value);
const isEmpty = (_value: unknown) =>
  _value === undefined || _value === null || _value === '';

function fillEmpty(
  _target: PlainObject,
  _device: PlainObject,
  _fields: string[],
): void {
  for (const field of _fields) {
    if (isEmpty(_target[field]) && !isEmpty(_device[field])) {
      _target[field] = _device[field];
    }
  }
}

/**
 * A copy of the data to import whose empty credentials are filled with the
 * ones of `_deviceSettings`, so importing a file does not wipe them.
 */
export function withDeviceSecrets<T>(_data: T, _deviceSettings: unknown): T {
  if (
    !isObject(_data) ||
    !Array.isArray(_data.SETTINGS) ||
    !isObject(_deviceSettings)
  ) {
    return _data;
  }
  const SETTINGS = _data.SETTINGS.map((_settings: unknown) => {
    if (!isObject(_settings)) {
      return _settings;
    }
    const copy: PlainObject = { ..._settings };
    fillEmpty(copy, _deviceSettings, SECRET_FIELDS);
    const deviceWebhook = _deviceSettings.brew_by_weight_webhook;
    if (isObject(copy.brew_by_weight_webhook) && isObject(deviceWebhook)) {
      const webhook = { ...copy.brew_by_weight_webhook };
      fillEmpty(webhook, deviceWebhook, WEBHOOK_SECRET_FIELDS);
      copy.brew_by_weight_webhook = webhook;
    } else if (isObject(deviceWebhook)) {
      // Files from before the webhook hold none: the import would reset it.
      copy.brew_by_weight_webhook = { ...deviceWebhook };
    }
    return copy;
  });
  return { ..._data, SETTINGS };
}
