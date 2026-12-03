import { describe, it, expect } from 'vitest';
import { getUsTariffRate, isPotentialUsTariffPart, usTariffTooltip } from '../usTariff';

// The "Potential US Tariff" badge must appear exactly when the product's
// `part` label list contains a tariff-sensitive label, with the rate for
// that label. Informational only — no pricing logic imports this module.

describe('getUsTariffRate', () => {
	it('returns the rate for each tariff-sensitive part label', () => {
		expect(getUsTariffRate('Suspension - Springs')).toBe(50);
		expect(getUsTariffRate('Tow Straps & Recovy')).toBe(50);
		expect(getUsTariffRate('Wheel Hardware')).toBe(25);
	});

	it('matches inside a comma-separated label list', () => {
		expect(getUsTariffRate('Suspension - Lift Kits, Suspension - Springs')).toBe(50);
		expect(getUsTariffRate('Wheel Hardware, Exterior - Bumpers')).toBe(25);
	});

	it('returns the highest rate when several labels match', () => {
		expect(getUsTariffRate('Wheel Hardware, Tow Straps & Recovy')).toBe(50);
	});

	it('ignores case and surrounding whitespace', () => {
		expect(getUsTariffRate('  suspension - springs  ')).toBe(50);
		expect(getUsTariffRate('WHEEL HARDWARE')).toBe(25);
	});

	it('returns null for other parts, partial labels, or empty values', () => {
		expect(getUsTariffRate('Suspension - Lift Kits')).toBeNull();
		expect(getUsTariffRate('Springs')).toBeNull();
		expect(getUsTariffRate('Wheel')).toBeNull();
		expect(getUsTariffRate('')).toBeNull();
		expect(getUsTariffRate(null)).toBeNull();
		expect(getUsTariffRate(undefined)).toBeNull();
	});
});

describe('isPotentialUsTariffPart', () => {
	it('is true only for tariff-sensitive labels', () => {
		expect(isPotentialUsTariffPart('Suspension - Springs')).toBe(true);
		expect(isPotentialUsTariffPart('Tow Straps & Recovy')).toBe(true);
		expect(isPotentialUsTariffPart('Wheel Hardware')).toBe(true);
		expect(isPotentialUsTariffPart('Suspension - Lift Kits')).toBe(false);
		expect(isPotentialUsTariffPart(null)).toBe(false);
	});
});

describe('usTariffTooltip', () => {
	it('mentions the rate for the matched part', () => {
		expect(usTariffTooltip(50)).toBe('A 50% tariff may apply if this product is imported from the US.');
		expect(usTariffTooltip(25)).toBe('A 25% tariff may apply if this product is imported from the US.');
	});
});
