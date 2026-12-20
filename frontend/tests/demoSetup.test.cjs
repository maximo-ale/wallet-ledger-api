const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('../node_modules/typescript');

const createPage = async(fetch) => {
    const context = vm.createContext({ fetch, crypto: webcrypto });
    const modules = new Map();
    const load = (filename) => {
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
        return module;
    };
    const demoPath = path.resolve(__dirname, '../src/api/demoSetup.ts');
    const demo = load(demoPath);
    await demo.link((specifier, referencingModule) => (
        load(path.resolve(path.dirname(referencingModule.identifier), `${specifier}.ts`))
    ));
    await demo.evaluate();
    return {
        demo: demo.namespace,
        store: (await load(path.resolve(__dirname, '../src/api/tokenStore.ts'))).namespace,
        api: (await load(path.resolve(__dirname, '../src/api/apiClient.ts'))).namespace,
        accounts: (await load(path.resolve(__dirname, '../src/api/accounts.ts'))).namespace,
    };
};

test('demo setup keeps the sender session and restores it in a fresh page context', async() => {
    const calls = [];
    let cookieUser = null;
    let registrations = 0;
    const json = data => new Response(JSON.stringify(data), { status: 200 });
    const fetch = async(url, options) => {
        calls.push({ url, ...options });
        if (url.endsWith('/user/register')) {
            assert.equal(options.credentials, 'include');
            const body = JSON.parse(options.body);
            const role = registrations++ === 0 ? 'sender' : 'recipient';
            cookieUser = role;
            return json({ ...body, token: `${role}-token`, account: { accountId: `${role}-account` } });
        }
        if (url.endsWith('/user/login')) {
            assert.equal(options.credentials, 'include');
            assert.match(JSON.parse(options.body).nameOrEmail, /^demo-sender-/);
            cookieUser = 'sender';
            return json('sender-login-token');
        }
        if (url.endsWith('/user/refresh')) {
            assert.equal(options.credentials, 'include');
            assert.equal(options.headers.Authorization, undefined);
            assert.equal(cookieUser, 'sender');
            return json('sender-restored-token');
        }
        assert.ok(url.endsWith('/account/me'));
        const role = options.headers.Authorization.includes('recipient') ? 'recipient' : 'sender';
        return json({ account: { accountId: `${role}-account` } });
    };

    const page = await createPage(fetch);
    const result = await page.demo.createDemoUsers();
    assert.equal(result.senderToken, 'sender-login-token');
    assert.equal(page.store.getAccessToken(), result.senderToken);
    assert.equal(result.senderAccount.accountId, 'sender-account');
    assert.equal(result.details.recipientAccountId, 'recipient-account');
    assert.equal(cookieUser, 'sender');
    assert.equal(calls.filter(call => call.url.endsWith('/user/refresh')).length, 0);

    const reloadedPage = await createPage(fetch);
    assert.equal(reloadedPage.store.getAccessToken(), null);
    assert.equal(await reloadedPage.api.refreshAccessToken(), 'sender-restored-token');
    const account = await reloadedPage.accounts.myAccount(reloadedPage.store.getAccessToken());
    assert.equal(account.accountId, result.senderAccount.accountId);
    assert.equal(calls.at(-1).headers.Authorization, 'Bearer sender-restored-token');
});
