import { redactDiagnostics } from '../redaction';
import { describe, expect, it } from 'vitest';
import { SaveError } from '../services/save-error';
import { gstackAddress, normalizeConfig, publicConfig } from './config';
describe('gstackAddress', () => {
	it.each([
		['192.168.1.20:57780', 'http://192.168.1.20:57780/'],
		['192.168.1.20', 'http://192.168.1.20:57780/'],
		['192.168.1.20:57781', 'https://192.168.1.20:57781/'],
		['https://192.168.1.20', 'https://192.168.1.20:57781/'],
		['http://192.168.1.20:57780/livenow?x=1#y', 'http://192.168.1.20:57780/'],
		['  gstack-pc.local:57780  ', 'http://gstack-pc.local:57780/'],
		['http://localhost:57780/', 'http://localhost:57780/'],
		['192.168.1.20:57781/', 'https://192.168.1.20:57781/'],
		['192.168.1.20:57781/livenow?x=1', 'https://192.168.1.20:57781/'],
		['[fe80::1]:57780', 'http://[fe80::1]:57780/']
	])('normalizes %s', (input, expected) => expect(gstackAddress(input).href).toBe(expected));
	it.each([
		'',
		'http://user:pass@192.168.1.20:57780',
		'user:pass@192.168.1.20:57780',
		'ftp://192.168.1.20',
		'not a host!!',
		42
	])('rejects %s with a value-free SaveError', (input) => {
		expect(() => gstackAddress(input)).toThrow(SaveError);
		expect(() => gstackAddress(input)).toThrow(/^GStack address:/);
	});
});
it('validates server-only endpoints and never returns submitted credentials', () => {
	const config = normalizeConfig({
		spectraRegion: 'custom',
		spectraHost: 'http://localhost',
		accessKey: 'secret-key',
		groupCode: 'GROUP',
		gstackUrl: 'http://localhost:57780'
	});
	expect(config.spectraSocketUrl).toBe('http://localhost:5200/');
	expect(config.spectraExtrasUrl).toBe('http://localhost:5101/');
	expect(JSON.stringify(publicConfig(config))).not.toContain('secret-key');
	expect(() =>
		normalizeConfig({
			...config,
			spectraRegion: 'custom',
			spectraHost: 'http://user:pass@localhost'
		})
	).toThrow();
	expect(() =>
		normalizeConfig({ ...config, spectraRegion: 'custom', spectraHost: 'file:///etc/passwd' })
	).toThrow();
	expect(() => normalizeConfig({ ...config, groupCode: '' })).toThrow();
	expect(() => normalizeConfig({ ...config, groupCode: 'bad\u0001code' }, false)).toThrow();
});
it('redacts nested key fields, embedded key values, malformed JSON and executable-looking raw messages', () => {
	expect(
		redactDiagnostics(
			{
				accessKey: 'secret-key',
				nested: { token: 'private', name: 'Player', text: 'contains secret-key' }
			},
			['secret-key']
		)
	).toEqual({
		accessKey: '[redacted]',
		nested: { token: '[redacted]', name: 'Player', text: 'contains [redacted]' }
	});
	expect(redactDiagnostics('{"key":"secret-key"', ['secret-key'])).not.toContain('secret-key');
	expect(redactDiagnostics({ auth: { unexpected: 'credential' } }, [])).toEqual({
		auth: '[redacted]'
	});
});
it('redacts URL-encoded credentials, unquoted query values and secret property names', () => {
	const secret = 'example+private&key';
	const visible = JSON.stringify(
		redactDiagnostics(
			{
				url: `GET /getOrgForKey?key=${encodeURIComponent(secret)}`,
				[secret]: 'value',
				other: '/status?token=unknown-token&name=Player'
			},
			[secret]
		)
	);
	expect(visible).not.toContain(secret);
	expect(visible).not.toContain(encodeURIComponent(secret));
	expect(visible).not.toContain('unknown-token');
});
