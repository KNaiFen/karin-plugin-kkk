import { mergeConfig } from 'vitest/config'

import config from './vitest.config'

export default mergeConfig({ ...config, test: undefined }, {
  test: { include: ['test/**/*.browser.ts'], testTimeout: 60_000, hookTimeout: 30_000 }
})
