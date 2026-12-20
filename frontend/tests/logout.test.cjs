const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('../node_modules/typescript');

const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
};

// Load the Vite TypeScript modules with a mocked network and no browser.
const createClient = async(fetch) => {
    const context = vm.createContext({ fetch });
    const modules = new Map();
    const load = async(filename) => {
        if (modules.has(filename)) return modules.get(filename);
        const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        const module = new vm.SourceTextModule(source, {
            context,
            identifier: filename,
            initializeImportMeta: meta => { meta.env = {}; },
        });
        modules.set(filename, module);
        await module.link(specifier => load(path.resolve(path.dirname(filename), `${specifier}.ts`)));
        return module;
    };
    const auth = await load(path.resolve(__dirname, '../src/api/auth.ts'));
    await auth.evaluate();
    return {
        auth: auth.namespace,
        store: (await load(path.resolve(__dirname, '../src/api/tokenStore.ts'))).namespace,
        api: (await load(path.resolve(__dirname, '../src/api/apiClient.ts'))).namespace,
    };
};

test('logout posts with the refresh cookie and clears the token only after success', async() => {
    const response = deferred();
    const calls = [];
    const { auth, store } = await createClient((url, options) => {
        calls.push({ url, ...options });
        return response.promise;
    });
    store.setAccessToken('access-token');
    let notifications = 0;
    store.subscribeToAccessToken(() => { notifications++; });

    const pending = auth.logout();
    assert.equal(store.getAccessToken(), 'access-token');
    assert.equal(notifications, 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://localhost:3000/api/user/logout');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].credentials, 'include');
    response.resolve(new Response(null, { status: 204 }));
    await pending;

    assert.equal(store.getAccessToken(), null);
    assert.equal(notifications, 1);
});

for (const status of [401, 500]) {
    test(`logout preserves authentication and propagates HTTP ${status} without renewal`, async() => {
        let calls = 0;
        const { auth, store } = await createClient(async() => {
            calls++;
            return new Response(JSON.stringify({ message: 'Logout failed' }), { status });
        });
        store.setAccessToken('access-token');

        await assert.rejects(auth.logout(), error => error.message === 'Logout failed' && error.code === status);

        assert.equal(store.getAccessToken(), 'access-token');
        assert.equal(calls, 1);
    });
}

test('logout preserves authentication on a network failure and can be retried', async() => {
    let calls = 0;
    const { auth, store } = await createClient(async() => {
        if (++calls === 1) throw new Error('Network unavailable');
        return new Response(null, { status: 204 });
    });
    store.setAccessToken('access-token');

    await assert.rejects(auth.logout(), /Network unavailable/);
    assert.equal(store.getAccessToken(), 'access-token');
    await auth.logout();
    assert.equal(store.getAccessToken(), null);
});

for (const initialToken of ['access-token', null]) {
    test(`a pending renewal from ${initialToken} cannot restore authentication after successful logout`, async() => {
        const response = deferred();
        const { auth, api, store } = await createClient(async(url) => (
            url.endsWith('/refresh') ? response.promise : new Response(null, { status: 204 })
        ));
        store.setAccessToken(initialToken);
        const renewal = api.refreshAccessToken();

        await auth.logout();
        response.resolve(new Response(JSON.stringify('renewed-token'), { status: 200 }));
        await renewal;

        assert.equal(store.getAccessToken(), null);
    });
}

test('does not retry an old account request under a newly logged-in account', async() => {
    const response = deferred();
    const calls = [];
    const { api, store } = await createClient(async(url, options) => {
        calls.push({ url, ...options });
        return calls.length === 1 ? response.promise : new Response('{}', { status: 200 });
    });
    store.setAccessToken('first-account-token');
    const pending = api.apiRequestRaw('/account/deposit', { method: 'POST', body: { amount: 100 } });
    store.setAccessToken('second-account-token');
    response.resolve(new Response('{}', { status: 401 }));

    assert.equal((await pending).status, 401);
    assert.equal(calls.length, 1);
    assert.equal(store.getAccessToken(), 'second-account-token');
});

test('concurrent unauthorized requests share one renewal and retry with the renewed token', async() => {
    const response = deferred();
    let renewals = 0;
    let retries = 0;
    const { api, store } = await createClient(async(url, options) => {
        if (url.endsWith('/refresh')) {
            renewals++;
            return response.promise;
        }
        if (options.headers.Authorization === 'Bearer renewed-token') {
            retries++;
            return new Response('{}', { status: 200 });
        }
        return new Response('{}', { status: 401 });
    });
    store.setAccessToken('expired-token');
    const requests = Array.from({ length: 3 }, () => api.apiRequestRaw('/account/me', { method: 'GET' }));
    // Let all three original responses reach the shared renewal.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(renewals, 1);
    response.resolve(new Response(JSON.stringify('renewed-token'), { status: 200 }));
    assert.ok((await Promise.all(requests)).every(result => result.status === 200));
    assert.equal(renewals, 1);
    assert.equal(retries, 3);
});

for (const status of [200, 401]) {
    test(`a pending renewal returning ${status} cannot change or retry under a new login`, async() => {
        const response = deferred();
        const calls = [];
        const { api, store } = await createClient(async(url, options) => {
            calls.push({ url, ...options });
            return url.endsWith('/refresh') ? response.promise : new Response('{}', { status: 401 });
        });
        store.setAccessToken('first-account-token');
        const pending = api.apiRequestRaw('/account/deposit', { method: 'POST', body: { amount: 100 } });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(calls.length, 2);
        store.setAccessToken('second-account-token');
        response.resolve(new Response(JSON.stringify('renewed-token'), { status }));

        assert.equal((await pending).status, 401);
        assert.equal(calls.length, 2);
        assert.equal(store.getAccessToken(), 'second-account-token');
    });
}
