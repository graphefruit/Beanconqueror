import { expect, test } from './fixtures';
import { completeFirstRunWithBrew } from './support/first-brew';
import {
  FIRST_BREW_DATA,
  NEW_INSTALL_SETTINGS,
} from './support/first-brew-data';
import { comparable, readStoredValue } from './support/stored-values';

interface StoredEntry {
  config: {
    uuid: string;
    unix_timestamp: number;
    created_at?: number;
    updated_at?: number;
    rev?: number;
    updated_by?: string;
  };
}

test('entries added through the app carry change info of this device', async ({
  page,
}) => {
  // Whole seconds, as the unix timestamp is.
  const start = Math.floor(Date.now() / 1000) * 1000;
  await page.goto('/');
  await completeFirstRunWithBrew(page);
  const end = Date.now();

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  expect(device?.device_id).toBeTruthy();

  for (const key of ['BEANS', 'PREPARATION', 'MILL', 'BREWS']) {
    const entries = await readStoredValue<StoredEntry[]>(page, key);
    expect(entries, key).toHaveLength(1);
    const config = entries![0].config;
    expect(config.rev, key).toBeGreaterThanOrEqual(1);
    expect(config.updated_by, key).toBe(device!.device_id);
    expect(config.created_at, key).toBeGreaterThan(0);
    expect(config.updated_at, key).toBeGreaterThanOrEqual(config.created_at!);
    expect(config.created_at, key).toBeGreaterThanOrEqual(start);
    expect(config.created_at, key).toBeLessThanOrEqual(end);
    // The unix timestamp keeps its meaning (seconds of the creation). A brew
    // takes the date its form shows, set when the form opens, so it may lie
    // before the stored creation by the time spent in the form.
    expect(config.unix_timestamp * 1000, key).toBeGreaterThanOrEqual(start);
    expect(config.unix_timestamp, key).toBeLessThanOrEqual(
      Math.floor(config.created_at! / 1000),
    );
  }

  const settings = await readStoredValue<
    Array<{ config?: StoredEntry['config'] }>
  >(page, 'SETTINGS');
  expect(settings?.[0].config?.rev).toBeUndefined();

  // The other brew tests start from this data instead of a first run, on
  // purpose with the brew order of 8.x that almost every user has.
  const stored = { ...FIRST_BREW_DATA, SETTINGS: NEW_INSTALL_SETTINGS };
  for (const [key, value] of Object.entries(stored)) {
    await expect
      .poll(async () => comparable(await readStoredValue(page, key)), {
        message: key,
      })
      .toEqual(comparable(value));
  }
});
