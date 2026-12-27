import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function createWorker({ cached, fetch, put = async () => {}, open } = {}) {
    const listeners = new Map();
    const cache = { match: async () => cached, put };
    runInNewContext(script, {
        self: {
            location: { origin: 'https://blog.tkskto.me' },
            addEventListener: (name, listener) => listeners.set(name, listener),
        },
        caches: { open: open || (async () => cache) },
        URL,
        fetch,
        console: { warn() {} },
    });
    return (request) => {
        let response;
        const work = [];
        listeners.get('fetch')({
            request,
            respondWith: (promise) => { response = promise; },
            waitUntil: (promise) => work.push(promise),
        });
        return { response, work: Promise.all(work) };
    };
}

test('dynamic, cross-origin, non-GET, Range and no-store requests bypass the worker', async () => {
    const dispatch = createWorker({ fetch: () => assert.fail('unexpected fetch') });
    const origin = 'https://blog.tkskto.me';
    const requests = [
        new Request(`${origin}/index.txt?format=json`),
        new Request(`${origin}/index.txt/`),
        new Request(`${origin}/_server-islands/Contents/?e=default`),
        new Request('https://other.example/'),
        new Request(`${origin}/`, { method: 'POST' }),
        new Request(`${origin}/audio/test.mp3`, { headers: { Range: 'bytes=0-10' } }),
        new Request(`${origin}/`, { cache: 'no-store' }),
    ];
    for (const request of requests) {
        const { response, work } = dispatch(request);
        assert.equal(response, undefined);
        await work;
    }
});

test('a background fetch rejection does not invalidate a cached response', async () => {
    const cached = new Response('cached');
    const dispatch = createWorker({ cached, fetch: async () => { throw new TypeError('Load failed'); } });
    const { response, work } = dispatch(new Request('https://blog.tkskto.me/article/'));
    assert.equal(await (await response).text(), 'cached');
    await work;
});

test('cache write failure does not invalidate the network response', async () => {
    const dispatch = createWorker({
        fetch: async () => new Response('network'),
        put: async () => { throw new Error('quota exceeded'); },
    });
    const { response, work } = dispatch(new Request('https://blog.tkskto.me/article/'));
    assert.equal(await (await response).text(), 'network');
    await work;
});

test('cache open failure falls back to the network response', async () => {
    const dispatch = createWorker({
        fetch: async () => new Response('network'),
        open: async () => { throw new Error('cache unavailable'); },
    });
    const { response, work } = dispatch(new Request('https://blog.tkskto.me/article/'));
    assert.equal(await (await response).text(), 'network');
    await work;
});

test('failed, partial, private and no-store responses are not cached', async () => {
    const responses = [
        new Response('error', { status: 500 }),
        new Response('partial', { status: 206 }),
        new Response('private', { headers: { 'Cache-Control': 'private' } }),
        new Response('uncached', { headers: { 'Cache-Control': 'no-store' } }),
    ];
    for (const network of responses) {
        let writes = 0;
        const dispatch = createWorker({ fetch: async () => network, put: async () => { writes++; } });
        const { response, work } = dispatch(new Request('https://blog.tkskto.me/article/'));
        assert.equal(await response, network);
        await work;
        assert.equal(writes, 0);
    }
});

test('successful cacheable responses are cached without consuming the response body', async () => {
    let stored;
    const dispatch = createWorker({
        fetch: async () => new Response('network'),
        put: async (_, response) => { stored = await response.text(); },
    });
    const { response, work } = dispatch(new Request('https://blog.tkskto.me/article/'));
    assert.equal(await (await response).text(), 'network');
    await work;
    assert.equal(stored, 'network');
});
