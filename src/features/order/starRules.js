import { STAR_EXCLUDED_BRANDS } from '../../constants/orderBrandRules';

const EXCLUDED = new Set(STAR_EXCLUDED_BRANDS);

/**
 * Brand name in a comparable form: lowercase, no "(...)" suffix, punctuation
 * turned into single spaces. "Rough Country (MAP)" -> "rough country".
 * @param {unknown} brand
 * @returns {string}
 */
export const normalizeBrandName = (brand) =>
	String(brand || '')
		.toLowerCase()
		.replace(/\(.*?\)/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

/**
 * Brand of an order line, in the same order the PO ORDERS filter reads it.
 * @param {object|null|undefined} item
 * @returns {string}
 */
export const itemBrand = (item) =>
	item?.product?.brand_name || item?.product?.brand || item?.brand_name || '';

/**
 * True when at least one line of the order is from a brand that never gets
 * the gold star. One line is enough: the star means the whole order is ready
 * to buy.
 * @param {{ items?: Array<object|null> }|null|undefined} order
 * @returns {boolean}
 */
export const hasStarExcludedItem = (order) => {
	const items = Array.isArray(order?.items) ? order.items : [];
	return items.some((item) => EXCLUDED.has(normalizeBrandName(itemBrand(item))));
};
