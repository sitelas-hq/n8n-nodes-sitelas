// npm test — builds, then runs the compiled nodes against a fake n8n
// context. Nothing here calls Sitelas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { Sitelas, timing } = require('../dist/nodes/Sitelas/Sitelas.node.js');
timing.pollMs = 0;
const { SitelasTrigger } = require('../dist/nodes/SitelasTrigger/SitelasTrigger.node.js');
const { SitelasApi } = require('../dist/credentials/SitelasApi.credentials.js');
const { imageUrlsFrom } = require('../dist/nodes/shared/transport.js');

const SITE = '6f1c2b9e-0000-4000-8000-000000000000';

/** A fake IExecuteFunctions / IPollFunctions. `answer(req)` plays Sitelas. */
function context({ params, answer, items = [{ json: {} }], mode = 'trigger', staticData = {} }) {
	const calls = [];
	const ctx = {
		calls,
		staticData,
		getInputData: () => items,
		getNodeParameter: (name, _i, fallback) =>
			name in params ? params[name] : typeof _i === 'object' || _i === undefined ? _i : fallback,
		getNode: () => ({
			id: 'node-7',
			name: 'Sitelas',
			type: 'sitelas',
			typeVersion: 1,
			parameters: {},
		}),
		getWorkflowDataProxy: () => ({ $runIndex: 2 }),
		getExecutionId: () => 'exec-42',
		continueOnFail: () => params.__continueOnFail === true,
		getMode: () => mode,
		getWorkflowStaticData: () => staticData,
		helpers: {
			httpRequestWithAuthentication: async (cred, req) => {
				assert.equal(cred, 'sitelasApi');
				calls.push(req);
				return answer(req, calls.length);
			},
			returnJsonArray: (rows) => rows.map((json) => ({ json })),
		},
	};
	return ctx;
}

const task = (status, extra = {}) => ({ id: 't-1', status, reply: null, ...extra });

test('Ask sends a background request with a stable id, then reads it until it finishes', async () => {
	const ctx = context({
		params: {
			operation: 'ask',
			siteId: SITE,
			instruction: '  Add this review  ',
			options: { imageUrls: 'https://a.example/1.jpg, https://a.example/2.jpg' },
		},
		answer: (req, n) =>
			req.method === 'POST'
				? task('working')
				: n < 3
					? task('working')
					: task('completed', { reply: 'Done.' }),
	});
	const [[out]] = await new Sitelas().execute.call(ctx);
	const post = ctx.calls[0];
	assert.equal(post.method, 'POST');
	assert.equal(post.url, `https://sitelas.com/api/v1/sites/${SITE}/assistant`);
	assert.deepEqual(post.body, {
		instruction: 'Add this review',
		wait: false,
		request_id: 'n8n-exec-42-node-7-2-0',
		image_urls: ['https://a.example/1.jpg', 'https://a.example/2.jpg'],
	});
	assert.equal(post.body.auto_publish, undefined, 'publishing is off unless turned on');
	assert.equal(ctx.calls[1].url, 'https://sitelas.com/api/v1/assistant/tasks/t-1');
	assert.deepEqual(out.json, task('completed', { reply: 'Done.' }));
	assert.deepEqual(out.pairedItem, { item: 0 });
});

test('Ask with Publish Automatically and no waiting returns the working request at once', async () => {
	const ctx = context({
		params: {
			operation: 'ask',
			siteId: SITE,
			instruction: 'x',
			options: { publishAutomatically: true, waitForResult: false },
		},
		answer: () => task('working'),
	});
	const [[out]] = await new Sitelas().execute.call(ctx);
	assert.equal(ctx.calls.length, 1);
	assert.equal(ctx.calls[0].body.auto_publish, true);
	assert.equal(out.json.status, 'working');
});

test('a refused request is an error, or an item with the reason under Continue On Fail', async () => {
	const params = { operation: 'get', requestId: 't-1' };
	const answer = () => task('refused', { reply: 'You are out of AI credits.' });
	await assert.rejects(
		new Sitelas().execute.call(context({ params, answer })),
		/out of AI credits/,
	);
	const [[out]] = await new Sitelas().execute.call(
		context({ params: { ...params, __continueOnFail: true }, answer }),
	);
	assert.equal(out.json.error, 'You are out of AI credits.');
});

test('a failed read while waiting returns the running request with its id', async () => {
	const ctx = context({
		params: { operation: 'ask', siteId: SITE, instruction: 'x', options: {} },
		answer: (req) => {
			if (req.method === 'POST') return task('working');
			throw new Error('socket hang up');
		},
	});
	const [[out]] = await new Sitelas().execute.call(ctx);
	assert.deepEqual(out.json, task('working'));
});

test('an empty instruction is a plain error, never sent', async () => {
	const ctx = context({
		params: { operation: 'ask', siteId: SITE, instruction: '   ', options: {} },
		answer: () => task('working'),
	});
	await assert.rejects(new Sitelas().execute.call(ctx), /Instruction is empty/);
	assert.equal(ctx.calls.length, 0);
});

test('image links: split, trimmed, at most 5', () => {
	assert.deepEqual(imageUrlsFrom(''), []);
	assert.deepEqual(imageUrlsFrom(undefined), []);
	assert.deepEqual(imageUrlsFrom('a\nb, c  d,e,f'), ['a', 'b', 'c', 'd', 'e']);
	assert.deepEqual(imageUrlsFrom(['a, b', 'c']), ['a', 'b', 'c']);
});

test('the trigger remembers what is there, then emits only new submissions, oldest first', async () => {
	const staticData = {};
	let rows = [{ id: 's2' }, { id: 's1' }];
	const make = () =>
		context({ params: { siteId: SITE, filters: {} }, answer: () => rows, staticData });
	const trigger = new SitelasTrigger();
	assert.equal(await trigger.poll.call(make()), null, 'first poll replays nothing');
	assert.equal(await trigger.poll.call(make()), null, 'nothing new');
	rows = [{ id: 's4' }, { id: 's3' }, { id: 's2' }, { id: 's1' }];
	const ctx = make();
	const [out] = await trigger.poll.call(ctx);
	assert.deepEqual(
		out.map((o) => o.json.id),
		['s3', 's4'],
	);
	assert.equal(ctx.calls[0].url, `https://sitelas.com/api/v1/sites/${SITE}/submissions`);
	assert.deepEqual(ctx.calls[0].qs, { limit: 100 });
	assert.equal(await trigger.poll.call(make()), null, 'never twice');
});

test('changing the form type starts afresh instead of replaying', async () => {
	const staticData = {};
	const rows = [{ id: 's1' }];
	const trigger = new SitelasTrigger();
	const at = (formType) =>
		context({
			params: { siteId: SITE, filters: formType ? { formType } : {} },
			answer: () => rows,
			staticData,
		});
	await trigger.poll.call(at(''));
	const ctx = at('quote');
	assert.equal(await trigger.poll.call(ctx), null);
	assert.deepEqual(ctx.calls[0].qs, { limit: 100, form_type: 'quote' });
});

test('a manual run returns the newest submission', async () => {
	const ctx = context({
		params: { siteId: SITE, filters: {} },
		answer: () => [{ id: 's2' }, { id: 's1' }],
		mode: 'manual',
	});
	const [out] = await new SitelasTrigger().poll.call(ctx);
	assert.deepEqual(
		out.map((o) => o.json.id),
		['s2'],
	);
});

test('optional parameters live in collections, not at the top level', () => {
	const top = (node) => node.description.properties.map((p) => p.name);
	assert.deepEqual(top(new Sitelas()), [
		'operation',
		'siteId',
		'instruction',
		'options',
		'requestId',
	]);
	assert.deepEqual(top(new SitelasTrigger()), ['siteId', 'filters']);
	const options = new Sitelas().description.properties.find((p) => p.name === 'options');
	assert.ok(options.options.some((o) => o.name === 'publishAutomatically'));
});

test('the workflow templates use the same parameter shape', async () => {
	for (const f of [
		'google-reviews-to-testimonials.json',
		'google-sheets-rows-to-site-items.json',
	]) {
		const wf = JSON.parse(await readFile(new URL(`../templates/${f}`, import.meta.url), 'utf8'));
		for (const n of wf.nodes) {
			assert.equal(n.parameters?.publishAutomatically, undefined, f);
			assert.equal(n.parameters?.formType, undefined, f);
		}
	}
});

test('the credential sends a Bearer key to sitelas.com only, and is tested on /me', () => {
	const c = new SitelasApi();
	assert.equal(c.authenticate.properties.headers.Authorization, '=Bearer {{$credentials.apiKey}}');
	assert.equal(c.test.request.baseURL, 'https://sitelas.com/api/v1');
	assert.equal(c.properties[0].typeOptions.password, true);
});

test('package.json lists every built node and credential', async () => {
	const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.deepEqual(pkg.dependencies ?? {}, {}, 'verified nodes take no runtime dependencies');
	for (const f of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) require(`../${f}`);
});
