// Crown Automotive cross references on the Items screen.
// Omix-ADA and Rugged Ridge products carry the Crown/OE number they replace
// in replace_oe; Crown sells that part as CRO-{n}, CRO-J{n}, CRO-J0{n} or
// CRO-J00{n}. Same four forms as buildCrownVariants in the back
// (lib/productReplacements/omixOeImport.js).

/**
 * The four Crown SKUs a replace_oe value can stand for.
 * @param {unknown} replaceOe
 * @returns {string[]}
 */
export const buildCroSkuVariants = (replaceOe) => {
	const base = (replaceOe ?? '').toString().trim();
	if (!base) return [];
	return [`CRO-${base}`, `CRO-J${base}`, `CRO-J0${base}`, `CRO-J00${base}`];
};

const skuKey = (sku) => String(sku ?? '').trim().toLowerCase();

/**
 * Adds `crossRefs` (SKUs of the parts that replace it) to every row whose SKU
 * is a Crown form of another row's replace_oe (REQ-165). Rows without a cross
 * reference are returned as they are; the input is never changed.
 * @param {Array<object|null>} rows
 * @returns {Array<object|null>}
 */
export const attachCrossRefs = (rows) => {
	if (!Array.isArray(rows)) return [];
	const refsByCrownSku = new Map();
	rows.forEach((row) => {
		if (!row?.replace_oe || !row.sku) return;
		buildCroSkuVariants(row.replace_oe).forEach((variant) => {
			const key = skuKey(variant);
			if (key === skuKey(row.sku)) return;
			const refs = refsByCrownSku.get(key) || [];
			if (!refs.includes(row.sku)) refsByCrownSku.set(key, [...refs, row.sku]);
		});
	});
	return rows.map((row) => {
		const refs = row?.sku ? refsByCrownSku.get(skuKey(row.sku)) : undefined;
		return refs ? { ...row, crossRefs: refs } : row;
	});
};
