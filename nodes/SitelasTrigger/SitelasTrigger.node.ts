import {
	NodeApiError,
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
	type JsonObject,
} from 'n8n-workflow';
import { getSites, sitelasRequest } from '../shared/transport';

/** How many recent submissions one poll reads (the API's maximum). */
export const POLL_LIMIT = 100;

/** Ids remembered so the same submission never starts the workflow twice. */
export const SEEN_MAX = 500;

/**
 * Sitelas Trigger: starts the workflow when someone fills in a form on a
 * Sitelas website. Polls GET /sites/{id}/submissions (newest first).
 *
 * The first poll after activation only remembers what is already there, so
 * switching the workflow on never replays old submissions. A manual run
 * ("Fetch Test Event") returns the newest one.
 */
export class SitelasTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Sitelas Trigger',
		name: 'sitelasTrigger',
		icon: { light: 'file:sitelas.svg', dark: 'file:sitelas.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'New form submission',
		description: 'Starts the workflow when someone fills in a form on your Sitelas website',
		defaults: { name: 'Sitelas Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'sitelasApi', required: true }],
		properties: [
			{
				displayName: 'Site Name or ID',
				name: 'siteId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getSites' },
				required: true,
				default: '',
				description:
					'The website whose form submissions start this workflow. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Filters',
				name: 'filters',
				type: 'collection',
				placeholder: 'Add filter',
				default: {},
				options: [
					{
						displayName: 'Form Type',
						name: 'formType',
						type: 'string',
						default: '',
						placeholder: 'contact',
						description:
							'Only this kind of form, e.g. contact, quote or booking. Leave out for every form on the site.',
					},
				],
			},
		],
	};

	methods = { loadOptions: { getSites } };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const siteId = String(this.getNodeParameter('siteId')).trim();
		const filters = this.getNodeParameter('filters', {}) as { formType?: string };
		const formType = String(filters.formType ?? '').trim();
		const qs: IDataObject = { limit: POLL_LIMIT };
		if (formType) qs.form_type = formType;

		let rows: IDataObject[];
		try {
			rows = (await sitelasRequest.call(
				this,
				'GET',
				`/sites/${encodeURIComponent(siteId)}/submissions`,
				{ qs },
			)) as unknown as IDataObject[];
		} catch (error) {
			throw new NodeApiError(this.getNode(), error as JsonObject);
		}
		if (!Array.isArray(rows)) rows = [];

		if (this.getMode() === 'manual') {
			return rows.length ? [this.helpers.returnJsonArray([rows[0]])] : null;
		}

		// Keyed by site and form type: changing either starts afresh.
		const data = this.getWorkflowStaticData('node') as {
			key?: string;
			seen?: string[];
		};
		const key = `${siteId}|${formType}`;
		const ids = rows.map((r) => String(r.id));
		if (data.key !== key || !Array.isArray(data.seen)) {
			data.key = key;
			data.seen = ids.slice(0, SEEN_MAX);
			return null;
		}

		const seen = new Set(data.seen);
		// Oldest first, so the workflow runs in the order people sent them.
		const fresh = rows.filter((r) => !seen.has(String(r.id))).reverse();
		data.seen = [...ids, ...data.seen.filter((id) => !ids.includes(id))].slice(0, SEEN_MAX);
		return fresh.length ? [this.helpers.returnJsonArray(fresh)] : null;
	}
}
