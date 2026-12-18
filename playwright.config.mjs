import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './test/browser',
    timeout: 90000,
    expect: { timeout: 15000 },
    workers: 1,
    use: { actionTimeout: 12000, navigationTimeout: 18000, viewport: { width: 1536, height: 900 } },
    projects: [
        {
            name: 'chromium',
            use: {
                browserName: 'chromium',
                launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE },
            },
        },
        { name: 'firefox', use: { browserName: 'firefox' } },
    ],
});
