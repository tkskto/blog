import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { loadGeneratedArticle } from '../src/scripts/generated-article.js';

function setup(t, fetch) {
    globalThis.window = new EventTarget();
    t.after(() => { delete globalThis.window; });
    t.mock.method(globalThis, 'fetch', fetch);
    const status = { textContent: '記事生成中...' };
    let busy = 'true';
    const article = {
        innerHTML: '',
        querySelector: () => status,
        setAttribute: (_, value) => { busy = value; },
        getAttribute: () => busy,
    };
    const errors = [];
    loadGeneratedArticle(article, (error) => errors.push(error));
    return { article, status, errors };
}

test('loads the uncached sanitized JSON article', async (t) => {
    const { article, errors } = setup(t, async (url, options) => {
        assert.equal(url, '/index.txt?format=json');
        assert.equal(options.cache, 'no-store');
        return Response.json({ html: '<h2>記事</h2>' });
    });
    await setImmediate();
    assert.equal(article.innerHTML, '<h2>記事</h2>');
    assert.equal(article.getAttribute('aria-busy'), 'false');
    assert.deepEqual(errors, []);
});

test('network rejection, HTTP failure and invalid JSON show an error and report it', async (t) => {
    for (const fetch of [
        async () => { throw new TypeError('Load failed'); },
        async () => new Response('error', { status: 500 }),
        async () => new Response('invalid JSON'),
        async () => Response.json({ html: '' }),
    ]) {
        await t.test('failure', async (t) => {
            const { article, status, errors } = setup(t, fetch);
            await setImmediate();
            assert.match(status.textContent, /記事の生成に失敗しました/);
            assert.equal(article.getAttribute('aria-busy'), 'false');
            assert.equal(errors.length, 1);
        });
    }
});

test('pagehide aborts pending work; restoring the page loads the article again', async (t) => {
    let requests = 0;
    let signal;
    const { article, errors } = setup(t, (url, options) => {
        requests++;
        signal = options.signal;
        if (requests > 1) {
            return Promise.resolve(Response.json({ html: '<h2>記事</h2>' }));
        }
        return new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
    });
    globalThis.window.dispatchEvent(new Event('pagehide'));
    assert.equal(signal.aborted, true);
    await setImmediate();
    assert.equal(article.getAttribute('aria-busy'), 'true');
    assert.deepEqual(errors, []);

    globalThis.window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    await setImmediate();
    assert.equal(requests, 2);
    assert.equal(article.innerHTML, '<h2>記事</h2>');
    assert.equal(article.getAttribute('aria-busy'), 'false');
    assert.deepEqual(errors, []);
});
