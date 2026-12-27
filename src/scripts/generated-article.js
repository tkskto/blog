export function loadGeneratedArticle(article, reportError) {
    let controller;

    async function load() {
        const request = new AbortController();
        controller = request;

        try {
            const response = await fetch('/index.txt?format=json', {
                cache: 'no-store',
                signal: request.signal,
            });
            if (!response.ok) {
                throw new Error(`Article generation failed: HTTP ${response.status}`);
            }
            const { html } = await response.json();
            if (typeof html !== 'string' || !html.trim()) {
                throw new Error('Invalid generated article response');
            }
            if (request.signal.aborted) {
                return;
            }

            // The API returns HTML sanitized on the server.
            article.innerHTML = html;
            article.setAttribute('aria-busy', 'false');
        } catch (error) {
            if (request.signal.aborted) {
                return;
            }

            article.querySelector('[role="status"]').textContent = '記事の生成に失敗しました。時間をおいて再度お試しください。';
            article.setAttribute('aria-busy', 'false');
            reportError(error);
        } finally {
            if (controller === request) {
                controller = undefined;
            }
        }
    }

    window.addEventListener('pagehide', () => {
        controller?.abort();
        controller = undefined;
    });
    window.addEventListener('pageshow', (event) => {
        if (event.persisted && article.getAttribute('aria-busy') === 'true' && !controller) {
            void load();
        }
    });

    void load();
}
