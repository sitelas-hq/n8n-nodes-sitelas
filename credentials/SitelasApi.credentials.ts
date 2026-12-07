import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

/**
 * A Sitelas API key (`stl_pat_…`), made on sitelas.com → Dashboard → Settings →
 * API keys. "Read & write" lets the assistant change the site; "Read only" is
 * enough for the form trigger.
 */
export class SitelasApi implements ICredentialType {
	name = 'sitelasApi';

	displayName = 'Sitelas API';

	icon: Icon = {
		light: 'file:../nodes/Sitelas/sitelas.svg',
		dark: 'file:../nodes/Sitelas/sitelas.dark.svg',
	};

	documentationUrl = 'https://sitelas.com/docs/agents#rest-api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Make one on sitelas.com: Dashboard → Settings → API keys. Choose "Read & write" to let the assistant change your site.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://sitelas.com/api/v1',
			url: '/me',
			method: 'GET',
		},
	};
}
