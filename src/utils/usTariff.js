// "Potential US Tariff" flag shown next to SKUs on the Orders and Items pages.
// Informational only: it must never change pricing or cost calculations.
// Keys are lowercased Magento part labels; values are the tariff rate (%).
export const US_TARIFF_PART_RATES = {
	'suspension - springs': 50,
	'tow straps & recovy': 50,
	'wheel hardware': 25,
};

export const US_TARIFF_BADGE_LABEL = 'Potential US Tariff';

export const usTariffTooltip = (rate) =>
	`A ${rate}% tariff may apply if this product is imported from the US.`;

// The product `part` field arrives as a comma-separated list of Magento part
// labels (e.g. "Suspension - Springs, Suspension - Lift Kits"). Returns the
// highest matching tariff rate, or null when no label is tariff-sensitive.
export const getUsTariffRate = (part) => {
	if (!part) return null;
	const rates = String(part)
		.split(',')
		.map((token) => US_TARIFF_PART_RATES[token.trim().toLowerCase()])
		.filter((rate) => rate !== undefined);
	return rates.length ? Math.max(...rates) : null;
};

export const isPotentialUsTariffPart = (part) => getUsTariffRate(part) !== null;
