import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['test/**/*.test.ts'],
        // Tests that load the whole app spend most of this on the first import.
        testTimeout: 20_000,
    },
});
