import { describe, expect, it } from 'vitest';
import config from '../apps/extension/wxt.config';
describe('manifest contract', () => {
  it('does not add broad Chrome privileged permissions', () => {
    expect(config.manifest).toMatchObject({permissions: ['storage', 'declarativeNetRequest'], minimum_chrome_version: '121'});
  });
});
