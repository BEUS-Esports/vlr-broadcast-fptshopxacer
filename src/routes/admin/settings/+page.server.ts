import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	configureLiveProvider,
	getLiveSettings,
	syncLiveBinding
} from '#lib/server/live/runtime.ts';
import { buildBroadcastSnapshot } from '#lib/server/broadcast/snapshot.ts';
import { SaveError } from '#lib/server/services/save-error.ts';

export const load: PageServerLoad = async () => getLiveSettings();
export const actions: Actions = {
	connect: async ({ request }) => {
		try {
			const form = await request.formData();
			const field = (name: string) =>
				typeof form.get(name) === 'string' ? (form.get(name) as string) : '';
			const provider = field('provider');
			if (provider !== 'spectra' && provider !== 'gstack')
				return fail(400, { error: 'Choose a provider.' });
			const connect = field('connect') === 'on' ? provider : null;
			syncLiveBinding(await buildBroadcastSnapshot());
			await configureLiveProvider(
				{
					spectraRegion: field('spectraRegion'),
					spectraHost: field('spectraHost'),
					accessKey: field('accessKey'),
					clearKey: field('clearKey') === 'on',
					gstackUrl: field('gstackUrl'),
					henrikdevBaseUrl: field('henrikdevBaseUrl'),
					henrikdevApiKey: field('henrikdevApiKey'),
					clearHenrikdevApiKey: field('clearHenrikdevApiKey') === 'on',
					henrikdevAffinity: field('henrikdevAffinity'),
					henrikdevPlatform: field('henrikdevPlatform'),
					henrikdevCandidateLimit: field('henrikdevCandidateLimit'),
					postGameRequestTimeoutMs: field('postGameRequestTimeoutMs'),
					spectraPostGameBaseUrl: field('spectraPostGameBaseUrl'),
					spectraPostGamePollIntervalMs: field('spectraPostGamePollIntervalMs'),
					spectraPostGameMaxAttempts: field('spectraPostGameMaxAttempts')
				},
				Number(field('revision')),
				connect
			);
			return { saved: true };
		} catch (cause) {
			// Never pass this form to formError: it echoes submitted values, including the access key.
			// SaveError messages are static strings, so they are safe to show.
			return fail(400, {
				error:
					cause instanceof SaveError
						? cause.message
						: 'Could not save provider settings. Check the addresses, region, limits and credentials, then reload if another operator changed them.'
			});
		}
	}
};
