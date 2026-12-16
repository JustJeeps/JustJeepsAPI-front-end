// Brands whose orders never get the gold star on the Orders screen, so they
// stay out of STARRED PO and STARRED READY (REQ-200, Paula, 2026-12-14).
// Values are in normalized form: see normalizeBrandName in
// src/features/order/starRules.js.
export const STAR_EXCLUDED_BRANDS = Object.freeze(['rough country']);
