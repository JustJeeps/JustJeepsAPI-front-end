import { describe, it, expect } from 'vitest';
import { buildCroSkuVariants, attachCrossRefs } from '../crownCrossRef';

// REQ-165 (David, 2026-10-29): searching an Omix part shows its Crown numbers;
// searching the Crown number must show the Omix part too. The back returns
// the parts whose replace_oe matches the typed Crown number; this helper
// labels the Crown row with them. Rugged Ridge also carries replace_oe.

const omix = (sku, replace_oe) => ({ sku, brand_name: 'OMIX-ADA', replace_oe });
const crown = (sku) => ({ sku, brand_name: 'Crown Automotive', replace_oe: null });

describe('buildCroSkuVariants', () => {
	it('builds the four Crown forms in order, trimmed', () => {
		expect(buildCroSkuVariants(' 83502829 ')).toEqual([
			'CRO-83502829',
			'CRO-J83502829',
			'CRO-J083502829',
			'CRO-J0083502829',
		]);
	});

	it('returns nothing for empty values', () => {
		expect(buildCroSkuVariants('')).toEqual([]);
		expect(buildCroSkuVariants(null)).toEqual([]);
		expect(buildCroSkuVariants(undefined)).toEqual([]);
	});
});

describe('attachCrossRefs', () => {
	it('labels the Crown row with the Omix part that replaces it', () => {
		const rows = [crown('CRO-83502829'), omix('OA-18676.37', '83502829')];
		const result = attachCrossRefs(rows);
		expect(result[0].crossRefs).toEqual(['OA-18676.37']);
		expect(result[1]).toBe(rows[1]);
	});

	it('matches every Crown form, ignoring case', () => {
		const rows = [crown('cro-j0052002750'), omix('OA-17701.01', '52002750')];
		expect(attachCrossRefs(rows)[0].crossRefs).toEqual(['OA-17701.01']);
	});

	it('lists every part that points at the same Crown number, without repeats', () => {
		const rows = [
			crown('CRO-5461335'),
			omix('OA-1', '5461335'),
			{ sku: 'RR-2', brand_name: 'Rugged Ridge', replace_oe: '5461335' },
			omix('OA-1', '5461335'),
		];
		expect(attachCrossRefs(rows)[0].crossRefs).toEqual(['OA-1', 'RR-2']);
	});

	it('leaves rows without a cross reference untouched', () => {
		const rows = [crown('CRO-11500662'), omix('OA-9', '999999'), { sku: 'BIL-1' }];
		const result = attachCrossRefs(rows);
		result.forEach((row, index) => expect(row).toBe(rows[index]));
	});

	it('never lists a row as its own cross reference', () => {
		const odd = { sku: 'CRO-1234', replace_oe: '1234' };
		expect(attachCrossRefs([odd])[0]).toBe(odd);
	});

	it('does not mutate the input and handles bad input', () => {
		const rows = [crown('CRO-83502829'), omix('OA-18676.37', '83502829')];
		const snapshot = JSON.parse(JSON.stringify(rows));
		attachCrossRefs(rows);
		expect(rows).toEqual(snapshot);
		expect(attachCrossRefs(null)).toEqual([]);
		expect(attachCrossRefs([null, crown('CRO-1')])).toEqual([null, crown('CRO-1')]);
	});
});
