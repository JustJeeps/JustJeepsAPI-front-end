import { describe, it, expect } from 'vitest';
import { normalizeBrandName, hasStarExcludedItem } from '../starRules';

// REQ-200 (Paula, 2026-12-14): Rough Country orders must not get the gold
// star, so they leave STARRED PO and STARRED READY and show under
// NOT SET NO STAR. The rule is by product brand, the same way the PO ORDERS
// filter reads brands. One Rough Country item is enough: the star means the
// whole order is ready to buy.

const item = (brand_name, extra = {}) => ({ product: { brand_name }, ...extra });
const order = (...items) => ({ items });

describe('normalizeBrandName', () => {
	it('lowercases, drops parentheses and punctuation', () => {
		expect(normalizeBrandName('Rough Country (MAP)')).toBe('rough country');
		expect(normalizeBrandName('ROUGH-COUNTRY')).toBe('rough country');
		expect(normalizeBrandName('  Omix-ADA, Inc. ')).toBe('omix ada inc');
	});

	it('returns an empty string for missing brands', () => {
		expect(normalizeBrandName(undefined)).toBe('');
		expect(normalizeBrandName(null)).toBe('');
	});
});

describe('hasStarExcludedItem', () => {
	it('is true for an order with only Rough Country items', () => {
		expect(hasStarExcludedItem(order(item('Rough Country'), item('Rough Country')))).toBe(true);
	});

	it('is true for a mixed order with one Rough Country item', () => {
		expect(hasStarExcludedItem(order(item('MetalCloak'), item('Rough Country')))).toBe(true);
	});

	it('matches brand spelling variants', () => {
		expect(hasStarExcludedItem(order(item('ROUGH COUNTRY')))).toBe(true);
		expect(hasStarExcludedItem(order(item('Rough Country (MAP)')))).toBe(true);
	});

	it('reads the brand from product.brand, then item.brand_name', () => {
		expect(hasStarExcludedItem(order({ product: { brand: 'Rough Country' } }))).toBe(true);
		expect(hasStarExcludedItem(order({ brand_name: 'Rough Country' }))).toBe(true);
	});

	it('excludes by brand even when another vendor supplies the part', () => {
		const viaMeyer = item('Rough Country', { vendorProduct: { vendor: { name: 'Meyer' } } });
		expect(hasStarExcludedItem(order(viaMeyer))).toBe(true);
	});

	it('is false for orders without Rough Country', () => {
		expect(hasStarExcludedItem(order(item('MetalCloak'), item('American Expedition Vehicles')))).toBe(false);
	});

	it('does not match brands that only contain the words', () => {
		expect(hasStarExcludedItem(order(item('Rough Country Wannabe Co')))).toBe(false);
	});

	it('is false for empty, missing or malformed orders', () => {
		expect(hasStarExcludedItem(order())).toBe(false);
		expect(hasStarExcludedItem({})).toBe(false);
		expect(hasStarExcludedItem(null)).toBe(false);
		expect(hasStarExcludedItem(order(null, { product: null }))).toBe(false);
	});
});
