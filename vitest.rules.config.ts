import { defineConfig } from 'vitest/config';

// Security-rules tests. They need the Firestore and Storage emulators, so run them with
// `npm run test:rules` (which starts the emulators), not with the regular `npm test`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
