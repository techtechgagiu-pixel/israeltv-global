import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://israeltv:israeltv@localhost:5432/israeltv_test',
      REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379/15',
      SESSION_SECRET: 'test-secret-test-secret-test-secret-123',
      APP_ORIGIN: 'http://localhost:3000',
      LOG_LEVEL: 'silent',
      EDGE_PROXY_SECRET: 'test-edge-secret-test-edge-secret-0123',
    },
  },
});
