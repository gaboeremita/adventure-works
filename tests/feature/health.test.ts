import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startTestApp } from '../support/test-app.ts';

await test('health route', async (t) => {
    const app = await startTestApp();
    t.after(() => app.close());

    await t.test('reports the app is up', async () => {
        const response = await fetch(app.url('/health'));

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { status: 'ok' });
    });
});
