import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	IPollFunctions,
} from 'n8n-workflow';

export const BASE_URL = 'https://sitelas.com/api/v1';

type Ctx = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

/** One call to the Sitelas REST API with the node's API key. */
export async function sitelasRequest(
	this: Ctx,
	method: IHttpRequestMethods,
	path: string,
	options: { body?: IDataObject; qs?: IDataObject } = {},
): Promise<IDataObject> {
	return (await this.helpers.httpRequestWithAuthentication.call(this, 'sitelasApi', {
		method,
		url: `${BASE_URL}${path}`,
		body: options.body,
		qs: options.qs,
		json: true,
	})) as IDataObject;
}

/** The Site picker: the owner's sites, newest first. */
export async function getSites(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const sites = (await sitelasRequest.call(this, 'GET', '/sites')) as unknown as IDataObject[];
	return sites.map((s) => ({
		name: `${String(s.subdomain)} (${s.live_url ? String(s.live_url) : 'not published yet'})`,
		value: String(s.id),
	}));
}

/** Sitelas takes at most 5 image links. */
export const IMAGE_URLS_MAX = 5;

/**
 * Image links from one field: "url1, url2" or one per line, or an array from
 * an expression. Splits every item, drops blanks, keeps the first 5.
 */
export function imageUrlsFrom(value: unknown): string[] {
	return (Array.isArray(value) ? value : [value])
		.flatMap((v) => String(v ?? '').split(/[\s,]+/))
		.map((u) => u.trim())
		.filter(Boolean)
		.slice(0, IMAGE_URLS_MAX);
}

/** A request that is still running. */
export const isWorking = (task: IDataObject): boolean => task.status === 'working';
