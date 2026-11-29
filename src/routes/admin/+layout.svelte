<script lang="ts">
	import { resolve } from '$app/paths';
	import './layout.css';
	import beusLogo from '#lib/assets/logos/0_bg.png';
	import { page } from '$app/state';
	import { AppBar, Navigation, Toast } from '@skeletonlabs/skeleton-svelte';
	import {
		LayoutDashboard,
		Users,
		UserRound,
		Map,
		Trophy,
		Monitor,
		ChartNoAxesCombined,
		Crosshair,
		ClipboardList,
		Aperture,
		Award,
		Megaphone,
		Film,
		Settings2
	} from '@lucide/svelte';
	import { graphicIds, graphicLabels, type GraphicId } from '#lib/broadcast/controls.ts';
	import { toaster } from '#lib/toaster.ts';
	import { onMount, setContext } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { createBroadcastClient } from '#lib/broadcast/client.ts';
	import { afterNavigate, refreshAll } from '$app/navigation';
	import { followRevisions } from '#lib/components/admin/follow-revisions.ts';

	let { children } = $props();
	const graphicIcons: Record<GraphicId, typeof Monitor> = {
		'player-lineup': Users,
		'player-stats': ChartNoAxesCombined,
		'map-veto': Map,
		'agent-select': Crosshair,
		'in-game': Monitor,
		'post-game': ClipboardList,
		mvp: Award
	};
	const dashboardActive = $derived(page.url.pathname === '/admin');
	const teamsActive = $derived(page.url.pathname === '/admin/teams');
	const playersActive = $derived(page.url.pathname === '/admin/players');
	const resourcesActive = $derived(page.url.pathname === '/admin/resources');
	const tournamentsActive = $derived(page.url.pathname.startsWith('/admin/tournaments/'));
	const tournamentsListActive = $derived(page.url.pathname === '/admin/tournaments');
	const playerCamerasActive = $derived(page.url.pathname === '/admin/player-cameras');
	const sponsorsActive = $derived(page.url.pathname === '/admin/sponsors');
	const stingersActive = $derived(page.url.pathname === '/admin/stingers');

	const navGroups = $derived([
		{
			label: 'Preparation',
			items: [
				{ href: resolve('/admin/teams'), label: 'Teams', active: teamsActive, icon: Users },
				{
					href: resolve('/admin/players'),
					label: 'Players',
					active: playersActive,
					icon: UserRound
				},
				{
					href: resolve('/admin/resources'),
					label: 'Game Resources',
					active: resourcesActive,
					icon: Map
				},
				{
					href: resolve('/admin/tournaments'),
					label: 'Tournaments',
					active: tournamentsActive || tournamentsListActive,
					icon: Trophy
				},
				{
					href: resolve('/admin/player-cameras'),
					label: 'Player Cameras',
					active: playerCamerasActive,
					icon: Aperture
				},
				{
					href: resolve('/admin/sponsors'),
					label: 'Sponsors',
					active: sponsorsActive,
					icon: Megaphone
				},
				{
					href: resolve('/admin/stingers'),
					label: 'Stingers',
					active: stingersActive,
					icon: Film
				}
			]
		},
		{
			label: 'GFX Control',
			items: [
				{
					href: resolve('/admin/graphics'),
					label: 'Global Settings',
					active: page.url.pathname === '/admin/graphics',
					icon: Settings2
				},
				...graphicIds.map((id) => ({
					href: resolve('/admin/graphics/[graphic]', { graphic: id }),
					label: graphicLabels[id],
					active: page.url.pathname === `/admin/graphics/${id}`,
					icon: graphicIcons[id]
				}))
			]
		}
	]);

	const broadcastClient = setContext('broadcast-client', createBroadcastClient());
	let broadcast = $state<ReturnType<typeof broadcastClient.getState> | null>(null);

	let serverTime = $state<number | null>(null);
	let sync = $state({ deferred: false, error: false });
	let flush = $state<() => Promise<void>>(async () => {});

	// Plain forms touched since their last submit; a refresh would overwrite what was typed.
	// ManagementForm keeps its own draft and marks itself `data-managed-form`.
	// shortcut: dirtiness is "touched since last submit", not a value diff; typing then undoing still defers.
	const dirty = new SvelteSet<HTMLFormElement>();
	const canRefresh = () => ![...dirty].some((form) => form.isConnected);
	function touch(event: Event) {
		const form = (event.target as HTMLInputElement).form;
		if (form && !form.hasAttribute('data-managed-form')) dirty.add(form);
	}
	afterNavigate(() => {
		dirty.clear();
		// The new page just loaded fresh data; clear a notice about the page left behind.
		if (sync.deferred) void flush();
	});

	onMount(() => {
		const unsubscribe = broadcastClient.subscribe((state) => (broadcast = state));
		const follower = followRevisions(broadcastClient, {
			refresh: refreshAll,
			canRefresh,
			onState: (state) => (sync = state)
		});
		flush = follower.flush;
		broadcastClient.connect();
		const update = () => {
			serverTime = broadcastClient.getState().clock?.now() ?? null;
		};
		update();
		const timer = setInterval(update, 500);
		return () => {
			clearInterval(timer);
			follower.stop();
			unsubscribe();
			broadcastClient.disconnect();
		};
	});
</script>

<div
	class="flex h-dvh flex-col overflow-clip bg-surface-50-950 text-surface-950-50"
	oninput={touch}
	onchange={touch}
	onsubmit={(event) => dirty.delete(event.target as HTMLFormElement)}
	onreset={(event) => dirty.delete(event.target as HTMLFormElement)}
>
	<a
		class="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:rounded-base focus:preset-filled-primary-500 focus:p-3"
		href="#main-content"
	>
		Skip to content
	</a>
	<AppBar class="shrink-0 border-b border-surface-200-800 preset-filled-surface-100-900">
		<AppBar.Toolbar class="grid-cols-[1fr_auto]">
			<AppBar.Lead class="flex items-center gap-4">
				<img src={beusLogo} alt="FPT Shop x Acer" class="h-8 w-8" />
				<a href={resolve('/admin')} class="flex flex-col">
					<span class="font-bold tracking-wide no-underline">FPT Shop x Acer</span>
					<span class="text-sm">Broadcast Controller - Valorant</span>
				</a>
			</AppBar.Lead>
			<AppBar.Trail>
				{#if serverTime !== null}
					<div class="text-sm font-medium">
						<span>Server Time:</span>
						<time aria-label="Server Time" datetime={new Date(serverTime).toISOString()}>
							{new Date(serverTime).toLocaleString('vi-VN', {
								timeZone: 'Asia/Ho_Chi_Minh',
								weekday: 'long',
								day: 'numeric',
								month: 'long',
								year: 'numeric',
								hour: '2-digit',
								minute: '2-digit',
								second: '2-digit',
								timeZoneName: 'short'
							})}
						</time>
					</div>
				{/if}
			</AppBar.Trail>
		</AppBar.Toolbar>
	</AppBar>
	{#if broadcast?.connection === 'reconnecting' || broadcast?.connection === 'disconnected'}
		<p
			role="alert"
			aria-label="Server connection"
			class="shrink-0 preset-filled-error-500 px-4 py-2 text-sm font-semibold"
		>
			{broadcast.connection === 'reconnecting'
				? 'Server connection lost. Reconnecting… Saves will fail and on-air status may be out of date until it is back.'
				: 'Server connection lost. Reload the page to reconnect.'}
		</p>
	{/if}

	<div class="flex min-h-0 flex-1 flex-col md:flex-row">
		<Navigation
			layout="sidebar"
			role="navigation"
			aria-label="Management"
			class="h-auto w-full shrink-0 border-b border-surface-200-800 preset-filled-surface-50-950 p-0 md:h-full md:w-56 md:overflow-y-auto md:border-r md:border-b-0"
		>
			<Navigation.Content
				class="flex w-full flex-row flex-wrap gap-1 px-3 py-2 md:flex-col md:gap-4 md:py-4"
			>
				<Navigation.Group class="contents md:flex md:w-full md:flex-col">
					<Navigation.Label
						class="mb-1 hidden px-2 text-xs font-semibold tracking-wider text-surface-600-400 uppercase md:block"
					>
						Main
					</Navigation.Label>
					<Navigation.TriggerAnchor
						href={resolve('/admin')}
						aria-current={dashboardActive ? 'page' : undefined}
						class="flex w-auto items-center gap-2 rounded-base px-3 py-2 text-sm font-medium transition-colors md:w-full {dashboardActive
							? 'preset-filled-primary-500'
							: 'text-surface-700-300 hover:preset-tonal-primary'}"
					>
						<LayoutDashboard size={18} aria-hidden="true" /> Dashboard
					</Navigation.TriggerAnchor>
					<Navigation.TriggerAnchor
						href={resolve('/admin/settings')}
						aria-current={page.url.pathname === '/admin/settings' ? 'page' : undefined}
						class="flex items-center gap-2 rounded-base px-3 py-2 text-sm font-medium {page.url
							.pathname === '/admin/settings'
							? 'preset-filled-primary-500'
							: 'hover:preset-tonal-primary'}"
						><Settings2 size={18} aria-hidden="true" /> Settings</Navigation.TriggerAnchor
					>
				</Navigation.Group>
				{#each navGroups as group (group.label)}
					<Navigation.Group class="contents md:flex md:w-full md:flex-col md:gap-1">
						<Navigation.Label
							class="mb-1 hidden px-2 text-xs font-semibold tracking-wider text-surface-600-400 uppercase md:block"
							>{group.label}</Navigation.Label
						>
						{#each group.items as item (item.href)}
							{@const graphicId = graphicIds.find((id) => item.href === `/admin/graphics/${id}`)}
							<Navigation.TriggerAnchor
								href={item.href}
								aria-label={item.label}
								aria-current={item.active ? 'page' : undefined}
								class="flex w-auto items-center gap-2 rounded-base px-3 py-2 text-sm font-medium transition-colors md:w-full {item.active
									? 'preset-filled-primary-500'
									: 'text-surface-700-300 hover:preset-tonal-primary'}"
								><item.icon size={18} aria-hidden="true" />{item.label}{#if graphicId}
									<span
										class="ml-auto inline-block size-2.5 shrink-0 rounded-full {broadcast?.snapshot
											? broadcast.snapshot.controls.visibility[graphicId]
												? 'bg-success-500'
												: 'bg-surface-500'
											: 'bg-warning-500'}"
										role="img"
										aria-label={`${item.label}: ${broadcast?.snapshot ? (broadcast.snapshot.controls.visibility[graphicId] ? 'shown' : 'hidden') : 'unknown'}`}
									></span>
								{/if}</Navigation.TriggerAnchor
							>
						{/each}
					</Navigation.Group>
				{/each}
			</Navigation.Content>
		</Navigation>
		<main id="main-content" class="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
			{#if sync.error}
				<p role="alert" class="mb-4 preset-filled-error-500 px-4 py-2 text-sm font-semibold">
					Could not refresh saved data. Reload before editing.
				</p>
			{:else if sync.deferred}
				<p role="status" class="mb-4 preset-filled-warning-500 px-4 py-2 text-sm font-semibold">
					Another operator saved changes. Save or close your edits to see them, or
					<button type="button" class="underline" onclick={() => void flush()}>Load latest</button>
				</p>
			{/if}
			{@render children()}
		</main>
	</div>
	<Toast.Group {toaster}>
		{#snippet children(toast)}
			<Toast {toast}>
				<Toast.Message>
					<Toast.Title>{toast.title}</Toast.Title>
					<Toast.Description>{toast.description}</Toast.Description>
				</Toast.Message>
				<Toast.CloseTrigger />
			</Toast>
		{/snippet}
	</Toast.Group>
</div>

<style>
	:global(html:has(#main-content)),
	:global(body:has(#main-content)) {
		overflow: hidden;
	}
	main {
		background-image:
			radial-gradient(
				at 0% 25%,
				color-mix(in oklab, var(--color-primary-500) 10%, transparent) 0px,
				transparent 50%
			),
			radial-gradient(
				at 15% 6%,
				color-mix(in oklab, var(--color-tertiary-500) 5%, transparent) 0px,
				transparent 50%
			);
	}
</style>
