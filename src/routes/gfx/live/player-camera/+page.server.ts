import { loadCameraSettings } from '#lib/server/settings/cameras.ts';
import type { PageServerLoad } from './$types';

// The password stays on the LAN: it is decrypted here only to build the VDO.Ninja view links.
export const load: PageServerLoad = async () => {
	const { room, password } = await loadCameraSettings();
	return { room, password };
};
