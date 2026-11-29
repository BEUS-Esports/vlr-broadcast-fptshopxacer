import { describe, expect, it, vi } from 'vitest';
import type { BroadcastClientState } from '#lib/broadcast/client.ts';
import { followRevisions } from './follow-revisions';

function fakeClient() {
	let fn: (state: BroadcastClientState) => void = () => {};
	let sequence = 0;
	let unsubscribed = false;
	let state: BroadcastClientState = {
		connection: 'connected',
		snapshot: null,
		cursor: null,
		clock: null
	};
	return {
		subscribe(subscriber: (state: BroadcastClientState) => void) {
			fn = subscriber;
			return () => {
				unsubscribed = true;
			};
		},
		get unsubscribed() {
			return unsubscribed;
		},
		connection(connection: BroadcastClientState['connection']) {
			state = { ...state, connection };
			fn(state);
		},
		push(dataRevision: number, epoch = 'e1', controlRevision = 1) {
			state = {
				...state,
				snapshot: { controlRevision, dataRevision } as BroadcastClientState['snapshot'],
				cursor: { epoch, sequence: ++sequence }
			};
			fn(state);
		}
	};
}

const options = (over: Partial<Parameters<typeof followRevisions>[1]> = {}) => ({
	refresh: vi.fn(async () => {}),
	canRefresh: () => true,
	onState: vi.fn(),
	...over
});

describe('followRevisions', () => {
	it('uses the first snapshot as the baseline without refreshing', () => {
		const client = fakeClient();
		const o = options();
		followRevisions(client, o);
		client.push(1);
		expect(o.refresh).not.toHaveBeenCalled();
	});

	it('refreshes once when a revision changes', async () => {
		const client = fakeClient();
		const o = options();
		followRevisions(client, o);
		client.push(1);
		client.push(2);
		await vi.waitFor(() => expect(o.refresh).toHaveBeenCalledTimes(1));
	});

	it('coalesces a burst during a slow refresh into one follow-up', async () => {
		const client = fakeClient();
		let release = () => {};
		const o = options({
			refresh: vi.fn(() => new Promise<void>((resolve) => (release = resolve)))
		});
		followRevisions(client, o);
		client.push(1);
		for (let i = 2; i <= 21; i++) client.push(i);
		expect(o.refresh).toHaveBeenCalledTimes(1);
		release();
		await vi.waitFor(() => expect(o.refresh).toHaveBeenCalledTimes(2));
		release();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(o.refresh).toHaveBeenCalledTimes(2);
	});

	it('defers while canRefresh is false and flush refreshes anyway', async () => {
		const client = fakeClient();
		const o = options({ canRefresh: () => false });
		const follower = followRevisions(client, o);
		client.push(1);
		client.push(2);
		expect(o.refresh).not.toHaveBeenCalled();
		expect(o.onState).toHaveBeenLastCalledWith({ deferred: true, error: false });
		await follower.flush();
		expect(o.refresh).toHaveBeenCalledTimes(1);
		expect(o.onState).toHaveBeenLastCalledWith({ deferred: false, error: false });
	});

	it('refreshes when the server epoch changes', async () => {
		const client = fakeClient();
		const o = options();
		followRevisions(client, o);
		client.push(1, 'e1');
		client.push(1, 'e2');
		await vi.waitFor(() => expect(o.refresh).toHaveBeenCalledTimes(1));
	});

	it('refreshes once after a reconnect delivers a snapshot, even with unchanged revisions', async () => {
		const client = fakeClient();
		const o = options();
		followRevisions(client, o);
		client.push(1);
		client.connection('reconnecting');
		client.connection('connected');
		expect(o.refresh).not.toHaveBeenCalled();
		client.push(1);
		await vi.waitFor(() => expect(o.refresh).toHaveBeenCalledTimes(1));
		client.push(1);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(o.refresh).toHaveBeenCalledTimes(1);
	});

	it('reports a rejected refresh and clears it on the next success', async () => {
		const client = fakeClient();
		const refresh = vi
			.fn()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValue(undefined);
		const o = options({ refresh });
		followRevisions(client, o);
		client.push(1);
		client.push(2);
		await vi.waitFor(() =>
			expect(o.onState).toHaveBeenLastCalledWith({ deferred: false, error: true })
		);
		client.push(3);
		await vi.waitFor(() =>
			expect(o.onState).toHaveBeenLastCalledWith({ deferred: false, error: false })
		);
	});

	it('does nothing after stop', async () => {
		const client = fakeClient();
		const o = options();
		const follower = followRevisions(client, o);
		client.push(1);
		follower.stop();
		client.push(2);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(client.unsubscribed).toBe(true);
		expect(o.refresh).not.toHaveBeenCalled();
	});
});
