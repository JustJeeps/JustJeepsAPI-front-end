import { describe, it, expect } from 'vitest';
import { normalizeBrandName, hasStarExcludedItem } from '../starRules';

// Brand normalization and exclusion checks used by the order gold-star rule.
// Exclusions are configured in src/constants/orderBrandRules.js.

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
	it('is false for an order with only Rough Country items when no exclusions are configured', () => {
		expect(hasStarExcludedItem(order(item('Rough Country'), item('Rough Country')))).toBe(false);
	});

	it('is false for a mixed order with one Rough Country item when no exclusions are configured', () => {
		expect(hasStarExcludedItem(order(item('MetalCloak'), item('Rough Country')))).toBe(false);
	});

	it('is false for spelling variants when no exclusions are configured', () => {
		expect(hasStarExcludedItem(order(item('ROUGH COUNTRY')))).toBe(false);
		expect(hasStarExcludedItem(order(item('Rough Country (MAP)')))).toBe(false);
	});

	it('reads the brand from product.brand, then item.brand_name', () => {
		expect(hasStarExcludedItem(order({ product: { brand: 'Rough Country' } }))).toBe(false);
		expect(hasStarExcludedItem(order({ brand_name: 'Rough Country' }))).toBe(false);
	});

	it('still ignores vendor source and only checks configured brands', () => {
		const viaMeyer = item('Rough Country', { vendorProduct: { vendor: { name: 'Meyer' } } });
		expect(hasStarExcludedItem(order(viaMeyer))).toBe(false);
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
