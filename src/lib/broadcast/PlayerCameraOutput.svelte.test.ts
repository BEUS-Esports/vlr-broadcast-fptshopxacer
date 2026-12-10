import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ObservedCamera } from '#lib/cameras/observed.ts';
import { seatIds, VDO_NINJA_ORIGIN } from '#lib/cameras/vdo-ninja.ts';
import PlayerCameraOutput from './PlayerCameraOutput.svelte';

const camera = (seatId: ObservedCamera['seatId'], portraitPath: string | null = '/p.png') => ({
	playerId: 'p',
	name: 'Player',
	portraitPath,
	team: null,
	seatId,
	side: 'defense' as const,
	kda: { kills: 0, deaths: 1, assists: 0 }
});
const frames = () => [...document.querySelectorAll('iframe')];
const opacity = (frame: HTMLIFrameElement) => Number(frame.style.opacity);
const report = (frame: HTMLIFrameElement, value: boolean, origin = VDO_NINJA_ORIGIN) =>
	window.dispatchEvent(
		new MessageEvent('message', {
			data: { action: 'view-connection', value },
			origin,
			source: frame.contentWindow
		})
	);
const mountAll = () => vi.advanceTimersByTimeAsync(2700);

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

it('mounts the ten seat frames one at a time, 300 ms apart', async () => {
	render(PlayerCameraOutput, { camera: null, room: 'r', password: 'p' });
	expect(frames()).toHaveLength(0);
	await vi.advanceTimersByTimeAsync(0);
	expect(frames()).toHaveLength(1);
	await vi.advanceTimersByTimeAsync(300);
	expect(frames()).toHaveLength(2);
	await mountAll();
	expect(frames().map((frame) => frame.title)).toEqual([...seatIds]);
});

it('renders nothing without a room', async () => {
	render(PlayerCameraOutput, { camera: camera('BOOTH1_S1'), room: '', password: 'p' });
	await mountAll();
	expect(frames()).toHaveLength(0);
});

it('shows the portrait until the observed seat connects, then only that seat', async () => {
	render(PlayerCameraOutput, { camera: camera('BOOTH1_S3'), room: 'r', password: 'p' });
	await mountAll();
	const portrait = document.querySelector('img')!;
	expect(getComputedStyle(portrait).objectFit).toBe('cover');
	expect(getComputedStyle(portrait).objectPosition).toMatch(/^50% 0%|^50% 0px/);
	expect(getComputedStyle(portrait.parentElement!).overflow).toBe('hidden');
	expect(getComputedStyle(portrait.parentElement!).backgroundImage).toContain(
		'repeating-linear-gradient'
	);
	expect(frames().map(opacity)).toEqual(Array(10).fill(0));

	const seat = frames()[2];
	report(seat, true, 'https://evil.example');
	await vi.advanceTimersByTimeAsync(0);
	expect(opacity(seat)).toBe(0);
	report(seat, true);
	await vi.advanceTimersByTimeAsync(0);
	expect(frames().map(opacity)).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
	expect(document.querySelector('img')).toBeNull();
	report(seat, false);
	await vi.advanceTimersByTimeAsync(0);
	expect(document.querySelector('img')).not.toBeNull();
});

it('is blank when nobody is observed, or the player has no seat or portrait', async () => {
	const view = render(PlayerCameraOutput, { camera: null, room: 'r', password: 'p' });
	await mountAll();
	expect(document.querySelector('img')).toBeNull();
	expect(frames().map(opacity)).toEqual(Array(10).fill(0));
	await view.rerender({ camera: camera(null) });
	expect(document.querySelector('img')).not.toBeNull();
	expect(frames().map(opacity)).toEqual(Array(10).fill(0));
	await view.rerender({ camera: camera(null, null) });
	expect(document.querySelector('img')).toBeNull();
});

it('never reloads a camera when the observed player or live state changes', async () => {
	const view = render(PlayerCameraOutput, {
		camera: camera('BOOTH1_S1'),
		room: 'r',
		password: 'p'
	});
	await mountAll();
	const before = frames();
	const sources = before.map((frame) => frame.src);
	for (const next of [camera('BOOTH2_S4'), null, camera(null), camera('BOOTH1_S1'), null])
		await view.rerender({ camera: next });
	expect(frames().every((frame, index) => frame === before[index])).toBe(true);
	expect(frames().map((frame) => frame.src)).toEqual(sources);

	await view.rerender({ room: 'other' });
	expect(frames().map((frame) => new URL(frame.src).searchParams.get('room'))).toEqual(
		Array(10).fill('other')
	);
});

it('draws a 16:9 box at the in-game spot, and nothing else on the canvas', async () => {
	render(PlayerCameraOutput, { camera: camera('BOOTH1_S3'), room: 'r', password: 'p' });
	await mountAll();
	const stage = document.querySelector('.stage')!.getBoundingClientRect();
	const rect = (el: Element) => {
		const box = el.getBoundingClientRect();
		return [box.x - stage.x, box.y - stage.y, box.width, box.height];
	};
	expect(rect(document.querySelector('.box')!)).toEqual([476, 752, 313, 176]);
	expect(rect(frames()[0])).toEqual([476, 752, 313, 176]);
	expect(getComputedStyle(document.querySelector('.box')!).backgroundColor).toBe(
		'rgba(0, 0, 0, 0)'
	);
});

it('labels the box with the name and K/D/A, and only while someone is observed', async () => {
	const view = render(PlayerCameraOutput, {
		camera: camera('BOOTH1_S3'),
		room: 'r',
		password: 'p'
	});
	await mountAll();
	const bar = () => document.querySelector('.bar');
	expect(bar()?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Player 0 / 1 / 0');
	expect(bar()?.getAttribute('data-side')).toBe('defense');
	await view.rerender({ camera: { ...camera('BOOTH1_S3'), kda: null } });
	expect(bar()?.textContent?.trim()).toBe('Player');
	await view.rerender({ camera: null });
	expect(bar()).toBeNull();
});
