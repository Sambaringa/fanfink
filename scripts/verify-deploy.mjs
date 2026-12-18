/**
 * Verifies the published entry page as well as /about: a stale CDN page can
 * reference deleted chunks even when wrangler deploy reports success.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const origin = (process.argv[2] || 'https://fanf.ink').replace(/\/$/, '');
const expected = await readFile('dist/index.html');
const sha1 = (body) => createHash('sha1').update(body).digest('hex');
const expectedHash = sha1(expected);
const planBytes = await readFile('dist/offline-manifest.json');
const workerBytes = await readFile('dist/sw.js');
const plan = JSON.parse(planBytes);
const legalRoutes = ['/privacy/', '/terms/', '/legal.css'];
const networkOptions = () => ({
    headers: { 'Cache-Control': 'no-cache' },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
});

async function verifyOffline() {
    for (const [path, expectedBody] of [
        ['/sw.js', workerBytes],
        ['/offline-manifest.json', planBytes],
    ]) {
        const response = await fetch(origin + path, networkOptions());
        if (
            response.status !== 200 ||
            !/\bno-cache\b/i.test(response.headers.get('cache-control') ?? '') ||
            sha1(Buffer.from(await response.arrayBuffer())) !== sha1(expectedBody)
        ) {
            throw new Error(`Expected current, revalidated offline metadata at ${path}.`);
        }
    }
    for (let index = 0; index < plan.files.length; index += 6) {
        const checks = await Promise.allSettled(
            plan.files.slice(index, index + 6).map(async ({ url, integrity }) => {
                const response = await fetch(origin + url, networkOptions());
                const actual =
                    'sha256-' +
                    createHash('sha256')
                        .update(Buffer.from(await response.arrayBuffer()))
                        .digest('base64');
                if (response.status !== 200 || actual !== integrity) {
                    throw new Error(
                        `Wrong offline asset bytes at ${url} (HTTP ${response.status}).`
                    );
                }
            })
        );
        const failed = checks.find((check) => check.status === 'rejected');
        if (failed) throw failed.reason;
    }
}

async function verifyLegal() {
    await Promise.all(
        legalRoutes.map(async (route) => {
            const file = 'dist' + route + (route.endsWith('/') ? 'index.html' : '');
            const [response, local] = await Promise.all([
                fetch(origin + route, networkOptions()),
                readFile(file),
            ]);
            if (
                response.status !== 200 ||
                sha1(Buffer.from(await response.arrayBuffer())) !== sha1(local)
            ) {
                throw new Error(`Expected the current static policy file at ${route}.`);
            }
        })
    );
}

for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt) await delay(15_000);
    let response;
    try {
        response = await fetch(`${origin}/`, {
            headers: { 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        console.log(
            `Live fanf.ink entry attempt ${attempt + 1}: network error (${
                error?.cause?.code || error?.message || error
            })`
        );
        continue;
    }
    const actualHash = sha1(Buffer.from(await response.arrayBuffer()));
    if (response.ok && actualHash === expectedHash) {
        const aboutRes = await fetch(`${origin}/about/`, {
            headers: { 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(30_000),
        });
        if (!aboutRes.ok) {
            throw new Error(`Expected ${origin}/about/ to return 200, got HTTP ${aboutRes.status}`);
        }
        try {
            await Promise.all([verifyOffline(), verifyLegal()]);
            console.log(
                `Live editor, /about/, policies, service worker and ${plan.files.length} offline files verified at ${origin}/`
            );
            process.exit(0);
        } catch (error) {
            console.log(`Live fanf.ink release check attempt ${attempt + 1}: ${error.message}`);
            continue;
        }
    }
    console.log(
        `Live fanf.ink entry attempt ${attempt + 1}: HTTP ${
            response.status
        }, SHA-1 ${actualHash}, modified ${response.headers.get(
            'last-modified'
        )}, cache ${response.headers.get('cf-cache-status')}`
    );
}

throw new Error(
    'The public fanf.ink release did not match the uploaded build. Check the entry page, offline assets and Cloudflare cache before treating the deployment as live.'
);
