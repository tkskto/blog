import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET } from '../src/pages/index.txt.ts';

function context(search, aiSearch) {
    return {
        url: new URL(`https://blog.tkskto.me/index.txt${search}`),
        locals: { runtime: { env: { AI: { autorag: () => ({ aiSearch }) } } } },
    };
}

test('JSON articles are sanitized on the server and not cached', async () => {
    const response = await GET(context('?format=json', async () => ({
        response: '<h2 onclick="alert(1)">Title</h2><script>alert(1)</script><p>Body</p><img src=x onerror=alert(1)>',
    })));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { html: '<h2>Title</h2><p>Body</p>' });
});

test('the original text endpoint remains compatible and is not cached', async () => {
    const response = await GET(context('', async () => ({ response: '<h2>Title</h2>' })));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'text/plain');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(await response.text(), '<h2>Title</h2>');
});

test('AI generation errors return HTTP 500 without caching', async () => {
    const response = await GET(context('?format=json', async () => { throw new Error('AI unavailable'); }));
    assert.equal(response.status, 500);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
