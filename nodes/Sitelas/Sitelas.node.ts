import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	sleep,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { getSites, imageUrlsFrom, isWorking, sitelasRequest } from '../shared/transport';

/** How often a waiting step reads the request, in milliseconds (tests set 0). */
export const timing = { pollMs: 5_000 };

/**
 * Sitelas: ask the Sitelas assistant to change a website in plain words, and
 * read a request back.
 *
 * A request can take minutes. The step sends it with `wait: false` (Sitelas
 * answers at once and runs it in the background), then, unless "Wait for
 * Result" is off, reads it every 5 seconds until it finishes or the wait
 * runs out. A request that is still running when the wait ends comes back
 * with status `working`: it carries on, and the owner is emailed when it is
 * done.
 */
export class Sitelas implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Sitelas',
		name: 'sitelas',
		icon: { light: 'file:sitelas.svg', dark: 'file:sitelas.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Change your Sitelas website in plain words with the Sitelas assistant',
		defaults: { name: 'Sitelas' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'sitelasApi', required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Ask Assistant',
						value: 'ask',
						description:
							'Ask the Sitelas assistant to change your website in plain words. Uses AI credits.',
						action: 'Ask the assistant to change a site',
					},
					{
						name: 'Get Request',
						value: 'get',
						description: 'Get an assistant request: still working, or finished',
						action: 'Get an assistant request',
					},
				],
				default: 'ask',
			},
			{
				displayName: 'Site Name or ID',
				name: 'siteId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getSites' },
				required: true,
				default: '',
				description:
					'The website to change. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				displayOptions: { show: { operation: ['ask'] } },
			},
			{
				displayName: 'Instruction',
				name: 'instruction',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				placeholder: 'Add this review to the testimonials: …',
				description:
					'What to do, in plain words, e.g. "Change Saturday opening hours to 9–2". Up to 4,000 characters.',
				displayOptions: { show: { operation: ['ask'] } },
			},
			{
				displayName: 'Publish Automatically',
				name: 'publishAutomatically',
				type: 'boolean',
				default: false,
				description:
					'Whether a change to one page goes live right away (you get an email with an Undo link). Off: the change waits in your draft and you get an email with a Publish link. Risky changes always wait: a new link, phone number or email address, an embed, form or payment element, the header, footer or theme, a new or removed page. At most 10 a day per site, on a site that is already live.',
				displayOptions: { show: { operation: ['ask'] } },
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { operation: ['ask'] } },
				options: [
					{
						displayName: 'Image URLs',
						name: 'imageUrls',
						type: 'string',
						default: '',
						description:
							'Up to 5 public image links (starting with https) the assistant may use, separated by commas or new lines',
					},
					{
						displayName: 'Wait for Result',
						name: 'waitForResult',
						type: 'boolean',
						default: true,
						description:
							"Whether to wait until the assistant finishes and output its reply. Off: output the request at once (status working); it still runs, and you're emailed when it's done.",
					},
					{
						displayName: 'Max Wait (Minutes)',
						name: 'maxWaitMinutes',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 15 },
						default: 10,
						description:
							'How long to wait before outputting a request that is still working',
					},
				],
			},
			{
				displayName: 'Request ID',
				name: 'requestId',
				type: 'string',
				required: true,
				default: '',
				description: 'The ID output by Ask Assistant',
				displayOptions: { show: { operation: ['get'] } },
			},
		],
	};

	methods = { loadOptions: { getSites } };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			let task: IDataObject;
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				task =
					operation === 'get'
						? await sitelasRequest.call(
								this,
								'GET',
								`/assistant/tasks/${encodeURIComponent(
									(this.getNodeParameter('requestId', i) as string).trim(),
								)}`,
							)
						: await ask.call(this, i);
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
			// Refused (no AI credits, say) or failed: Sitelas's reply says why.
			if (task.status === 'refused' || task.status === 'failed') {
				const message = String(
					task.reply || 'The Sitelas assistant could not finish this request.',
				);
				if (this.continueOnFail()) {
					out.push({ json: { ...task, error: message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
			}
			out.push({ json: task, pairedItem: { item: i } });
		}
		return [out];
	}
}

async function ask(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const siteId = String(this.getNodeParameter('siteId', i)).trim();
	const instruction = String(this.getNodeParameter('instruction', i)).trim();
	const publish = this.getNodeParameter('publishAutomatically', i, false) as boolean;
	const options = this.getNodeParameter('options', i, {}) as {
		imageUrls?: string;
		waitForResult?: boolean;
		maxWaitMinutes?: number;
	};
	if (!instruction) {
		throw new NodeOperationError(this.getNode(), 'Instruction is empty.', { itemIndex: i });
	}

	const body: IDataObject = {
		instruction,
		wait: false,
		// One id per execution and item: if n8n retries this step, Sitelas
		// answers from the first request instead of running (and charging)
		// it again.
		// Node and run index too: two Sitelas nodes, or one inside a loop, in
		// the same execution are different requests.
		request_id: `n8n-${this.getExecutionId()}-${this.getNode().id}-${
			this.getWorkflowDataProxy(i).$runIndex
		}-${i}`,
	};
	if (publish) body.auto_publish = true;
	const images = imageUrlsFrom(options.imageUrls);
	if (images.length) body.image_urls = images;

	let task = await sitelasRequest.call(this, 'POST', `/sites/${encodeURIComponent(siteId)}/assistant`, {
		body,
	});
	if (options.waitForResult === false) return task;

	const minutes = Math.min(15, Math.max(1, options.maxWaitMinutes ?? 10));
	const deadline = Date.now() + minutes * 60_000;
	while (isWorking(task) && Date.now() < deadline) {
		await sleep(timing.pollMs);
		try {
			task = await sitelasRequest.call(
				this,
				'GET',
				`/assistant/tasks/${encodeURIComponent(String(task.id))}`,
			);
		} catch {
			// The request was sent and keeps running: hand back what we have
			// (its id and status working) rather than an error with no id.
			return task;
		}
	}
	return task;
}
