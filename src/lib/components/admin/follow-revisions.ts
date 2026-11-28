import type { BroadcastClientState } from '#lib/broadcast/client.ts';

/**
 * Calls `refresh` when the saved data moved on the server (revision key, server restart, or a
 * reconnect). Refreshes coalesce while one is running, and are deferred while `canRefresh()` is false
 * so unsaved input is never replaced; `flush()` runs a deferred refresh on the operator's say-so.
 */
export function followRevisions(
	client: { subscribe: (fn: (state: BroadcastClientState) => void) => () => void },
	options: {
		refresh: () => Promise<void>;
		canRefresh: () => boolean;
		onState: (state: { deferred: boolean; error: boolean }) => void;
	}
) {
	let baseline: string | null = null;
	let lastCursor: BroadcastClientState['cursor'] = null;
	let resync = false;
	let pending = false;
	let deferred = false;
	let error = false;
	let stopped = false;
	let inflight: Promise<void> | null = null;

	const report = () => options.onState({ deferred, error });

	function run() {
		inflight ??= (async () => {
			try {
				while (pending && !stopped) {
					pending = false;
					try {
						await options.refresh();
						error = false;
					} catch {
						error = true;
					}
					report();
				}
			} finally {
				inflight = null;
			}
		})();
		return inflight;
	}

	function request(force: boolean) {
		if (!force && !options.canRefresh()) {
			deferred = true;
			report();
			return Promise.resolve();
		}
		deferred = false;
		pending = true;
		report();
		return run();
	}

	const unsubscribe = client.subscribe((state) => {
		if (stopped) return;
		if (state.connection === 'reconnecting') resync = true;
		const { snapshot, cursor } = state;
		if (!snapshot) return;
		const key = `${cursor?.epoch}:${snapshot.controlRevision}:${snapshot.dataRevision}`;
		const delivered = cursor !== lastCursor;
		lastCursor = cursor;
		const first = baseline === null;
		const changed = !first && key !== baseline;
		baseline = key;
		if (changed || (!first && resync && delivered && state.connection === 'connected')) {
			resync = false;
			void request(false);
		}
	});

	return {
		stop() {
			stopped = true;
			unsubscribe();
		},
		flush: () => (deferred ? request(true) : (inflight ?? Promise.resolve()))
	};
}
