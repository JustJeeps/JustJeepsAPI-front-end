import {
  SearchOutlined,
  EditOutlined,
  SaveOutlined,
  GlobalOutlined,
  ShoppingCartOutlined,
  SendOutlined,
  ShopOutlined,
  StarFilled,
} from "@ant-design/icons";
import { useEffect, useState, useRef, useCallback } from "react";
import axios from "axios";
import {
  Space,
  Table,
  Input,
  InputNumber,
  Button,
  Modal,
  Form,
  Tooltip,
  Select,
  Badge,
  Tag,
  Row,
  Col,
  Card,
  Segmented,
  message as antdMessage } from "antd";
import { FilterOutlined, ClearOutlined, ReloadOutlined } from "@ant-design/icons";
import Highlighter from "react-highlight-words";
import { Edit, Trash, Save, Reload } from "../../icons";
import Popup from "./Popup";
import ReplacementIcon from "../replacements/ReplacementIcon";
import NoReplacementIcon from "../replacements/NoReplacementIcon";
import ReplacementLookupDrawer from "../replacements/ReplacementLookupDrawer";
import { fetchReplacementCounts, fetchReplacementsMetaCached } from "../replacements/replacementsApi";
import { extractItemSkus, normalizeSkuInput, replacementBadgeFor } from "../replacements/replacementsUtils";
import OpenOrdersFlag from "./OpenOrdersFlag";
import StatusDivergenceFlag from "./StatusDivergenceFlag";
import ReturningCustomerFlag from "./ReturningCustomerFlag";
import UsTariffBadge from "../../components/UsTariffBadge";
import { DEFAULT_ORDER_FILTERS, customerSearchFilters } from "./orderFilters";
import TableTop from "../tabletop/TableTop";
import "./order.scss";
import { ExclamationCircleOutlined } from "@ant-design/icons";
import {
  QuestionCircleOutlined,
  IssuesCloseOutlined,
  CheckCircleOutlined,
  StopOutlined
} from "@ant-design/icons";
import { useAuth } from "../../context/AuthContext";
import { USD_TO_CAD_RATE } from '../../constants/exchangeRate';
import { normalizeBrandName, hasStarExcludedItem } from './starRules';


const OrderTable = () => {
  const { user, authEnabled } = useAuth();
  const [orders, setOrders] = useState([]);
  const [originalOrders, setOriginalOrders] = useState([]);
  const [sortedInfo, setSortedInfo] = useState({});
  const [loading, setLoading] = useState(false);
  const [seedingType, setSeedingType] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [searchedColumn, setSearchedColumn] = useState("");
  const searchInput = useRef(null);
  const [editingRow, setEditingRow] = useState(null);
  const [form] = Form.useForm();
  const [open, setOpen] = useState(false);
  // Product replacements (docs: PRODUCT-REPLACEMENTS.md in the backend).
  // counts: { [sku]: { replacements, noReplacement } }, filled when an order is
  // expanded; `replacements` counts the parts linked to the SKU on either side
  // of the registered pairs. The icon next to the magnifier only shows for
  // SKUs present here.
  const [replacementCounts, setReplacementCounts] = useState({});
  const [replacementLookupSku, setReplacementLookupSku] = useState(null);
  // Rollout gate (REPLACEMENTS_ALLOWED_USERS): outside it nothing of the
  // feature renders or is requested (the API would answer 409).
  const [replacementsEnabled, setReplacementsEnabled] = useState(false);
  useEffect(() => {
    if (!authEnabled || !user) {
      setReplacementsEnabled(false);
      return undefined;
    }
    let cancelled = false;
    fetchReplacementsMetaCached((user?.username || user?.name || "").toLowerCase())
      .then((meta) => { if (!cancelled) setReplacementsEnabled(Boolean(meta?.enabled)); })
      .catch(() => { if (!cancelled) setReplacementsEnabled(false); });
    return () => { cancelled = true; };
  }, [authEnabled, user]);
  // Replacement badges for an order's items, fetched when the row is expanded.
  // Known and in-flight SKUs live in a ref (a setState updater must stay pure:
  // StrictMode runs it twice). A failure never breaks the expansion; it is
  // reported once so a missing icon is not read as "no replacement", and the
  // SKUs stay retryable on the next expand.
  const replacementSkusSeen = useRef(new Set());
  const loadReplacementCounts = useCallback((record) => {
    const itemSkus = extractItemSkus(record).filter((sku) => !replacementSkusSeen.current.has(sku));
    if (!itemSkus.length) return;
    itemSkus.forEach((sku) => replacementSkusSeen.current.add(sku));
    fetchReplacementCounts(itemSkus)
      .then((counts) => {
        setReplacementCounts((prev) => {
          const next = { ...prev };
          for (const sku of itemSkus) next[sku] = counts[sku] || { replacements: 0, noReplacement: null };
          return next;
        });
      })
      .catch((error) => {
        itemSkus.forEach((sku) => replacementSkusSeen.current.delete(sku));
        console.error("Failed to load replacement counts", error);
        antdMessage.warning("Replacement info unavailable for this order. Expand it again to retry.", 4);
      });
  }, []);
  // Refresh / filter change: forget what was fetched (a pair registered
  // meanwhile must show up) and re-fetch the rows that are still expanded, so
  // their badges never blink out. The counts already on screen stay until the
  // new ones arrive.
  const expandedRowKeysRef = useRef([]);
  const refreshReplacementCounts = useCallback((ordersData) => {
    replacementSkusSeen.current = new Set();
    if (!replacementsEnabled) return;
    (Array.isArray(ordersData) ? ordersData : [])
      .filter((order) => expandedRowKeysRef.current.includes(getOrderRowKey(order)))
      .forEach((order) => loadReplacementCounts(order));
  }, [loadReplacementCounts, replacementsEnabled]);
  const [placement, setPlacement] = useState("top");
  const [currentSku, setCurrentSku] = useState(null);
  const [currentOrderProductID, setCurrentOrderProductID] = useState(null);
  const [currentOrderProductPrice, setCurrentOrderProductPrice] =
    useState(null);
  const [currentOrderIncrementId, setCurrentOrderIncrementId] = useState(null);
  // Simulated extra charge for margin simulation
  const [simulatedExtraCharge, setSimulatedExtraCharge] = useState(0);
  const { Option } = Select;
  const [selectedOrder, setSelectedOrder] = useState(null);

  // State to manage the current order's currency
  const [currentCurrency, setCurrentCurrency] = useState(null);
  const [showNotSetOnly, setShowNotSetOnly] = useState(false);
  const [showPmOnly, setShowPmOnly] = useState(false);

  // Pagination state for server-side pagination
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 250,
    total: 0,
  });

  // Filter states
  const [filters, setFilters] = useState({ ...DEFAULT_ORDER_FILTERS });

  // Vendors list for dropdown
  const [vendors, setVendors] = useState([]);

  // Metrics state (independent of pagination)
  const [metrics, setMetrics] = useState({
    notSetCount: 0,
    staleNotSetCount: 0,
    todayCount: 0,
    yesterdayCount: 0,
    last7DaysCount: 0,
    todaySalesTotal: null,
    yesterdaySalesTotal: null,
    last7DaysSalesTotal: null,
    pmNotSetCount: 0,
    kdNotSetCount: 0,
    gwCount: 0,
    totalCount: 0,
  });
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [orderShippingCosts, setOrderShippingCosts] = useState({});
  const [unitCostEdits, setUnitCostEdits] = useState({});
  const [unitCostSupplierEdits, setUnitCostSupplierEdits] = useState({});
  const [savingUnitCost, setSavingUnitCost] = useState({});
  const [updatingSkuStatusBySku, setUpdatingSkuStatusBySku] = useState({});
  const [cancellingOrders, setCancellingOrders] = useState({});
  const [initializingPoOrders, setInitializingPoOrders] = useState({});
  const [textFromDrawer, setTextFromDrawer] = useState("");
  const [expandedRowKeys, setExpandedRowKeys] = useState([]);
  useEffect(() => {
    expandedRowKeysRef.current = expandedRowKeys;
  }, [expandedRowKeys]);
  const seedPollRef = useRef(null);
  const [seedProgress, setSeedProgress] = useState(null); // { processed, total | null }
  const lastQueryRef = useRef({ page: 1, pageSize: 250, filters: null });
  const isSeeding = seedingType !== null;




  const API_URL = import.meta.env.VITE_API_URL || "";
  const SKU_STATUS_ALLOWED_USERS = new Set(["admin", "jerry", "tess", "jacob", "david", "rafael", "ricardo", "paula"]);
  const ORDER_CANCEL_EXECUTE_ALLOWED_USERS = new Set(["tess", "jerry", "jacob", "paula", "karoline"]);
  const ORDER_CANCEL_DRY_RUN_ALLOWED_USERS = new Set(["tess"]);
  const ORDER_PO_INIT_ALLOWED_USERS = new Set(["admin", "tess", "jerry", "jacob", "paula", "karoline"]);
  // Dollar value of daily sales: visible to these users only. The backend
  // enforces the same allowlist and omits the totals for everyone else.
  const SALES_TOTALS_ALLOWED_USERS = new Set(["tess", "jerry", "jacob"]);
  const normalizedUsername = (user?.username || user?.name || "").toLowerCase();
  const canEditSkuStatus = authEnabled && SKU_STATUS_ALLOWED_USERS.has(normalizedUsername);
  const canRunOrderCancelWorkflow = authEnabled && ORDER_CANCEL_EXECUTE_ALLOWED_USERS.has(normalizedUsername);
  const canRunOrderCancelDryRun = authEnabled && ORDER_CANCEL_DRY_RUN_ALLOWED_USERS.has(normalizedUsername);
  const canInitializePoNumber = authEnabled && ORDER_PO_INIT_ALLOWED_USERS.has(normalizedUsername);
  const canViewSalesTotals = authEnabled && SALES_TOTALS_ALLOWED_USERS.has(normalizedUsername);
  const isPoInitializationTemporarilyDisabled = true;

  const getOrderRowKey = (record) => record.entity_id || record.id || record.key;

  // const BACKEND_URL = "https://jj-api-backend.herokuapp.com";
  
    // const BACKEND_URL = "  https://fbc3-2607-fea8-58df-feb0-242d-ae03-2e-322c.ngrok-free.app";

  // const BACKEND_URL = "http://localhost:8080";

  console.log("🌍 API_URL from env:", API_URL);

  // cache so we don't re-hit the server for the same SKU
const brandCacheRef = useRef({});

const getBrandForSku = async (sku) => {
  if (!sku) return "";
  if (brandCacheRef.current[sku]) return brandCacheRef.current[sku];
  try {
    const { data } = await axios.get(`${API_URL}/api/products/${encodeURIComponent(sku)}/brand`);
    const brand = data?.brand || "";
    brandCacheRef.current[sku] = brand;
    return brand;
  } catch {
    return "";
  }
};

// Pull weight from wherever your backend puts it (adjust the fallbacks if needed)
const getWeight = (item) => {
  const raw =
    item?.product?.weight ??          // typical
    item?.product?.weight_lbs ??      // if you named it like this
    item?.weight ??                   // fallback if item has it at top level
    null;

  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : null;
};

const parseMoney = (value) => {
  const numericValue = parseFloat(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};

const formatOrderDateTime = (value) => {
  if (!value) return { datePart: "", timePart: "" };

  const rawValue = String(value).trim();
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(rawValue);
  const normalizedValue = hasTimezone ? rawValue : `${rawValue.replace(" ", "T")}Z`;
  const date = new Date(normalizedValue);

  if (Number.isNaN(date.getTime())) {
    return { datePart: rawValue, timePart: "" };
  }

  const localTime = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

  const [datePart, timePart = ""] = localTime.split(", ");
  return { datePart, timePart };
};

const getOrderSubtotalValue = (order) => {
  const directSubtotal = parseFloat(order?.subtotal);
  if (Number.isFinite(directSubtotal)) return directSubtotal;

  const itemsSubtotal = (order?.items || []).reduce((acc, item) => {
    const basePrice = parseMoney(item?.base_price);
    const quantity = parseMoney(item?.qty_ordered);
    return acc + basePrice * quantity;
  }, 0);

  return itemsSubtotal > 0 ? itemsSubtotal : null;
};

const getItemSemanticKey = (item) => {
  if (!item) return "";

  // Prefer upstream commerce identifiers when present.
  if (item?.item_id) return `item:${item.item_id}`;
  if (item?.quote_item_id) return `quote:${item.quote_item_id}`;

  // Fallback: semantic fingerprint that ignores local DB id.
  return [
    item?.order_id || "",
    item?.product_id || "",
    item?.sku || "",
    item?.name || "",
    parseMoney(item?.qty_ordered).toFixed(4),
    parseMoney(item?.base_price).toFixed(4),
    parseMoney(item?.price).toFixed(4),
    parseMoney(item?.price_incl_tax).toFixed(4),
  ].join("|");
};

const dedupeOrderItems = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return order;

  const seen = new Set();
  const dedupedItems = [];

  items.forEach((item) => {
    const stableKey = getItemSemanticKey(item);

    if (seen.has(stableKey)) {
      return;
    }

    seen.add(stableKey);
    dedupedItems.push(item);
  });

  if (dedupedItems.length === items.length) return order;

  console.warn(
    `Deduped ${items.length - dedupedItems.length} duplicate item(s) for order ${order?.increment_id || order?.entity_id || "unknown"}`
  );

  return {
    ...order,
    items: dedupedItems,
  };
};

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

const getUnitCost = (item) => {
  if (hasOwn(unitCostEdits, item?.id)) {
    return parseMoney(unitCostEdits[item.id]);
  }

  const fromSelectedSupplier = parseMoney(item?.selected_supplier_cost);
  if (fromSelectedSupplier > 0) return fromSelectedSupplier;

  const fromVendorProduct = parseMoney(item?.vendorProduct?.vendor_cost);
  if (fromVendorProduct > 0) return fromVendorProduct;

  const fromProduct = parseMoney(item?.product?.cost);
  return fromProduct;
};

const isAvailableInventory = (vendorProduct) => {
  if (!vendorProduct) return false;
  const vendorName = vendorProduct.vendor?.name?.toLowerCase?.() || "";
  if (vendorName.includes("metalcloak") || vendorName.includes("aev") || vendorName.includes("key parts") || vendorName.includes("keyparts")) {
    return true;
  }
  if (vendorProduct.vendor_inventory > 0) return true;
  const inventoryString = vendorProduct.vendor_inventory_string?.toLowerCase?.() || "";
  if (!inventoryString) return false;
  if (inventoryString.includes("out")) return false;
  if (inventoryString.includes("cad stock: 0 / us stock: 0")) return false;
  return true;
};

const getBestAvailableVendor = (item, currency) => {
  const vendorList = Array.isArray(item?.vendorProducts)
    ? item.vendorProducts
    : item?.vendorProduct
      ? [item.vendorProduct]
      : Array.isArray(item?.product?.vendorProducts)
        ? item.product.vendorProducts
        : [];
  const available = vendorList.filter(isAvailableInventory);
  if (!available.length) return null;

  const sellPrice = parseMoney(item?.price ?? item?.base_price);
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) return null;

  let best = null;
  let bestMargin = -Infinity;

  available.forEach((vp) => {
    const rawCost = parseMoney(vp?.vendor_cost);
    if (!Number.isFinite(rawCost) || rawCost <= 0) return;
    const adjustedCost = currency === "USD" ? rawCost / USD_TO_CAD_RATE : rawCost;
    const margin = ((sellPrice - adjustedCost) / adjustedCost) * 100;
    if (margin > bestMargin) {
      bestMargin = margin;
      best = { vendorProduct: vp, margin };
    }
  });

  return best;
};

const isWinningItem = (item, currency, minMargin = 18) => {
  const best = getBestAvailableVendor(item, currency);
  return Boolean(best && best.margin >= minMargin);
};

const isWinningOrder = (order, minMargin = 18) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return false;
  const currency = order?.order_currency_code || "CAD";
  return items.every((item) => isWinningItem(item, currency, minMargin));
};

// Gold star: winning order that has no item from a star-excluded brand
// (Rough Country, REQ-200). Drives STARRED PO, STARRED READY, NOT SET NO STAR
// and the star icon in the PO column, so all four stay in agreement.
const isStarredOrder = (order) => !hasStarExcludedItem(order) && isWinningOrder(order, 18);

const ANTHONY_STOCK_CHECK_SEARCHABLE_SKUS = new Set([
  "0482-710",
  "0485-138",
  "0485-136",
  "0485-219",
  "0485-220",
  "0485-222",
  "0485-221",
  "0485-319",
  "0485-320",
  "0487-221",
  "0487-222",
  "11132.03",
  "11151.12",
  "11209.04",
  "11218.04",
  "11229.05",
  "11251.02",
  "11251.04",
  "11303.01",
  "11352.11",
  "11546.51",
  "11586.09",
  "11609.25",
  "11609.28",
  "11650",
  "11810.05",
  "11811.35",
  "11812.04",
  "11814.03",
  "12012.24",
  "12025.23",
  "12029.01",
  "12029.28",
  "12029.32",
  "12029.40",
  "12031.02",
  "12215.07",
  "12301.02",
  "12302.05",
  "12304.02",
  "12401.01",
  "12401.25",
  "12403.01",
  "12404.01",
  "12405.32",
  "12420.03",
  "16512.55",
  "16521.07",
  "16521.15",
  "16521.22",
  "16580.66",
  "16710.04",
  "16714.01",
  "16714.09",
  "16715.22",
  "16723.03",
  "16728.02",
  "16732.01",
  "16732.50",
  "16734.03",
  "16736.03",
  "16751.07",
  "16751.12",
  "16751.13",
  "16751.14",
  "16753.01",
  "16753.02",
  "16919.02",
  "17104.80",
  "17107.01",
  "17117.01",
  "17208.03",
  "17234.12",
  "17235.01",
  "17238.04",
  "17258.01",
  "17408.06",
  "17408.10",
  "17409.01",
  "17410.01",
  "17422.01",
  "17440.01",
  "17440.02",
  "17447.24",
  "17451.14",
  "17458.01",
  "17473.26",
  "17625.01",
  "17718.03",
  "17741.03",
  "17903.04",
  "18018.01",
  "18026.03",
  "18029.01",
  "18030.02",
  "18041.02",
  "18042.02",
  "18270.05",
  "18271.02",
  "18271.19",
  "18272.04",
  "18603.54",
  "18670.35",
  "18760.27",
  "18880.15",
  "18885.03",
  "18885.08",
  "18885.32",
  "18885.33",
  "18885.30",
  "13202.05",
  "13318.02",
  "13318.05",
  "15104.42",
  "15305.51",
  "19710.03",
  "19712.01",
  "19712.10",
  "4470365",
  "391122901",
  "391123401",
  "1-1001BL",
  "99STUD5",
]);

const normalizeSearchableSku = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();

const extractSearchableFromSku = (sku) => {
  const raw = String(sku || "").trim();
  if (!raw) return "";
  const matched = raw.match(/(\d{4}-\d{3})$/);
  if (matched) return matched[1];
  const parts = raw.split("-");
  return parts.length > 1 ? parts[parts.length - 1] : "";
};

const shouldTagAnthonyStockCheck = (item) => {
  const candidates = [
    item?.product?.searchable_sku,
    item?.searchable_sku,
    extractSearchableFromSku(item?.sku),
  ];

  return candidates.some((value) =>
    ANTHONY_STOCK_CHECK_SEARCHABLE_SKUS.has(normalizeSearchableSku(value))
  );
};

const JACOB_STOCK_CHECK_SKUS = new Set(["BST-5173217", "BST-5492371"]);

const shouldTagJacobStockCheck = (item) => {
  const sku = String(item?.sku || "")
    .trim()
    .toUpperCase();
  return JACOB_STOCK_CHECK_SKUS.has(sku);
};

const shouldTagBedrugHuskyCheck = (item) => {
  const normalizedBrand = normalizeBrandName(
    item?.product?.brand_name || item?.brand_name || ""
  );

  if (
    normalizedBrand === "bedrug" ||
    normalizedBrand === "bed rug" ||
    normalizedBrand === "avs"
  ) {
    return true;
  }

  const sku = String(item?.sku || "")
    .trim()
    .toUpperCase();
  return sku.startsWith("BED-") || sku.startsWith("AVS-");
};

const HUSKY_ABSORPTION_REMINDER = "Husky absorbed Bedrug and AVS; check Husky SKU pricing.";

const isAllowedPoBrand = (brand) => {
  const normalized = normalizeBrandName(brand);
  if (!normalized) return false;

  const aliases = {
    // "rough country": "rough country",
    "american expedition vehicles": "american expedition vehicles",
    aev: "american expedition vehicles",
    keyparts: "keyparts",
    "key parts": "keyparts",
    "omix ada": "omix ada",
    "omix ada inc": "omix ada",
    "omix-ada": "omix ada",
    metalcloak: "metalcloak",
    "metal cloak": "metalcloak",
  };

  const canonical = aliases[normalized] || normalized;
  const allowed = new Set([
    // "rough country",
    "american expedition vehicles",
    "keyparts",
    "metalcloak",
  ]);

  return allowed.has(canonical);
};

const isPoOrder = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return false;

  return items.every((item) => {
    const brand =
      item?.product?.brand_name ||
      item?.product?.brand ||
      item?.brand_name ||
      "";
    return isAllowedPoBrand(brand);
  });
};

const hasFraudWarning = (order) => {
  const score = parseFloat(order?.weltpixel_fraud_score);
  const grandTotal = parseFloat(order?.grand_total);
  const paymentSource = order?.payment_method || order?.method_title || "";
  const isPayPal = /paypal/i.test(paymentSource);
  const isHighFraud = !isPayPal && !isNaN(score) && score > 5;
  const isQuebecHighValue = order?.region?.toLowerCase?.() === "quebec" && !isNaN(grandTotal) && grandTotal > 300;
  const isRecentEmail = isEmailFirstSeenLessThanOneYear(order?.email_first_seen);
  const hasAddressMismatch = hasShippingBillingAddressMismatch(order);
  return isRecentEmail || hasAddressMismatch || (!isPayPal && (isHighFraud || isQuebecHighValue));
};

const getManualRefundRoutingWarning = (order) => {
  const paymentSource = order?.payment_method || order?.method_title || "";
  if (/paypal/i.test(paymentSource)) return { paymentLabel: "PayPal" };
  if (/affirm/i.test(paymentSource)) return { paymentLabel: "Affirm" };
  if (/email\s*money\s*transfer|e-?transfer|\bemt\b/i.test(paymentSource)) {
    return { paymentLabel: "Email Money Transfer" };
  }
  return null;
};

const isEmailFirstSeenLessThanOneYear = (emailFirstSeen) => {
  if (!emailFirstSeen) return false;
  const firstSeenDate = new Date(emailFirstSeen);
  if (Number.isNaN(firstSeenDate.getTime())) return false;

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  return firstSeenDate > oneYearAgo;
};

const hasRegionWarning = (order) => {
  const flaggedRegions = [
    "New Brunswick", "Nova Scotia", "Prince Edward Island",
    "Newfoundland & Labrador", "Newfoundland", "Labrador",
    "Yukon", "Northwest Territories", "Nunavut",
    "Newfoundland and Labrador", "Yukon Territory"
  ];
  return flaggedRegions.includes(order?.region);
};

const normalizeAddressValue = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const normalizePostalCode = (value) =>
  normalizeAddressValue(value).replace(/\s+/g, "");

const hasShippingBillingAddressMismatch = (order) => {
  const billingStreet = normalizeAddressValue(order?.billing_street);
  const shippingStreet = normalizeAddressValue(
    [order?.shipping_street1, order?.shipping_street2, order?.shipping_street3]
      .filter(Boolean)
      .join(" ")
  );
  const billingCity = normalizeAddressValue(order?.billing_city);
  const billingRegion = normalizeAddressValue(order?.billing_region);
  const billingPostcode = normalizePostalCode(order?.billing_postcode);
  const billingCountry = normalizeAddressValue(order?.billing_country_id);
  const shippingCity = normalizeAddressValue(order?.shipping_city);
  const shippingRegion = normalizeAddressValue(order?.shipping_region);
  const shippingPostcode = normalizePostalCode(order?.shipping_postcode);
  const shippingCountry = normalizeAddressValue(order?.shipping_country_id);

  const comparablePairs = [
    [billingStreet, shippingStreet],
    [billingCity, shippingCity],
    [billingRegion, shippingRegion],
    [billingPostcode, shippingPostcode],
    [billingCountry, shippingCountry],
  ].filter(([billingValue, shippingValue]) => billingValue && shippingValue);

  return comparablePairs.some(([billingValue, shippingValue]) => billingValue !== shippingValue);
};


 // map vendor "labels" you use on orders → their email (edit as needed)
const vendorEmailMap = {
  keystone: "purchasing@keystone.com",
  meyer: "orders@meyerdistributing.com",
  omix: "orders@omix-ada.com",
  quadratec: "purchasing@quadratec.com",
};

const DEFAULT_PURCHASING_EMAIL = "purchasing@justjeeps.com";


// "QTC-92806-9022" -> "92806-9022"
// "KEN-30477"      -> "30477"
const formatSkuForEmail = (sku) => {
  if (!sku) return "";
  const s = String(sku).trim();
  const i = s.indexOf("-");
  return i >= 0 ? s.slice(i + 1) : s;
};


 // Pretty country label from 2-letter code
const countryLabel = (code) => {
  const map = { CA: "Canada", US: "United States" };
  return map[code?.toUpperCase?.()] || code || "";
};

// Builds the ship-to block from your new inline shipping_* columns
const buildShipToBlock = (order) => {
  const fullName =
    [order?.shipping_firstname, order?.shipping_lastname]
      .filter(Boolean)
      .join(" ")
    || [order?.customer_firstname, order?.customer_lastname]
      .filter(Boolean)
      .join(" ")
    || "Customer";

  const lines = [
    fullName,
    order?.shipping_company,                 // 👈 added company here
    order?.shipping_street1,
    order?.shipping_street2,
    order?.shipping_street3,
    [order?.shipping_city || order?.city, order?.shipping_region || order?.region, order?.shipping_postcode]
      .filter(Boolean)
      .join(", "),
    countryLabel(order?.shipping_country_id) || "Canada",
    order?.shipping_telephone ? `T: ${order.shipping_telephone}` : null,
  ].filter(Boolean);

  return lines.join("\n");
};

// Subject unchanged
const buildEmailSubject = (order) =>
  `Order ${order?.increment_id || ""} `;

// Underline text in plain text emails using Unicode combining low line
const underline = (s) => s.split("").map(ch => ch + "\u0332").join("");

// One product line: "qty x BRAND 92806-9022"
const buildItemLine = (item, brand = "") => {
  const qty = Number(item?.qty_ordered ?? 1);
  const formattedSku = formatSkuForEmail(item?.sku);
  return `${qty} x ${brand ? brand + " " : ""}${formattedSku}`;
};



// Then in your body builder:
const buildEmailBody = (order, item, brand = "") => {
  const qty   = Number(item?.qty_ordered ?? 1);
  const sku   = formatSkuForEmail(item?.sku);
  const line  = `${qty} x ${brand ? brand + " " : ""}${sku}`;

  return (
`Could you please confirm the following for the item(s) below:

${line}

Please provide:

ETA:
Unit cost:
Shipping cost:

Ship to:
${buildShipToBlock(order)}

Thank you,

`
  );
};

// DS template (with Ship to:)
const buildBody_DS = (order, item, brand = "") => {
  const line = buildItemLine(item, brand);
  return (
`Could you please confirm the following for the item(s) below:

${line}

Please provide:

ETA:
Unit cost:
Shipping cost:

Ship to:
${buildShipToBlock(order)}

Thank you,

`
  );
};

// Ship-to-Store template (short & simple, no address)
const buildBody_Store = (item, brand = "") => {
  const line = buildItemLine(item, brand);
  return (
`Could you please confirm the ETA and unit cost for the item below?

${line}

Thank you,

`
  );
};



// Simple brand inference from item name if DB brand is missing
const STOP = new Set(["for","fits","with","without","and","&","the","a","an"]);
const inferBrandFromName = (name) => {
  if (!name) return "";
  const t = name.trim().split(/\s+/);
  // special case
  if (/^dv8$/i.test(t[0]) && t[1]?.toLowerCase()==="off" && t[2]?.toLowerCase()==="road")
    return "DV8 Off Road";
  const out = [];
  for (const raw of t) {
    const w = raw.replace(/[^\w]/g, "");
    if (!w) break;
    if (/\d/.test(w)) break;
    if (STOP.has(w.toLowerCase())) break;
    out.push(w);
    if (out.length === 2) break;
  }
  return out.join(" ");
};

// Prefer DB brand; otherwise infer from item name
const getBrandSync = (item) =>
  (item?.product?.brand_name && item.product.brand_name.trim()) ||
  inferBrandFromName(item?.name) || "";



// All item lines for an order (uses brand per item)
const buildAllItemLines = (order) =>
  (order?.items || []).map(it => buildItemLine(it, getBrandSync(it))).join("\n");

// DS template (all items, includes Ship to)
const buildBodyAll_DS = (order) => (
`Could you please confirm the following for the item(s) below:

${buildAllItemLines(order)}

Please provide:

ETA:
Unit cost:
Shipping cost:

Ship to:
${buildShipToBlock(order)}

Thank you,

`
);

// Ship-to-Store template (all items, short)
const buildBodyAll_Store = (order) => (
`Could you please confirm the ETA and unit cost for the item(s) below?

${buildAllItemLines(order)}

Thank you,

`
);

const buildBinCheckProductLines = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return "—";

  return items
    .map((item) => {
      const sku = item?.sku || "—";
      const name = item?.name || item?.product?.name || "—";
      return `${sku}: ${name}`;
    })
    .join("\n");
};

const buildBinCheckBody = (order) => {
  const fraudScore = order?.weltpixel_fraud_score ?? "—";
  const subtotalValue = getOrderSubtotalValue(order);
  const orderTotal = subtotalValue === null ? "—" : `$${subtotalValue.toFixed(2)}`;
  const region = order?.region || "—";
  const customerName = [order?.customer_firstname, order?.customer_lastname]
    .filter(Boolean)
    .join(" ") || "—";
  const customerEmail = order?.customer_email || "—";
  const customerPhone =
    order?.shipping_telephone ||
    order?.telephone ||
    order?.billing_telephone ||
    "—";
  const products = buildBinCheckProductLines(order);

  return (
`Hi Aaron,

Could you please confirm whether you'd like me to run a BIN check on this order, or should I go ahead and proceed?

FRAUD SCORE: ${fraudScore}
ORDER TOTAL: ${orderTotal}
REGION: ${region}
CUSTOMER: ${customerName}
EMAIL: ${customerEmail}
PHONE: ${customerPhone}

PRODUCTS:
${products}

Thank you!

`

  );
};

const buildShippingQuoteItems = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return "—";

  return items
    .map((item) => {
      const qty = Number(item?.qty_ordered ?? 1);
      const sku = item?.sku || "—";
      return `${qty} x ${sku}`;
    })
    .join("\n");
};

const buildShippingQuoteBody = (order) => {
  const items = buildShippingQuoteItems(order);
  const shipTo = buildShipToBlock(order);
  const email = order?.customer_email || "—";

  return (
`Hi Anthony,

Could you please provide the shipping cost for:
${items}

Ship to:

${shipTo}
Email: ${email}

Thank you!

`
  );
};




  // Load metrics (independent of pagination)
  const loadMetrics = useCallback(async (options = {}) => {
    const { silent = false } = options;
    if (!silent) {
      setMetricsLoading(true);
    }
    try {
      const response = await axios.get(`${API_URL}/api/orders/metrics`);
      setMetrics(response.data);
    } catch (error) {
      console.error("Failed to fetch metrics:", error);
      // Fallback: calculate metrics from current page data (not ideal but better than 0)
      // This will only be used if the metrics endpoint is not available
    } finally {
      if (!silent) {
        setMetricsLoading(false);
      }
    }
  }, []);

  // Last successful orders delta sync (cron or button)
  const loadSyncState = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/api/orders/sync-state`);
      setLastSyncedAt(response.data?.lastSyncedAt || null);
    } catch (error) {
      console.error("Failed to fetch orders sync state:", error);
    }
  }, []);

  // Load vendors list for dropdown
  const loadVendors = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/api/vendors`);
      setVendors(response.data);
    } catch (error) {
      console.error("Failed to fetch vendors:", error);
    }
  }, []);

  //initial loading data main table
  useEffect(() => {
    loadData(1, pagination.pageSize, filters);
    loadMetrics();
    loadVendors();
  }, []);

  // Keep the "last sync" indicator fresh (the delta cron runs server-side)
  useEffect(() => {
    loadSyncState();
    const syncStateInterval = setInterval(loadSyncState, 60 * 1000);
    return () => clearInterval(syncStateInterval);
  }, [loadSyncState]);

  // Reload when filters change
  useEffect(() => {
    loadData(1, pagination.pageSize, filters);
  }, [filters]);

  useEffect(() => {
    return () => {
      if (seedPollRef.current) {
        clearTimeout(seedPollRef.current);
        seedPollRef.current = null;
      }
    };
  }, []);

  //load all data with pagination and filters
  const loadData = useCallback(async (page = 1, pageSize = 25, currentFilters = filters, options = {}) => {
    const { silent = false } = options;
    lastQueryRef.current = { page, pageSize, filters: currentFilters };
    if (!silent) {
      setLoading(true);
    }
    try {
      const params = {
        page,
        limit: pageSize,
        ...(currentFilters.filterMode && { filterMode: currentFilters.filterMode }),
        ...(currentFilters.poStatus && { poStatus: currentFilters.poStatus }),
        ...(currentFilters.region && { region: currentFilters.region }),
        ...(currentFilters.vendor && { vendor: currentFilters.vendor }),
        ...(currentFilters.dateFilter && { dateFilter: currentFilters.dateFilter }),
        ...(currentFilters.search && { search: currentFilters.search }),
        ...(currentFilters.exclude && { exclude: currentFilters.exclude }),
      };

      const response = await axios.get(`${API_URL}/api/orders`, { params });

      // All filtering is now server-side
      let ordersData = response.data.data || response.data;
      ordersData = Array.isArray(ordersData)
        ? ordersData.map((order) => dedupeOrderItems(order))
        : [];
      const paginationData = response.data.pagination;

      if (currentFilters.starStatus === 'starred') {
        ordersData = ordersData.filter((order) => {
          const po = (order?.custom_po_number || '').trim().toLowerCase();
          const isNotSet = po === 'not set';
          return isNotSet && isStarredOrder(order);
        });
      } else if (currentFilters.starStatus === 'starred_ready') {
        ordersData = ordersData.filter((order) => {
          const po = (order?.custom_po_number || '').trim().toLowerCase();
          const isNotSet = po === 'not set';
          const hasStar = po.includes('not set') && isStarredOrder(order);
          return isNotSet && hasStar && !hasFraudWarning(order) && !hasRegionWarning(order);
        });
      } else if (currentFilters.starStatus === 'not_set_no_star') {
        ordersData = ordersData.filter((order) => {
          const po = (order?.custom_po_number || '').trim().toLowerCase();
          const isNotSet = po === 'not set';
          return isNotSet && !isStarredOrder(order);
        });
      } else if (currentFilters.starStatus === 'po_orders') {
        ordersData = ordersData.filter((order) => {
          const po = (order?.custom_po_number || '').trim().toLowerCase();
          const isNotSet = po === 'not set';
          return isNotSet && isPoOrder(order);
        });
      }

      setOriginalOrders(ordersData);
      setOrders(ordersData);
      if (!silent) refreshReplacementCounts(ordersData);
      if (ordersData && ordersData.length) {
        console.log('First order from API:', ordersData[0]);
      } else {
        console.log('No orders returned from API');
      }

      if (paginationData) {
        setPagination({
          current: paginationData.page,
          pageSize: paginationData.limit,
          total:
            currentFilters.starStatus === 'starred' ||
            currentFilters.starStatus === 'starred_ready' ||
            currentFilters.starStatus === 'not_set_no_star' ||
            currentFilters.starStatus === 'po_orders'
              ? ordersData.length
              : paginationData.total,
        });
      }
    } catch (error) {
      console.error("Failed to fetch orders:", error);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [filters]);
  
  // Handle pagination change from table
  const handleTableChange = (paginationConfig, tableFilters, sorter) => {
    const { current, pageSize } = paginationConfig;
    loadData(current, pageSize, filters);
    // Also handle sorting
    const { order, field } = sorter;
    setSortedInfo({ columnKey: field, order });
  };

  // Handle filter changes
  const handleFilterChange = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  // Clear all filters
  const handleClearFilters = () => {
    setFilters({ ...DEFAULT_ORDER_FILTERS });
  };

  //seed orders (job-based: poll the tiny status endpoint, refresh the table once at the end)
  const stopSeedPolling = () => {
    if (seedPollRef.current) {
      clearTimeout(seedPollRef.current);
      seedPollRef.current = null;
    }
    setSeedingType(null);
    setSeedProgress(null);
  };

  const runSeedJob = async ({ startUrl, body, type, maxDurationMs, pollIntervalMs = 2000 }) => {
    if (isSeeding) return;
    setSeedingType(type);
    setSeedProgress(null);

    let jobId;
    try {
      const res = await axios.post(startUrl, body);
      jobId = res.data?.jobId;
      if (!jobId) throw new Error("No jobId returned");
    } catch (error) {
      console.error(error);
      antdMessage.error(
        error?.response?.status === 409
          ? "An order update is already running"
          : "Failed to start order update"
      );
      stopSeedPolling();
      return;
    }

    const startedAt = Date.now();

    const finishWithRefresh = async (text, kind = "success") => {
      // The button holds the "Seeding..." state until the new data renders:
      // resetting before the awaits made the completion look like "nothing
      // happened".
      try {
        const { page, pageSize, filters: lastFilters } = lastQueryRef.current;
        await Promise.all([
          loadData(page, pageSize, lastFilters || filters, { silent: true }),
          loadMetrics({ silent: true }),
          loadSyncState(),
        ]);
        if (text) antdMessage[kind](text);
      } finally {
        stopSeedPolling();
      }
    };

    const poll = async () => {
      try {
        const { data: job } = await axios.get(`${API_URL}/api/seed-orders/status/${jobId}`);
        if (job.status === "done") {
          await finishWithRefresh(
            `Orders updated (${job.processed}${job.total ? ` of ${job.total}` : ""})`
          );
          return;
        }
        if (job.status === "error") {
          await finishWithRefresh(`Order update failed: ${job.error || "unknown error"}`, "error");
          return;
        }
        setSeedProgress({ processed: job.processed ?? 0, total: job.total ?? null });
      } catch (error) {
        if (error?.response?.status === 404) {
          // Job expired (1h TTL) or server restarted — jobs are in-memory
          await finishWithRefresh(
            "Update status lost (server may have restarted) — showing latest data",
            "warning"
          );
          return;
        }
        console.error(error); // transient network error: keep polling
      }
      if (Date.now() - startedAt >= maxDurationMs) {
        await finishWithRefresh("Update is taking longer than expected — showing latest data", "warning");
        return;
      }
      seedPollRef.current = setTimeout(poll, pollIntervalMs);
    };

    seedPollRef.current = setTimeout(poll, pollIntervalMs);
  };

  // Delta sync: fetches only orders with updated_at >= watermark and upserts them
  const handleSeedOrders = () =>
    runSeedJob({
      startUrl: `${API_URL}/api/seed-orders-delta/start`,
      body: {},
      type: "orders",
      maxDurationMs: 5 * 60 * 1000,
    });

  const handleSeedOrdersAll = () =>
    runSeedJob({
      startUrl: `${API_URL}/api/seed-orders-all/start`,
      body: {},
      type: "orders-all",
      maxDurationMs: 30 * 60 * 1000,
    });

  //delete an order
  const handleDeleteOrder = (record) => {
    Modal.confirm({
      title: "Are you sure to cancel this order?",
      okText: "Yes",
      okType: "danger",
      onOk: () => {
        // deleteOrder(record); need delete backend
        setOrders((pre) => {
          return pre.filter((order) => order.entity_id !== record.entity_id);
        });
      },
    });
    const id = record.entity_id;
    return axios
      .post(`${API_URL}/api/orders/${id}/delete`, data)
      .then((response) => {
        setOrders(response.data);
      });
  };
  // delete an backend order
  const deleteOrder = async (order) => {
    const id = order.entity_id;
    const response = await axios.post(
      `${API_URL}/api/orders/${id}/delete`
    );
    setOrders(response.data);
  };

  // console.log('orders', orders);
  //delete an order-item
  const handleDeleteOrderItem = (record) => {
    Modal.confirm({
      title: "Are you sure to delete this item?",
      okText: "Yes",
      okType: "danger",
      onOk: () => {
        deleteOrderItem(record.id);
      },
    });
  };

  // delete backend order-product
  const deleteOrderItem = (id) => {
    return axios
      .delete(`${API_URL}/${id}/delete`)
      .then((response) => {
        setOrders(response.data);
      });
  };

  //handle save button sub row button
  const handleSaveSub = (key) => {
    form
      .validateFields()
      .then((values) => {
        onFinishSub(key, values);
        updateOrderItem(values);
      })
      .catch((error) => {
        console.log("error", error);
      });
  };

  const onFinishSub = (key, values) => {
    const updatedOrders = [...orders]; //make a copy of the orders
    const parentItem = updatedOrders.find((order) => {
      //find that order
      return order.entity_id === key;
    });
    const index = parentItem.items.findIndex((obj) => {
      //find the particular item row
      return obj.id === editingRow;
    });

    updatedOrders.splice(index, 1, {
      //remove the item, replace with the new value
      ...values,
      key: index,
    });

    setOrders(updatedOrders); //update orders
    setEditingRow(null);
  };

  const createPurchaseOrder = async (subRowRecord) => {
    console.log("subRowRecord for PO creation", subRowRecord);
    let vendor_id = 0;
    if (subRowRecord.selected_supplier.toLowerCase() === "keystone") {
      vendor_id = 1;
    } else if (subRowRecord.selected_supplier.toLowerCase() === "meyer") {
      vendor_id = 2;
    } else if (subRowRecord.selected_supplier.toLowerCase() === "omix") {
      vendor_id = 3;
    } else if (subRowRecord.selected_supplier.toLowerCase() === "quadratec") {
      vendor_id = 4;
    }
    console.log(
      "subRowRecord.selected_supplier.toLowerCase()",
      subRowRecord.selected_supplier.toLowerCase()
    );
    console.log("vendor_id", vendor_id);
    try {
      // create the purchase order
      const newPurchaseOrder = await axios.post(
        `${API_URL}/api/purchase_orders`,
        {
          vendor_id: vendor_id,
          user_id: 2,
          order_id: subRowRecord.order_id,
        }
      );
      console.log("created PO", newPurchaseOrder.data);

      // create the purchase order line item
      const newPurchaseOrderLineItem = await axios.post(
        `${API_URL}/purchaseOrderLineItem`,
        {
          purchaseOrderId: newPurchaseOrder.data.id,
          vendorProductId: null,
          quantityPurchased: subRowRecord.qty_ordered,
          vendorCost: parseFloat(subRowRecord.selected_supplier_cost) || null,
          product_sku: subRowRecord.sku,
        }
      );
      console.log("created PO line item", newPurchaseOrderLineItem);
      const confirmedMessage = await Modal.info({
        title: "Add Item to Purchase Order",
        content: `The ${subRowRecord.sku} has been added to the purchase order for ${subRowRecord.selected_supplier}`,
        okText: "Ok",
      });
    } catch (error) {
      console.error(error);
    }
  };

  const updateOrderItem = (subRowRecord) => {
    const { id } = subRowRecord;
    console.log("subRowRecord", subRowRecord);

    return axios
      .post(`${API_URL}/order_products/${id}/edit`, subRowRecord)
      .then((data) => {
        let parentIndex;
        let parentItem;
        orders.forEach((order, index) => {
          if (order.entity_id === data.data.order_id) {
            parentItem = order;
            parentIndex = index; //give the index to the order
          }
        });
        //find index
        const index = parentItem.items.findIndex((order) => {
          return order.id === data.data.id;
        });
        //make copy
        const modifiedParentItems = [...parentItem.items];
        //replace with new value
        modifiedParentItems.splice(index, 1, subRowRecord);
        //modified the order items
        const modifiedParent = { ...parentItem, items: modifiedParentItems };
        //make copy of all orders
        const copyOrders = [...orders];
        //update the order
        copyOrders.splice(parentIndex, 1, modifiedParent);

        //set state
        setOrders(copyOrders);
      });
  };

  //handle save button main row button
  //need promise to make it work
  const handleSave = () => {
    form
      .validateFields()
      .then((values) => {
        onFinish(values);
        updateOrder(values);
      })
      .catch((error) => {
        console.log("error", error);
      });
  };

  //update orders frontend
  const onFinish = (values) => {
    const updatedOrders = [...orders];
    const index = updatedOrders.findIndex(
      (obj) => obj.entity_id === editingRow
    );
    console.log("updated orders::", updatedOrders[index]);
    const updatedOrdersStatus = updatedOrders[index].status;
    console.log("updatedOrdersStatus::", updatedOrdersStatus);
    const addStatusToValues = { ...values, status: updatedOrdersStatus };
    console.log("values::", addStatusToValues);
    updatedOrders.splice(index, 1, {
      ...addStatusToValues,
      key: index,
    });

    setOrders(updatedOrders);
    setEditingRow(null);
  };

  //update order backend
  const updateOrder = (formObj) => {
    const {
      customer_email,
      customer_firstname,
      customer_lastname,
      entity_id,
      grand_total,
      total_qty_ordered,
    } = formObj;

    return axios.post(
      `${API_URL}/api/orders/${entity_id}/edit`,
      formObj
    );
  };

  const updateItemUnitCostInState = (itemId, nextCost, nextSupplier = null, hasSupplierUpdate = false) => {
    const applyToOrders = (ordersState) => {
      if (!Array.isArray(ordersState)) return ordersState;

      return ordersState.map((order) => ({
        ...order,
        items: (order.items || []).map((item) =>
          item.id === itemId
            ? {
                ...item,
                selected_supplier_cost: nextCost,
                ...(hasSupplierUpdate ? { selected_supplier: nextSupplier } : {}),
              }
            : item
        ),
      }));
    };

    setOrders((prev) => applyToOrders(prev));
    setOriginalOrders((prev) => applyToOrders(prev));
  };

  const normalizeUnitCostForApi = (value) => {
    if (value === null || value === undefined || value === "") return null;

    const numericValue = parseFloat(value);
    if (!Number.isFinite(numericValue)) return null;

    return numericValue.toFixed(2);
  };

  const persistUnitCost = async (item, nextCost, nextSupplier = null, hasSupplierUpdate = false) => {
    setSavingUnitCost((prev) => ({ ...prev, [item.id]: true }));

    try {
      const payload = {
        selected_supplier: hasSupplierUpdate ? nextSupplier : item?.selected_supplier,
        selected_supplier_cost: normalizeUnitCostForApi(nextCost),
      };

      const { data: updatedItem } = await axios.post(`${API_URL}/order_products/${item.id}/edit/selected_supplier`, payload);

      updateItemUnitCostInState(
        item.id,
        updatedItem?.selected_supplier_cost ?? payload.selected_supplier_cost,
        updatedItem?.selected_supplier ?? payload.selected_supplier,
        hasSupplierUpdate
      );
      setUnitCostEdits((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      setUnitCostSupplierEdits((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    } catch (error) {
      console.error("Failed to update unit cost:", error);
      Modal.error({
        title: "Could not save unit cost",
        content: "Please try again. If the issue continues, refresh the page and retry.",
      });
    } finally {
      setSavingUnitCost((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleSaveUnitCost = (item) => {
    const hasDraft = hasOwn(unitCostEdits, item.id);
    if (!hasDraft) return;

    const draftRaw = unitCostEdits[item.id];
    const nextCost = draftRaw === null || draftRaw === undefined || draftRaw === ""
      ? null
      : parseMoney(draftRaw);

    const hasSupplierDraft = hasOwn(unitCostSupplierEdits, item.id);
    const nextSupplier = hasSupplierDraft ? unitCostSupplierEdits[item.id] : item?.selected_supplier;

    persistUnitCost(item, nextCost, nextSupplier, hasSupplierDraft);
  };

  const handleRemoveUnitCost = (item) => {
    setUnitCostSupplierEdits((prev) => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
    persistUnitCost(item, null, null, true);
  };

  //search function
  const handleSearch = (selectedKeys, confirm, dataIndex) => {
    confirm();
    setSearchText(selectedKeys[0]);
    setSearchedColumn(dataIndex);
  };
  const handleReset = (clearFilters) => {
    clearFilters();
    setSearchText("");
  };

  //search
  const getColumnSearchProps = (dataIndex) => ({
    filterDropdown: ({
      setSelectedKeys,
      selectedKeys,
      confirm,
      clearFilters,
      close,
    }) => (
      <div
        style={{
          padding: 8,
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Input
          ref={searchInput}
          placeholder={`Search ${dataIndex}`}
          value={selectedKeys[0]}
          onChange={(e) =>
            setSelectedKeys(e.target.value ? [e.target.value] : [])
          }
          onPressEnter={() => handleSearch(selectedKeys, confirm, dataIndex)}
          style={{
            marginBottom: 8,
            display: "block",
          }}
        />
        <Space>
          <Button
            onClick={() => handleSearch(selectedKeys, confirm, dataIndex)}
            icon={<SearchOutlined />}
            size="small"
            style={{
              width: 90,
            }}
          >
            Search
          </Button>
          <Button
            onClick={() => clearFilters && handleReset(clearFilters)}
            size="small"
            style={{
              width: 90,
            }}
          >
            Reset
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() => {
              close();
            }}
          >
            close
          </Button>
        </Space>
      </div>
    ),
    filterIcon: (filtered) => (
      <SearchOutlined
        style={{
          color: filtered ? "#1890ff" : undefined,
        }}
      />
    ),
    onFilter: (value, record) => {
      if (!value) return true;
      const keywords = value.toLowerCase().split(/\s+/).filter(Boolean);
      // Special handling for PO# column: search in custom_po_number only
      if (dataIndex === 'custom_po_number') {
        // Normalize PO# value: remove extra spaces, lowercase
        const field = (record.custom_po_number || '').replace(/\s+/g, ' ').trim().toLowerCase();
        // Match if all keywords are present anywhere, in any order
        return keywords.every((kw) => field.includes(kw));
      }
      // Default: search in the specified column
      const field = record[dataIndex]?.toString().toLowerCase() || "";
      return keywords.every((kw) => field.includes(kw));
    },
    onFilterDropdownOpenChange: (visible) => {
      if (visible) {
        setTimeout(() => searchInput.current?.select(), 100);
      }
    },
    render: (text) =>
      searchedColumn === dataIndex ? (
        <Highlighter
          highlightStyle={{
            backgroundColor: "#ffc069",
            padding: 0,
          }}
          searchWords={[searchText]}
          autoEscape
          textToHighlight={text ? text.toString() : ""}
        />
      ) : (
        text
      ),
  });

  //refresh page
  const refreshPage = (e) => {
    e.preventDefault();
    window.location.reload(false);
  };

  const handleInitializePoNumber = async (record) => {
    if (isPoInitializationTemporarilyDisabled) return;
    if (!record?.entity_id) return;

    const orderId = record.entity_id;
    const incrementId = record.increment_id || orderId;

    setInitializingPoOrders((prev) => ({ ...prev, [orderId]: true }));

    try {
      const response = await axios.post(`${API_URL}/api/orders/${orderId}/initialize-po-number`);
      const customPoNumber = response?.data?.customPoNumber;

      if (customPoNumber) {
        const shouldHideAfterInit =
          filters.poStatus === "not_set" ||
          filters.poStatus === "not_set_4days" ||
          filters.poStatus === "pm_not_set" ||
          filters.poStatus === "kd_not_set" ||
          filters.starStatus === "starred" ||
          filters.starStatus === "starred_ready" ||
          filters.starStatus === "not_set_no_star" ||
          filters.starStatus === "po_orders";

        const applyPoUpdate = (prevOrders) =>
          Array.isArray(prevOrders)
            ? prevOrders
                .map((orderRow) =>
                  Number(orderRow?.entity_id) === Number(orderId)
                    ? { ...orderRow, custom_po_number: customPoNumber }
                    : orderRow
                )
                .filter((orderRow) => {
                  if (!shouldHideAfterInit) return true;
                  return Number(orderRow?.entity_id) !== Number(orderId);
                })
            : prevOrders;

        setOrders((prev) => applyPoUpdate(prev));
        setOriginalOrders((prev) => applyPoUpdate(prev));
      }

      Modal.success({
        title: `PO Initialized - Order #${incrementId}`,
        content: customPoNumber || "PO number initialized successfully.",
      });
    } catch (error) {
      const message =
        error?.response?.data?.error ||
        error?.response?.data?.message ||
        "Failed to initialize PO number";

      Modal.error({
        title: `PO Initialization Failed - Order #${incrementId}`,
        content: message,
      });
    } finally {
      setInitializingPoOrders((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const handleCancelOrderWorkflow = (record, { dryRun = false } = {}) => {
    if (!record?.entity_id) {
      return;
    }

    const orderId = record.entity_id;
    const incrementId = record.increment_id || orderId;
    const manualRefundWarning = getManualRefundRoutingWarning(record);
    const cancelWorkflowDescription = dryRun
      ? "This will simulate supported automation steps (void/delete invoice by order id, cancel order, create/send cancellation ticket, and update cancellation custom attributes) and show a summary without changing Magento."
      : "This will attempt supported automation steps: void/delete invoice by order id, cancel order, create/send cancellation ticket, and update cancellation custom attributes.";

    Modal.confirm({
      title: `${dryRun ? "Dry Run" : "Cancel Order"} #${incrementId}?`,
      icon: <ExclamationCircleOutlined />,
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span>{cancelWorkflowDescription}</span>
          {manualRefundWarning ? (
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "#ad6800" }}>
              <ExclamationCircleOutlined style={{ marginTop: 3 }} />
              <span>
                {manualRefundWarning.paymentLabel} refunds need to be processed manually by Jacob. Send this order to Jacob after running the cancel workflow.
              </span>
            </div>
          ) : null}
        </div>
      ),
      okText: dryRun ? "Run Dry Run" : "Run Cancel Workflow",
      okButtonProps: dryRun ? {} : { danger: true },
      cancelText: "Back",
      onOk: async () => {
        setCancellingOrders((prev) => ({ ...prev, [orderId]: true }));

        try {
          const response = await axios.post(`${API_URL}/api/orders/${orderId}/cancel-workflow`, {
            dryRun,
          });
          const payload = response?.data || {};

          const completedActions = Array.isArray(payload.completedActions) ? payload.completedActions : [];
          const failedActions = Array.isArray(payload.failedActions) ? payload.failedActions : [];
          const informationalActions = Array.isArray(payload.informationalActions) ? payload.informationalActions : [];
          const manualActions = Array.isArray(payload.manualActionsStillRequired)
            ? payload.manualActionsStillRequired
            : [];
          const localStatusUpdated = payload?.localStatusUpdated === true;
          const resolvedOrderId = Number(payload?.orderId || orderId);

          if (!dryRun && (localStatusUpdated || completedActions.some((action) => String(action).toLowerCase().includes("order cancelled")))) {
            const markCancelled = (prevOrders) =>
              Array.isArray(prevOrders)
                ? prevOrders.map((orderRow) =>
                    Number(orderRow?.entity_id) === resolvedOrderId
                      ? { ...orderRow, status: "canceled" }
                      : orderRow
                  )
                : prevOrders;

            setOrders((prev) => markCancelled(prev));
            setOriginalOrders((prev) => markCancelled(prev));
          }

          Modal.info({
            title: `${dryRun ? "Dry Run Summary" : "Cancellation Summary"} - Order #${payload.incrementId || incrementId}`,
            width: 680,
            content: (
              <div style={{ marginTop: 8 }}>
                <div style={{ marginBottom: 8, fontWeight: 600 }}>Completed actions</div>
                {completedActions.length > 0 ? (
                  <ul style={{ marginTop: 0 }}>
                    {completedActions.map((action, index) => (
                      <li key={`completed-${index}`}>✓ {action}</li>
                    ))}
                  </ul>
                ) : (
                  <div style={{ marginBottom: 10 }}>No automated actions completed.</div>
                )}

                {informationalActions.length > 0 ? (
                  <>
                    <div style={{ marginBottom: 8, fontWeight: 600 }}>Notes</div>
                    <ul style={{ marginTop: 0 }}>
                      {informationalActions.map((message, index) => (
                        <li key={`info-${index}`}>{message}</li>
                      ))}
                    </ul>
                  </>
                ) : null}

                {failedActions.length > 0 ? (
                  <>
                    <div style={{ marginBottom: 8, fontWeight: 600 }}>Automated actions that failed</div>
                    <ul style={{ marginTop: 0 }}>
                      {failedActions.map((entry, index) => (
                        <li key={`failed-${index}`}>
                          {entry?.action || "Action"}: {entry?.message || "Unknown error"}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}

                <div style={{ marginBottom: 8, fontWeight: 600 }}>Manual actions still required</div>
                <ul style={{ marginTop: 0, marginBottom: 0 }}>
                  {manualActions.map((action, index) => (
                    <li key={`manual-${index}`}>- {action}</li>
                  ))}
                </ul>
              </div>
            ),
          });
        } catch (error) {
          const message =
            error?.response?.data?.error ||
            error?.response?.data?.message ||
            "Failed to run cancellation workflow";

          Modal.error({
            title: `Cancel Workflow Failed - Order #${incrementId}`,
            content: message,
          });
        } finally {
          setCancellingOrders((prev) => {
            const next = { ...prev };
            delete next[orderId];
            return next;
          });
        }
      },
    });
  };



  //set up main column
  const columns = [

    {
      title: "Date",
      dataIndex: "created_at",
      key: "created_at",
      align: "center",
      width: 110,
      sorter: (a, b) => a.created_at?.localeCompare(b.created_at),
      sortOrder: sortedInfo.columnKey === "created_at" && sortedInfo.order,
      ...getColumnSearchProps("created_at"),
      render: (text, record) => {
        const { datePart, timePart } = formatOrderDateTime(text);
        return (
          <div style={{ textAlign: 'center', lineHeight: 1.3 }}>
            <div style={{ fontWeight: 600, color: '#1a1a1a', fontSize: '15px' }}>{datePart}</div>
            <div style={{ fontSize: '13px', color: '#666' }}>{timePart}</div>
          </div>
        );
      }
    },
    {
      title: "Order ID",
      dataIndex: "increment_id",
      key: "increment_id",
      align: "center",
      width: 90,
      sorter: (a, b) => a.increment_id - b.increment_id,
      sortOrder: sortedInfo.columnKey === "increment_id" && sortedInfo.order,
      ...getColumnSearchProps("increment_id"),
      render: (text, record) => {
        const po = (record.custom_po_number || "").trim().toLowerCase();
        const isExactlyNotSet = po === "not set";
        const containsNotSet = po.includes("not set");
        const isValid = !containsNotSet;
        const showUSFlag = record.increment_id?.toString().startsWith("3");

        return (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
            {showUSFlag && <span role="img" aria-label="US">🇺🇸</span>}
            <a
              href={`https://www.justjeeps.com/admin_19q7yi/sales/order/view/order_id/${record.entity_id}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#1890ff", fontWeight: 600, fontSize: '15px' }}
            >
              {text}
            </a>
            {isValid ? (
              <CheckCircleOutlined style={{ color: "#52c41a", fontSize: 16 }} title="PO assigned" />
            ) : isExactlyNotSet ? (
              <span title="PO not set" style={{ width: 14, height: 14, borderRadius: '50%', backgroundColor: 'red', display: 'inline-block' }} />
            ) : (
              <span title="PO partially set" style={{ width: 14, height: 14, borderRadius: '50%', backgroundColor: '#faad14', display: 'inline-block' }} />
            )}
            <StatusDivergenceFlag order={record} />
          </div>
        );
      }
    },
    {
      title: "PO#",
      dataIndex: "custom_po_number",
      key: "custom_po_number",
      align: "center",
      width: 180,
      sorter: (a, b) => a.custom_po_number?.localeCompare(b.custom_po_number),
      sortOrder: sortedInfo.columnKey === "custom_po_number" && sortedInfo.order,
      ...getColumnSearchProps("custom_po_number"),
      render: (text, record) => {
        const orderId = record?.entity_id;
        const initializingPo = Boolean(initializingPoOrders[orderId]);
        const cancelling = Boolean(cancellingOrders[orderId]);
        const incrementId = String(record?.increment_id || "");
        const normalized = (text || "").trim().toLowerCase();
        const isExactlyNotSet = normalized === "not set";
        const isMissing = !normalized || normalized === "not set";
        const hasNotSet = normalized.includes("not set");
        const showWinner = hasNotSet && isStarredOrder(record);
        const missingPoLabel = incrementId.startsWith("1000") && isExactlyNotSet
          ? "NOT SET - Sales Team"
          : "NOT SET";

        return (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%" }}>
            <span style={{
              color: isMissing ? '#ff4d4f' : '#1a1a1a',
              fontWeight: isMissing ? 700 : 500,
              fontSize: '15px'
            }}>
              {isMissing ? missingPoLabel : text}
            </span>
            {canInitializePoNumber && !isPoInitializationTemporarilyDisabled && isExactlyNotSet ? (
              <Tooltip title="Initialize PO#">
                <Button
                  size="small"
                  icon={<EditOutlined />}
                  loading={initializingPo}
                  disabled={initializingPo || cancelling}
                  onClick={() => handleInitializePoNumber(record)}
                  style={{ paddingInline: 8 }}
                >
                  Init
                </Button>
              </Tooltip>
            ) : null}
            {showWinner && (
              <Tooltip title="All products with margin and stock">
                <span style={{ display: "flex", alignItems: "center" }}>
                  <StarFilled style={{ color: "#faad14", fontSize: 14 }} />
                </span>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    // {
    //   title: "Order Note",
    //   dataIndex: "custom_order_note",
    //   key: "custom_order_note",
    //   align: "center",
    //   width: 160,
    //   ...getColumnSearchProps("custom_order_note"),
    //   render: (text) => (
    //     <span style={{ fontSize: '14px', color: text ? '#1a1a1a' : '#888' }}>{text || '—'}</span>
    //   ),
    // // },
    // {
    //   title: "Ship Status",
    //   dataIndex: "custom_ship_status",
    //   key: "custom_ship_status",
    //   align: "center",
    //   width: 120,
    //   ...getColumnSearchProps("custom_ship_status"),
    //   render: (text) => (
    //     <span style={{ fontSize: '14px', color: text ? '#1a1a1a' : '#888' }}>{text || '—'}</span>
    //   ),cd
    // },
        {
      title: "Fraud",
      dataIndex: "weltpixel_fraud_score",
      key: "weltpixel_fraud_score",
      align: "center",
      width: 135,
      sorter: (a, b) => {
        const aScore = parseFloat(a.weltpixel_fraud_score);
        const bScore = parseFloat(b.weltpixel_fraud_score);
        return (isNaN(aScore) ? -1 : aScore) - (isNaN(bScore) ? -1 : bScore);
      },
      sortOrder: sortedInfo.columnKey === "weltpixel_fraud_score" && sortedInfo.order,
      render: (text, record) => {
        const score = parseFloat(record.weltpixel_fraud_score);
        const grandTotal = parseFloat(record.grand_total);
        const paymentSource = record.payment_method || record.method_title || "";
        const isPayPal = /paypal/i.test(paymentSource);
        const isHighFraud = !isPayPal && !isNaN(score) && score > 5;
        const isQuebecHighValue = record.region?.toLowerCase() === "quebec" && !isNaN(grandTotal) && grandTotal > 300;
        const isRecentEmail = isEmailFirstSeenLessThanOneYear(record.email_first_seen);
        const hasAddressMismatch = hasShippingBillingAddressMismatch(record);
        const showFraudWarning = isRecentEmail || hasAddressMismatch || (!isPayPal && (isHighFraud || isQuebecHighValue));
        const display = text ? text : "—";

        return (
          <span style={{
            fontSize: '14px',
            color: showFraudWarning ? '#cf1322' : '#262626',
            fontWeight: showFraudWarning ? 600 : 500,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}>
            {display}
            {showFraudWarning && (
              <ExclamationCircleOutlined style={{ fontSize: 12, color: '#cf1322' }} />
            )}
            {isRecentEmail && (
              <Tag color="red" style={{ margin: 0, fontSize: 11 }}>
                EMAIL &lt;1Y
              </Tag>
            )}
            {isQuebecHighValue && !isPayPal && (
              <Tag color="red" style={{ margin: 0, fontSize: 11 }}>
                QC &gt;$300
              </Tag>
            )}
            {hasAddressMismatch && (
              <Tag color="red" style={{ margin: 0, fontSize: 11 }}>
                SHIP != BILL
              </Tag>
            )}
          </span>
        );
      },
    },
    {
      title: "Sales Rep",
      dataIndex: "sales_rep",
      key: "sales_rep",
      align: "center",
      width: 70,
      sorter: (a, b) => (a.sales_rep || "").localeCompare(b.sales_rep || ""),
      sortOrder: sortedInfo.columnKey === "sales_rep" && sortedInfo.order,
      ...getColumnSearchProps("sales_rep"),
      render: (text) => (
        <span style={{ fontSize: '14px', fontWeight: 500 }}>{text || "—"}</span>
      ),
    },
    {
      title: "Region",
      dataIndex: "region",
      key: "region",
      align: "center",
      width: 100,
      sorter: (a, b) => a.region?.localeCompare(b.region),
      sortOrder: sortedInfo.columnKey === "region" && sortedInfo.order,
      ...getColumnSearchProps("region"),
      render: (text) => {
        const flaggedRegions = [
          "New Brunswick", "Nova Scotia", "Prince Edward Island",
          "Newfoundland & Labrador", "Newfoundland", "Labrador",
          "Yukon", "Northwest Territories", "Nunavut",
          "Newfoundland and Labrador", "Yukon Territory"
        ];
        const isFlagged = flaggedRegions.includes(text);
        return (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
            <span style={{ fontSize: '15px', fontWeight: 500 }}>{text}</span>
            {isFlagged && (
              <ExclamationCircleOutlined style={{ color: "red", fontSize: 16 }} title="Remote Region" />
            )}
          </div>
        );
      },
    },
    {
      title: "Shipping or Pickup",
      dataIndex: "shipping_description",
      key: "shipping_description",
      align: "left",
      width: 110,
      sorter: (a, b) => a.shipping_description?.localeCompare(b.shipping_description),
      sortOrder: sortedInfo.columnKey === "shipping_description" && sortedInfo.order,
      ...getColumnSearchProps("shipping_description"),
      render: (text) => (
        <span style={{ fontSize: '14px', fontWeight: 500 }}>{text || "—"}</span>
      ),
    },

    {
      title: "Details",
      key: "details",
      align: "left",
      width: 260,
      render: (_, record) => {
        // Due warning
        const isDue = record.base_total_due > 0;

        // Format payment method for display
        const formatPayment = (method) => {
          if (!method) return '—';
          if (/paypal/i.test(method)) return 'PayPal';
          if (/credit|card/i.test(method)) return 'Credit Card';
          if (/check|cheque/i.test(method)) return 'Check';
          return method.length > 12 ? method.substring(0, 12) + '...' : method;
        };

        return (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '6px 0',
          }}>
            {/* Top Row: Customer Name */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontSize: '15px',
                fontWeight: 600,
                color: '#1a1a1a',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                {record.customer_firstname} {record.customer_lastname?.charAt(0)}.
              </span>
              <OpenOrdersFlag
                order={record}
                onSelectCustomer={(email) => setFilters(customerSearchFilters(email))}
              />
              <ReturningCustomerFlag order={record} />
            </div>

            {/* Bottom Row: Metrics Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '4px',
              backgroundColor: '#fafafa',
              borderRadius: '6px',
              padding: '6px 8px',
            }}>
              {/* Payment */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                <span style={{
                  fontSize: '11px',
                  color: '#8c8c8c',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                  fontWeight: 500,
                }}>
                  Payment
                </span>
                <span style={{
                  fontSize: '13px',
                  color: '#262626',
                  fontWeight: 500,
                }}>
                  {formatPayment(record.method_title)}
                </span>
              </div>

              {/* Shipping */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', textAlign: 'right' }}>
                <span style={{
                  fontSize: '11px',
                  color: '#8c8c8c',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                  fontWeight: 500,
                }}>
                  Shipping
                </span>
                <span style={{
                  fontSize: '13px',
                  color: '#262626',
                  fontWeight: 500,
                }}>
                  ${record.shipping_amount?.toFixed(2) || '0.00'}
                </span>
              </div>

              {/* Due */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', textAlign: 'right' }}>
                <span style={{
                  fontSize: '11px',
                  color: '#8c8c8c',
                  textTransform: 'uppercase',
                  letterSpacing: '0.4px',
                  fontWeight: 500,
                }}>
                  Due
                </span>
                <span style={{
                  fontSize: '13px',
                  color: isDue ? '#cf1322' : '#389e0d',
                  fontWeight: 600,
                }}>
                  ${record.base_total_due?.toFixed(2) || '0.00'}
                </span>
              </div>
            </div>
          </div>
        );
      },
    },
    {
      title: "Subtotal",
      dataIndex: "subtotal",
      key: "subtotal",
      align: "center",
      width: 100,
      sorter: (a, b) => parseMoney(getOrderSubtotalValue(a)) - parseMoney(getOrderSubtotalValue(b)),
      sortOrder: sortedInfo.columnKey === "subtotal" && sortedInfo.order,
      render: (_, record) => {
        const currency = record.order_currency_code || 'CAD';
        const displayValue = getOrderSubtotalValue(record);
        return (
          <div style={{ textAlign: 'center', lineHeight: 1.2 }}>
            <div style={{ fontWeight: 700, fontSize: '18px', color: '#1a1a1a' }}>
              {displayValue === null ? '—' : `$${displayValue.toFixed(2)}`}
            </div>
            <div style={{ fontSize: '12px', color: '#888', fontWeight: 500 }}>{currency}</div>
          </div>
        );
      },
    },
    {
      title: "Qty",
      dataIndex: "total_qty_ordered",
      key: "total_qty_ordered",
      align: "center",
      width: 55,
      sorter: (a, b) => a.total_qty_ordered - b.total_qty_ordered,
      sortOrder: sortedInfo.columnKey === "total_qty_ordered" && sortedInfo.order,
      render: (text) => (
        <span style={{ fontSize: '18px', fontWeight: 700, color: '#1a1a1a' }}>{text}</span>
      ),
    },
    {
      title: "ETA",
      key: "email_all",
      align: "center",
      width: 150,
      render: (_, record) => {
        const to = DEFAULT_PURCHASING_EMAIL;
        const subject = buildEmailSubject(record);
        const bodyAllDS = buildBodyAll_DS(record);
        const bodyAllSto = buildBodyAll_Store(record);
        const binTo = "aaron@justjeeps.com";
        const binCc = "jkemper@justjeeps.com";
        const binSubject = `Order ${record?.increment_id || ""} - BIN check`;
        const binBody = buildBinCheckBody(record);
        const shippingTo = "asmith@justjeeps.com,jkemper@justjeeps.com";
        const shippingSubject = `Order ${record?.increment_id || ""} - Shipping quote`;
        const shippingBody = buildShippingQuoteBody(record);

        const mailtoDS = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyAllDS)}`;
        const mailtoSto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyAllSto)}`;
        const mailtoBin = `mailto:${binTo}?cc=${encodeURIComponent(binCc)}&subject=${encodeURIComponent(binSubject)}&body=${encodeURIComponent(binBody)}`;
        const mailtoShipping = `mailto:${shippingTo}?subject=${encodeURIComponent(shippingSubject)}&body=${encodeURIComponent(shippingBody)}`;

        return (
          <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
            <Tooltip title="DropShip">
              <Button
                size="small"
                type="primary"
                icon={<SendOutlined style={{ fontSize: 14 }} />}
                href={mailtoDS}
                target="_self"
                style={{
                  backgroundColor: '#d46b08',
                  borderColor: '#d46b08',
                  color: '#fff',
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              />
            </Tooltip>
            <Tooltip title="Ship to Store">
              <Button
                size="small"
                icon={<ShopOutlined style={{ fontSize: 14 }} />}
                href={mailtoSto}
                target="_self"
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#1890ff',
                  borderColor: '#1890ff',
                  color: '#fff',
                }}
              />
            </Tooltip>
            <Tooltip title="BIN check">
              <Button
                size="small"
                icon={<QuestionCircleOutlined style={{ fontSize: 14 }} />}
                href={mailtoBin}
                target="_self"
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#595959',
                  borderColor: '#595959',
                  color: '#fff',
                }}
              />
            </Tooltip>
            <Tooltip title="Shipping quote">
              <Button
                size="small"
                icon={<GlobalOutlined style={{ fontSize: 14 }} />}
                href={mailtoShipping}
                target="_self"
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#096dd9',
                  borderColor: '#096dd9',
                  color: '#fff',
                }}
              />
            </Tooltip>
          </div>
        );
      },
    },
    ...(canRunOrderCancelWorkflow || canInitializePoNumber
      ? [
          ...(canRunOrderCancelWorkflow || canInitializePoNumber
            ? [
                {
                  title: "Order Actions",
                  key: "cancel_order",
                  align: "center",
                  width: 210,
                  render: (_, record) => {
                    const orderId = record?.entity_id;
                    const cancelling = Boolean(cancellingOrders[orderId]);
                    const initializingPo = Boolean(initializingPoOrders[orderId]);
                    const isAlreadyCancelled = String(record?.status || "").toLowerCase().includes("cancel");
                    const manualRefundWarning = getManualRefundRoutingWarning(record);
                    const isManualRefundRestrictedForUser = normalizedUsername === "paula" && Boolean(manualRefundWarning);

                    return (
                      <Space size={6}>
                        {canRunOrderCancelDryRun ? (
                          <Button
                            size="small"
                            loading={cancelling}
                            disabled={cancelling || initializingPo}
                            onClick={() => handleCancelOrderWorkflow(record, { dryRun: true })}
                          >
                            Dry Run
                          </Button>
                        ) : null}
                        <Button
                          danger
                          size="small"
                          type="primary"
                          loading={cancelling}
                          disabled={cancelling || initializingPo || isAlreadyCancelled || isManualRefundRestrictedForUser}
                          onClick={() => handleCancelOrderWorkflow(record)}
                        >
                          {isAlreadyCancelled ? "Cancelled" : "Cancel Order"}
                        </Button>
                        {manualRefundWarning ? (
                          <Tooltip title={`${manualRefundWarning.paymentLabel} refund needs Jacob to manually process it. Paula cannot cancel this order from the Pricing Tool.`}>
                            <ExclamationCircleOutlined style={{ color: "#fa8c16", fontSize: 16 }} />
                          </Tooltip>
                        ) : null}
                      </Space>
                    );
                  },
                },
              ]
            : []),
        ]
      : []),
    // {
    //   title: "Actions",
    //   dataIndex: "operation",
    //   key: "operation",
    //   align: "center",
    //   render: (text, record) => {
    //     return (
    //       <>
    //         <Form.Item>
    //           <Space size="middle">
    //             <Tooltip title="Edit Order">
    //               {/* <button
    //                 className="btn btn-sm btn-outline-warning"
    //                 onClick={() => {
    //                   setEditingRow(record.key);
    //                   form.setFieldsValue({
    //                     customer_email: record.customer_email,
    //                     customer_firstname: record.customer_firstname,
    //                     customer_lastname: record.customer_lastname,
    //                     grand_total: record.grand_total,
    //                     total_qty_ordered: record.total_qty_ordered,
    //                     entity_id: record.entity_id,
    //                     created_at: record.created_at,
    //                     increment_id: record.increment_id,
    //                     status: record.status,
    //                   });
    //                 }}
    //               >
    //                 <Edit />
    //               </button> */}
    //             </Tooltip>
    //             <Tooltip title="Delete Order">
    //               <button
    //                 className="btn btn-sm btn-outline-danger"
    //                 onClick={() => handleDeleteOrder(record)}
    //               >
    //                 <Trash />
    //               </button>
    //             </Tooltip>
    //             <Tooltip title="Save changes">
    //               <button
    //                 className="btn btn-sm btn-outline-success"
    //                 onClick={handleSave}
    //               >
    //                 <Save />
    //               </button>
    //             </Tooltip>
    //             <Tooltip title="Refresh">
    //               <button
    //                 className="btn btn-sm btn-outline-info"
    //                 onClick={refreshPage}
    //               >
    //                 <Reload />
    //               </button>
    //             </Tooltip>
    //           </Space>
    //         </Form.Item>
    //       </>
    //     );
    //   },
    // },
  ];

  // loop main column data
  // const data = orders.map((order) => ({
  //   key: order.entity_id,
  //   ...order,
  // }));
  console.log("ORDERS:", orders);
console.log("TYPEOF orders:", typeof orders);
console.log("IS ARRAY?", Array.isArray(orders));


  // const data = Array.isArray(orders)
  // ? orders.map((order) => ({
  //     key: order.entity_id,
  //     ...order,
  //   }))
  // : [];

  // Data is now filtered server-side, no need for local filtering
  const data = Array.isArray(orders)
    ? orders.map((order) => ({
        key: order.entity_id,
        ...order,
      }))
    : [];

  // Expand mode toggle: 'single' (only one expanded at a time) or 'multi' (multiple allowed)
  const [expandMode, setExpandMode] = useState('multi'); // 'single' or 'multi'

  // Only filter visibleData in 'single' mode
  const visibleData =
    expandMode === 'single' && expandedRowKeys.length === 1
      ? data.filter((row) => getOrderRowKey(row) === expandedRowKeys[0])
      : data;

  // Metrics are now fetched from the server via loadMetrics()




  // console.log('currentSku', currentSku);
  // console.log('currentOrderProductID', currentOrderProductID);


  //drawer;
  // const showDrawer = (sku, id, price) => {
  //   setCurrentSku(sku);
  //   setCurrentOrderProductID(id);
  //   setCurrentOrderProductPrice(price);
  //   console.log("all data", sku, id, price);
  //   setOpen(true);
  // };
  const showDrawer = (sku, id, price, currency) => {
  setCurrentSku(sku);
  setCurrentOrderProductID(id);
  setCurrentOrderProductPrice(price);
  setCurrentCurrency(currency); // <-- new
  setOpen(true);
};

  const handlePopupVendorCostSelect = useCallback((orderProductId, selectedCost, selectedSupplier) => {
    if (!orderProductId) return;
    const normalizedCost = parseMoney(selectedCost);
    setUnitCostEdits((prev) => {
      return {
        ...prev,
        [orderProductId]: normalizedCost,
      };
    });
    setUnitCostSupplierEdits((prev) => ({
      ...prev,
      [orderProductId]: selectedSupplier || null,
    }));
  }, []);


  const onClose = (record) => {
    console.log("record on close", record);
    setCurrentSku(null);
    setOpen(false);
    loadData(pagination.current, pagination.pageSize, filters, { silent: true });
  };

  const handleExpand = (expanded, record) => {
    if (expanded) {
      console.log("record", record);
      const selectedOrder = originalOrders.filter(
        (order) => order.entity_id === record.entity_id
      );
      setSelectedOrder(selectedOrder);
      setOrders(selectedOrder);
      console.log("selectedOrder", selectedOrder);
    } else {
      setOrders(originalOrders);
    }
  };

  const getTextValue = (text) => {
    setTextFromDrawer(text);
  };

  const expandedRowRender = (record) => {
    const dedupedRecord = dedupeOrderItems(record);
    const items = Array.isArray(dedupedRecord?.items) ? dedupedRecord.items : [];

    const handleSetSkuStatusAcrossStoreViews = async (item, targetStatus) => {
      const skuValue = (item?.sku || "").trim();
      if (!skuValue || ![1, 2].includes(Number(targetStatus))) {
        return;
      }

      const actionLabel = Number(targetStatus) === 2 ? "Disable" : "Enable";
      const confirmed = window.confirm(
        `${actionLabel} SKU ${skuValue} on all store views? This sets status=${targetStatus}.`
      );
      if (!confirmed) {
        return;
      }

      setUpdatingSkuStatusBySku((prev) => ({ ...prev, [skuValue]: true }));
      try {
        const response = await axios.post(
          `${API_URL}/api/products/${encodeURIComponent(skuValue)}/status-all-store-views`,
          {
            status: Number(targetStatus),
            applyToChildren: skuValue.endsWith("-"),
            source: "OrderTable.jsx",
          }
        );

        const targetSkus = Array.isArray(response?.data?.targetSkus) && response.data.targetSkus.length
          ? response.data.targetSkus
          : [skuValue];
        const normalizedTargetSkus = new Set(
          targetSkus.map((entry) => String(entry || "").trim().toLowerCase())
        );

        const applyStatusUpdate = (prevOrders) => {
          if (!Array.isArray(prevOrders)) return prevOrders;
          return prevOrders.map((orderRow) => ({
            ...orderRow,
            items: Array.isArray(orderRow?.items)
              ? orderRow.items.map((orderItem) =>
                  normalizedTargetSkus.has(String(orderItem?.sku || "").trim().toLowerCase())
                    ? {
                        ...orderItem,
                        product: {
                          ...(orderItem?.product || {}),
                          status: Number(targetStatus),
                        },
                      }
                    : orderItem
                )
              : orderRow?.items,
          }));
        };

        setOrders((prev) => applyStatusUpdate(prev));
        setOriginalOrders((prev) => applyStatusUpdate(prev));

        const updatedStoreViews = response?.data?.updatedStoreViews || [];
        const failedStoreViews = response?.data?.failedStoreViews || [];
        const storefrontCodes = new Set(["default", "us_sv"]);
        const updatedStorefrontCodes = updatedStoreViews.filter((code) =>
          storefrontCodes.has((code || "").toString().toLowerCase())
        );
        const failedStorefrontCodes = failedStoreViews
          .map((entry) => entry?.storeViewCode)
          .filter((code) => storefrontCodes.has((code || "").toString().toLowerCase()));
        const updatedCodesLabel = updatedStorefrontCodes.length
          ? updatedStorefrontCodes.join(", ")
          : "none";
        const targetSkusLabel = targetSkus.join(", ");

        Modal.success({
          title: `${targetSkus.length} SKU${targetSkus.length === 1 ? "" : "s"} ${Number(targetStatus) === 2 ? "disabled" : "enabled"}`,
          content:
            failedStorefrontCodes.length > 0
              ? `Applied from ${skuValue}. SKUs: ${targetSkusLabel}. Updated store views: ${updatedCodesLabel}. Failed store views: ${failedStorefrontCodes.join(", ")}.`
              : `Applied from ${skuValue}. SKUs: ${targetSkusLabel}. Updated store views: ${updatedCodesLabel}.`,
        });
      } catch (error) {
        const message =
          error?.response?.data?.error ||
          `Failed to ${Number(targetStatus) === 2 ? "disable" : "enable"} SKU(s)`;
        Modal.error({
          title: `Failed to ${Number(targetStatus) === 2 ? "disable" : "enable"} from ${skuValue}`,
          content: message,
        });
      } finally {
        setUpdatingSkuStatusBySku((prev) => {
          const next = { ...prev };
          delete next[skuValue];
          return next;
        });
      }
    };

    //render sub table here
    const nestedColumns = [
      // {
      //   title: "ID",
      //   dataIndex: "id",
      //   key: "id",
      //   align: "center",
      //   render: (text, record) => {
      //     if (editingRow === record.id) {
      //       return (
      //         <Form.Item
      //           name="id"
      //           rules={[
      //             {
      //               required: true,
      //               message: "id is required",
      //             },
      //           ]}
      //         >
      //           <Input disabled={true} />
      //         </Form.Item>
      //       );
      //     } else {
      //       return <p>{text}</p>;
      //     }
      //   },
      // },
      {
        title: "Image",
        dataIndex: "image",
        key: "image",
        align: "center",
        render: (text, record) => {
          console.log("record from image", record.product?.image);
          //render image here
          return (
            <>
              {record.product?.image ? (
                <img
                  src={record.product.image}
                  alt="product"
                  style={{ width: "50px", height: "50px" }}
                />
              ) : (
                <img
                  src="https://www.justjeeps.com/pub/media/catalog/product//d/v/dv8-offroad-d-jl-190052-pil-picatinny-rail-a-pillar-light-mounts-jeep-wrangler-jl-gladiator-jt-main-updated.jpg"
                  alt="product"
                  style={{ width: "50px", height: "50px" }}
                />
              )}
            </>
          );
        },
      },
      

      {
        title: "Product",
        dataIndex: "name",
        key: "name",
        align: "center",
        width: "20%",
        render: (text, record) => {
          if (editingRow === record.id) {
            return (
              <Form.Item
                name="name"
                rules={[
                  {
                    required: true,
                    message: "Product name is required",
                  },
                ]}
              >
                <Input />
              </Form.Item>
            );
          } else {
            // Create hyperlink if product URL is available
            if (record.product && record.product.url_path) {
              return (
                <a
                  href={record.product.url_path}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "#1890ff", textDecoration: "none" }}
                >
                  {text}
                </a>
              );
            } else {
              return <p>{text}</p>;
            }
          }
        },
      },

      {
        title: "Black Friday Sale",
        dataIndex: ["product", "black_friday_sale"],
        key: "black_friday_sale",
        align: "center",
        render: (text, record) => {
          const blackFridayValue = record.product?.black_friday_sale;
          
          if (!blackFridayValue) {
            return <span style={{ color: "#999" }}>—</span>;
          }

          // Style based on discount percentage
          let bgColor = "#f0f0f0";
          let textColor = "#333";
          
          if (blackFridayValue.includes("30%off")) {
            bgColor = "#ff4d4f";
            textColor = "white";
          } else if (blackFridayValue.includes("25%off")) {
            bgColor = "#fa8c16";
            textColor = "white";
          } else if (blackFridayValue.includes("20%off")) {
            bgColor = "#faad14";
            textColor = "white";
          } else if (blackFridayValue.includes("15%off")) {
            bgColor = "#52c41a";
            textColor = "white";
          }

          return (
            <span 
              style={{ 
                backgroundColor: bgColor,
                color: textColor,
                padding: "6px 12px",
                borderRadius: "6px",
                fontSize: "14px",
                fontWeight: "bold",
                display: "inline-block",
                minWidth: "60px",
                textAlign: "center"
              }}
            >
              {blackFridayValue}
            </span>
          );
        },
      },

      {
        title: "SKU",
        dataIndex: "sku",
        key: "sku",
        align: "center",
        render: (text, record) => {
          if (editingRow === record.id) {
            return (
              <Form.Item
                name="sku"
                rules={[
                  {
                    required: true,
                    message: "sku is required",
                  },
                ]}
              >
                <Input />
              </Form.Item>
            );
          } else {
            const showAnthonyTag = shouldTagAnthonyStockCheck(record);
            const showJacobTag = shouldTagJacobStockCheck(record);
            const showBedrugHuskyTag = shouldTagBedrugHuskyCheck(record);

            return (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <p style={{ margin: 0 }}>{text}</p>
                {showAnthonyTag ? (
                  <Tag color="gold">Check stock with Anthony</Tag>
                ) : null}
                {showJacobTag ? (
                  <Tag color="blue">Check stock with Jacob</Tag>
                ) : null}
                {showBedrugHuskyTag ? (
                  <Tooltip title={HUSKY_ABSORPTION_REMINDER}>
                    <Tag color="volcano" style={{ margin: 0 }}>Husky check</Tag>
                  </Tooltip>
                ) : null}
                <UsTariffBadge part={record.product?.part} />
              </div>
            );
          }
        },
      },
      ...(canEditSkuStatus
        ? [
            {
              title: "SKU Status",
              key: "sku_status_action",
              align: "center",
              width: 130,
              render: (_, item) => {
                const skuValue = (item?.sku || "").trim();
                const productStatus = Number(item?.product?.status);
                const isDisabled = productStatus === 2;
                const targetStatus = isDisabled ? 1 : 2;
                const isSubmitting = Boolean(updatingSkuStatusBySku[skuValue]);

                return (
                  <Button
                    size="small"
                    type={isDisabled ? "primary" : "default"}
                    danger={!isDisabled}
                    loading={isSubmitting}
                    disabled={isSubmitting}
                    onClick={() => handleSetSkuStatusAcrossStoreViews(item, targetStatus)}
                  >
                    {isDisabled ? "Enable" : "Disable"}
                  </Button>
                );
              },
            },
          ]
        : []),
      {
        title: "Qty",
        dataIndex: "qty_ordered",
        key: "qty_ordered",
        align: "center",
        width: 60,
        render: (text, record) => {
          if (editingRow === record.id) {
            return (
              <Form.Item
                name="qty_ordered"
                rules={[
                  {
                    required: true,
                    message: "qty is required",
                  },
                ]}
              >
                <Input />
              </Form.Item>
            );
          } else {
            return <p>{text}</p>;
          }
        },
      },

            {
        title: "BIS",
        dataIndex: "shippingFreight",
        key: "shippingFreight",
        align: "center",
        width: 100,
        render: (text, record) => {
          const shipping = record.product?.shippingFreight;
          const numericValue = parseFloat(shipping);
      
          return (
            <span>
              {!isNaN(numericValue) ? `$${numericValue.toFixed(2)}` : "—"}
            </span>
          );
        },
      },


    {
      title: "Weight (lbs)",
      dataIndex: ["product", "weight"],   // ✅ read from product
      key: "weight",
      align: "center",
      width: 100,

      sorter: (a, b) =>
        (a.product?.weight ?? -Infinity) - (b.product?.weight ?? -Infinity),
      render: (value) => {
        if (typeof value !== "number") return "—";

        const overLimit = value >= 50;

        return (
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
            {value.toFixed(2)}
            {overLimit && (
              <ExclamationCircleOutlined
                style={{ marginLeft: 6, color: "red", fontSize: 18 }}
                title="Heavy item (over 50 lbs)"
              />
            )}
          </span>
        );
      },
    },

            {
        title: "Compare Vendor Costs",
        dataIndex: "operation",
        key: "operation",
        align: "center",
        width: '10%',
        render: (_, recordSub) => {
          return (
            <>
              <Form.Item>
                <Space size="small">
                  {/* <Tooltip title="Edit">
                    <EditOutlined
                      style={{ color: "orange", fontSize: "25px" }}
                      onClick={() => {
                        //use recordSub instead of record to avoid override record because we need the order key
                        setEditingRow(recordSub.id); //also need to use id, not key
                        form.setFieldsValue({
                          id: recordSub.id,
                          name: recordSub.name,
                          sku: recordSub.sku,
                          price: recordSub.price,
                          product_id: recordSub.product_id,
                          qty_ordered: recordSub.qty_ordered,
                          selected_supplier: recordSub.selected_supplier,
                          selected_supplier_cost:
                            recordSub.selected_supplier_cost,
                        });
                      }}
                    />
                  </Tooltip> */}
                  {/* <Tooltip title="Save">
                    <SaveOutlined
                      style={{ color: "green", fontSize: "25px" }}
                      onClick={() => handleSaveSub(record.key)}
                    />
                  </Tooltip> */}
                  <Tooltip title="See Vendor Costs">
                    <SearchOutlined
                      style={{
                        color: "blue",
                        fontSize: "50px",
                        cursor: "pointer",
                        margin: "0 8px",
                        transition: "transform 0.2s",

                      }}
                      onClick={() => {
                        showDrawer(
                          recordSub.sku,
                          recordSub.id,
                          recordSub.price,
                          record.order_currency_code // <-- pass currency here

                        );
                        setCurrentOrderIncrementId(record.increment_id);
                      }}
                    />
                  </Tooltip>
                  {/* Replacement options: only rendered when the SKU is linked
                      to an active replacement in /replacements, on either side
                      of the pair or through linked pairs (GET /counts). The
                      `&&` keeps antd Space from adding an empty item (and its
                      gap) next to the magnifier when there is none. */}
                  {replacementsEnabled && (() => {
                    const entry = replacementCounts[normalizeSkuInput(recordSub.sku)];
                    const badge = replacementBadgeFor(entry);
                    // Marked as having no replacement: a red stop icon whose
                    // tooltip carries the explanation; it opens nothing.
                    if (badge.kind === "none") return <NoReplacementIcon marker={entry.noReplacement} />;
                    if (badge.kind === "replacements") {
                      return (
                        <ReplacementIcon
                          count={badge.count}
                          onClick={() => setReplacementLookupSku(normalizeSkuInput(recordSub.sku))}
                        />
                      );
                    }
                    return null;
                  })()}
                  {/* <Tooltip title="Add to PO">
                    <ShoppingCartOutlined
                      style={{ color: "purple", fontSize: "25px" }}
                      onClick={() => createPurchaseOrder(recordSub)}
                    />
                  </Tooltip> */}
                </Space>
              </Form.Item>
            </>
          );
        },
      },
      {
        title: "Price",
        dataIndex: "price",
        key: "price",
        align: "center",
        render: (text, record) => {
          if (editingRow === record.id) {
            return (
              <Form.Item
                name="price"
                rules={[
                  {
                    required: true,
                    message: "price is required",
                  },
                ]}
              >
                <Input />
              </Form.Item>
            );
          } else {
            return <p>${text}</p>;
          }
        },
      },
      {
        title: "Unit Cost",
        key: "unit_cost",
        align: "center",
        width: 220,
        render: (_, item) => {
          const currentStoredCost = parseFloat(item?.selected_supplier_cost);
          const costValue = hasOwn(unitCostEdits, item.id)
            ? unitCostEdits[item.id]
            : Number.isFinite(currentStoredCost)
              ? currentStoredCost
              : null;
          const selectedSupplierName = hasOwn(unitCostSupplierEdits, item.id)
            ? unitCostSupplierEdits[item.id]
            : item?.selected_supplier;
          const hasDraft = hasOwn(unitCostEdits, item.id);
          const loadingRow = !!savingUnitCost[item.id];

          return (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <Space size={6}>
                <InputNumber
                  min={0}
                  precision={2}
                  step={1}
                  placeholder="0.00"
                  value={costValue}
                  onChange={(value) =>
                    setUnitCostEdits((prev) => ({
                      ...prev,
                      [item.id]: value,
                    }))
                  }
                  style={{ width: 92 }}
                />
                <Button
                  size="small"
                  type="primary"
                  icon={<SaveOutlined />}
                  disabled={!hasDraft}
                  loading={loadingRow}
                  onClick={() => handleSaveUnitCost(item)}
                />
                <Button
                  size="small"
                  danger
                  loading={loadingRow}
                  onClick={() => handleRemoveUnitCost(item)}
                  style={{ minWidth: 28, padding: "0 6px" }}
                >
                  X
                </Button>
              </Space>
              {selectedSupplierName ? (
                <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>
                  {selectedSupplierName}
                </Tag>
              ) : null}
            </div>
          );
        },
      },
      {
        title: "Total Cost",
        key: "line_cost",
        align: "center",
        width: 110,
        render: (_, item) => {
          const unitCost = getUnitCost(item);
          const qty = parseMoney(item?.qty_ordered);
          const lineCost = unitCost * qty;

          return (
            <span style={{ color: unitCost > 0 ? "#262626" : "#cf1322", fontWeight: 600 }}>
              {unitCost > 0 ? `$${lineCost.toFixed(2)}` : "Not Set"}
            </span>
          );
        },
      },
 




// {
//   title: "Request ETA",
//   key: "request_eta",
//   align: "center",
//   width: "10%",
//   render: (_, recordSub) => {
//     const handleEmail = async () => {
//       // pick vendor email
//       const vendorKey = (
//         recordSub?.selected_supplier ||
//         recordSub?.vendorProduct?.vendor?.name ||
//         ""
//       ).toString().toLowerCase();
//       const to = vendorEmailMap[vendorKey] || DEFAULT_PURCHASING_EMAIL;

//       // ✅ get brand (prefer what came with the item; fallback to API)
//       const brand =
//         recordSub?.product?.brand_name ||
//         (await getBrandForSku(recordSub.sku)) ||
//         "";

//       // build subject/body with BRAND + SKU
//       const subject = buildEmailSubject(record);           // parent order
//       const body    = buildEmailBody(record, recordSub, brand);

//       // open default mail client
//       window.location.href =
//         `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
//     };

//     return (
//       <Button type="default" size="large" onClick={handleEmail}>
//         Email Vendor
//       </Button>
//     );
//   },
// },

{
  title: "Request ETA",
  key: "request_eta",
  align: "center",
  width: 90,
  render: (_, item) => {
    // parent order is the `record` that expandedRowRender closes over
    const order = record;

    // who to email
    const vendorKey = (item?.selected_supplier || item?.vendorProduct?.vendor?.name || "")
      .toString()
      .toLowerCase();
    const to = vendorEmailMap[vendorKey] || DEFAULT_PURCHASING_EMAIL;

    // brand (sync only — if you need async lookup, do it elsewhere and cache it)
    const brand = item?.product?.brand_name || "";

    // subject + bodies
    const subject   = buildEmailSubject(order);
    const bodyDS    = buildBody_DS(order, item, brand);
    const bodyStore = buildBody_Store(item, brand);

    // pre-encoded mailto URLs
    const mailtoDS    = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyDS)}`;
    const mailtoStore = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyStore)}`;

    return (
      <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
        <Tooltip title="DropShip">
          <Button
            size="small"
            type="primary"
            icon={<SendOutlined style={{ fontSize: 14 }} />}
            href={mailtoDS}
            target="_self"
            style={{
              backgroundColor: '#d46b08',
              borderColor: '#d46b08',
              color: '#fff',
              width: 32,
              height: 32,
              padding: 0,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          />
        </Tooltip>
        <Tooltip title="Ship to Store">
          <Button
            size="small"
            icon={<ShopOutlined style={{ fontSize: 14 }} />}
            href={mailtoStore}
            target="_self"
            style={{
              width: 32,
              height: 32,
              padding: 0,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#1890ff',
              borderColor: '#1890ff',
              color: '#fff',
            }}
          />
        </Tooltip>
      </div>
    );
  },
},




      



//** */
  //vendor name, cost and margin

  // {  
  //   title: 'Vendor Name',  
  //   dataIndex: 'entity_id', // or any other property that exists in the main table's data source  
  //   key: 'vendor_id',  
  //   render: (text, record) => {  
  //    console.log('Record:', record); // Log the record object to the console  
  //    const items = record.items;  
  //    console.log('Items:', items); // Log the items property to the console  
  //    return items && items.length > 0 ? (  
  //     items.map((item) => (  
  //       item.vendorProducts && item.vendorProducts.length > 0 ? (  
  //        item.vendorProducts.map((vendorProduct) => (  
  //         <div key={vendorProduct.id || vendorProduct.vendor_id}>  
  //           {vendorProduct.vendor?.name || 'No Vendor Name'}  
  //         </div>  
  //        ))  
  //       ) : (  
  //        <div>No vendor data</div>  
  //       )  
  //     ))  
  //    ) : (  
  //     <div>No items</div>  
  //    );  
  //   },  
  // },

  // //vendor name but the data is retrieved from the vendorProducts array:   useEffect(() => {
  //   const getProductBySku = async () => {
  //     try {
  //       if (searchTermSku && searchTermSku.sku) {
  //         // Add null check
  //         console.log("value", searchTermSku);
  //         await axios
  //           .get(`${BACKEND_URL}/api/products/${searchTermSku.sku}`)
  //           .then((res) => {
  //             const responseData = res.data;
  //             console.log("Data from backend by sku:", responseData);
  //             // Process the response data from backend if needed
  //             setData([responseData]);
  //           });
  //       }
  //     } catch (error) {
  //       console.error("Failed to fetch data from backend:", error);
  //     }
  //   };
  //   getProductBySku();
  // }, [searchTermSku]);

//vendor name with BACKEND_URL}/api/products/${searchTermSku.sku}



// {
//   title: 'Vendor Name',
//   key: 'vendor_name',
//   render: (record) => {
//     const vendorProducts = record.product?.vendorProducts || [];
//     return vendorProducts.length > 0 ? (
//       vendorProducts.map(vp => (
//         <div key={vp.id}>
//           {vp.vendor?.name || 'N/A'}
//         </div>
//       ))
//     ) : (
//       <div>No vendor data</div>
//     );
//   }
// }
// ,
  
//   {
//     title: 'Vendor Cost',
//     dataIndex: 'vendorProducts',
//     key: 'vendor_cost',
//     render: (_, record) => {

//       const { vendorProducts } = record;
//       console.log('Record: vendor cost', record);  // Log for debug
//       if (!vendorProducts || vendorProducts.length === 0) return <div>No vendor data</div>;
  
//       return vendorProducts.map((vendorProduct) => {
//         const { vendor_cost } = vendorProduct;
//         return <div key={vendorProduct.vendor_id || vendorProduct.id}>{vendor_cost ? `$${vendor_cost.toFixed(2)}` : 'N/A'}</div>;
//       });
//     }
//   },
  
//   {
//     title: 'Margin %',
//     key: 'margin',
//     render: (record) => {
//       const { price, vendorProducts } = record;
//       console.log('Price:', price, 'Vendor Products:', vendorProducts);  // Log for debug
//       if (!vendorProducts || vendorProducts.length === 0) return <div>No margin data</div>;
  
//       return vendorProducts.map((vendorProduct) => {
//         const { vendor_cost } = vendorProduct;
//         if (price && vendor_cost) {
//           const margin = ((price - vendor_cost) / price) * 100;
//           return <div key={vendorProduct.vendor_id || vendorProduct.id}>{`${margin.toFixed(2)}%`}</div>;
//         } else {
//           return <div key={vendorProduct.vendor_id || vendorProduct.id}>Margin data unavailable</div>;
//         }
//       });
//     },
//   },



      // {
      //   title: "Supplier",
      //   dataIndex: "selected_supplier",
      //   key: "selected_supplier",
      //   align: "center",
      //   render: (text, record) => {
      //     if (editingRow === record.id) {
      //       return (
      //         <Form.Item
      //           name="selected_supplier"
      //           rules={[
      //             {
      //               required: true,
      //               message: "supplier is required",
      //             },
      //           ]}
      //         >
      //           <Select placeholder="Select a supplier">
      //             <Option value="Keystone">Keystone</Option>
      //             <Option value="Meyer">Meyer</Option>
      //             <Option value="Omix">Omix</Option>
      //             <Option value="Quadratec">Quaddratec</Option>
      //           </Select>
      //         </Form.Item>
      //       );
      //     } else {
      //       return <p>{text}</p>;
      //     }
      //   },
      // },
      // {
      //   title: "SupplierCost",
      //   dataIndex: "selected_supplier_cost",
      //   key: "selected_supplier_cost",
      //   align: "center",
      //   render: (text, record) => {
      //     if (editingRow === record.id) {
      //       return (
      //         <Form.Item
      //           name="selected_supplier_cost"
      //           rules={[
      //             {
      //               required: true,
      //               message: "selected_supplier_cost is required",
      //             },
      //           ]}
      //         >
      //           <Input />
      //         </Form.Item>
      //       );
      //     } else {
      //       return <p>${text}</p>;
      //     }
      //   },
      // },
      // {
      //   title: "TotalCost",
      //   dataIndex: "total",
      //   key: "total",
      //   align: "center",
      //   render: (text, record) => {
      //     return <p>${record.qty_ordered * record.selected_supplier_cost}</p>;
      //   },
      // },
      // {
      //   title: "Margin%",
      //   key: "margin",
      //   align: "center",
      //   render: (text, record) => {
      //     const cost = record.selected_supplier_cost;
      //     const price = record.price;
      //     if (cost && price) {
      //       const margin = ((price - cost) / price) * 100;
      //       return <span>{margin.toFixed(2)}%</span>;
      //     } else {
      //       return <span></span>;
      //     }
      //   },
      // },
      // {
      //   title: "Status",
      //   dataIndex: "status",
      //   key: "status",
      //   align: "center",
      //   render: (text, record) => {
      //     if (editingRow === record.id) {
      //       return (
      //         <Form.Item
      //           name="status"
      //           rules={[
      //             {
      //               required: true,
      //               message: "status is required",
      //             },
      //           ]}
      //         >
      //           <Select placeholder="Update Status">
      //             <Option value="Completed">
      //               <Badge status="success" text="Completed" />
      //             </Option>
      //             <Option value="No Stock">
      //               <Badge status="warning" text="No Stock" />
      //             </Option>
      //             <Option value="PO Created">
      //               <Badge status="processing" text="PO Created" />
      //             </Option>
      //             <Option value="Cancel">
      //               <Badge status="error" text="Cancel" />
      //             </Option>
      //           </Select>
      //         </Form.Item>
      //       );
      //     } else {
      //       return <p>{text}</p>;
      //     }
      //   },
      // },

    ];
    const total_cost = items.reduce((acc, item) => {
      const qty = parseMoney(item?.qty_ordered);
      return acc + qty * getUnitCost(item);
    }, 0);
    const total_price = items.reduce(
      (acc, record) => acc + record.price * record.qty_ordered,
      0
    );
    const subtotalRevenue = parseMoney(getOrderSubtotalValue(record));
    const shippingRevenue = parseMoney(record?.shipping_amount);
    const inferredTaxFromItems = Number(
      items
        .reduce((acc, item) => {
          const qty = parseMoney(item?.qty_ordered);
          const priceExTax = parseFloat(item?.price ?? item?.base_price);
          const priceIncTax = parseFloat(
            item?.price_incl_tax ?? item?.base_price_incl_tax
          );

          if (!Number.isFinite(priceExTax) || !Number.isFinite(priceIncTax)) {
            return acc;
          }

          const unitTax = priceIncTax - priceExTax;
          return acc + (unitTax > 0 ? unitTax * qty : 0);
        }, 0)
        .toFixed(2)
    );

    const storedTaxAmount = parseFloat(record?.tax_amount);
    const hasStoredTax = Number.isFinite(storedTaxAmount);

    const bisSourceValue =
      record?.order_bis ??
      record?.freight_shipping ??
      record?.bulk_item_surcharge ??
      record?.bulk_surcharge ??
      record?.surcharge_amount ??
      record?.handling_amount;
    const storedBisAmount = parseFloat(bisSourceValue);
    const hasStoredBis = Number.isFinite(storedBisAmount);
    const grandTotal = parseFloat(record?.grand_total);
    const inferredItemTaxRate =
      subtotalRevenue > 0 ? inferredTaxFromItems / subtotalRevenue : 0;
    const hasInferredItemTaxRate =
      inferredItemTaxRate > 0 && inferredItemTaxRate < 1;

    let derivedBis = hasStoredBis ? storedBisAmount : 0;
    let derivedTax = hasStoredTax ? storedTaxAmount : inferredTaxFromItems;

    if (!hasStoredBis && Number.isFinite(grandTotal)) {
      if (hasStoredTax) {
        derivedBis =
          grandTotal - subtotalRevenue - shippingRevenue - storedTaxAmount;
      } else if (hasInferredItemTaxRate) {
        const preTaxRevenue =
          (grandTotal - shippingRevenue) / (1 + inferredItemTaxRate);
        derivedBis = preTaxRevenue - subtotalRevenue;
        derivedTax =
          grandTotal - subtotalRevenue - shippingRevenue - derivedBis;
      } else {
        derivedBis =
          grandTotal - subtotalRevenue - shippingRevenue - derivedTax;
      }
    }

    if (!hasStoredTax && Number.isFinite(grandTotal) && hasStoredBis) {
      derivedTax =
        grandTotal - subtotalRevenue - shippingRevenue - storedBisAmount;
    }

    const taxExcluded = Math.max(0, Number(derivedTax.toFixed(2)));
    const bulkItemSurcharge = Math.max(0, Number(derivedBis.toFixed(2)));

    const orderRevenue = subtotalRevenue + shippingRevenue + bulkItemSurcharge;
    const getShippingCostParts = (orderId) => {
      const stored = orderShippingCosts[orderId];
      if (Array.isArray(stored)) {
        return [0, 0, 0, 0].map((_, idx) => parseMoney(stored[idx]));
      }
      return [parseMoney(stored), 0, 0, 0];
    };
    const shippingCostParts = getShippingCostParts(record.entity_id);
    const shippingCost = shippingCostParts.reduce((acc, value) => acc + parseMoney(value), 0);
    const updateShippingCostPart = (orderId, index, value) => {
      setOrderShippingCosts((prev) => {
        const existing = prev[orderId];
        const nextParts = Array.isArray(existing)
          ? [...existing]
          : [parseMoney(existing), 0, 0, 0];

        while (nextParts.length < 4) nextParts.push(0);
        nextParts[index] = parseMoney(value);

        return {
          ...prev,
          [orderId]: nextParts,
        };
      });
    };
    const totalLandedCost = total_cost + shippingCost;
    const marginAmount = orderRevenue - totalLandedCost;
    const marginPercent = totalLandedCost > 0 ? (marginAmount / totalLandedCost) * 100 : 0;
    // Simulated margin calculation
    const simulatedRevenue = orderRevenue + Number(simulatedExtraCharge || 0);
    const simulatedMarginAmount = simulatedRevenue - totalLandedCost;
    const simulatedMarginPercent = totalLandedCost > 0 ? (simulatedMarginAmount / totalLandedCost) * 100 : 0;
    const missingItemCosts = items.filter((item) => getUnitCost(item) <= 0).length;

    return (
      <Table
        columns={nestedColumns}
        dataSource={items}
        rowKey={(item) => item?.id || item?.item_id || item?.sku}
        pagination={false}
        size="large"
        footer={() => (
          <div
            style={{
              width: "100%",
              overflowX: "auto",
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <table
              style={{
                width: "100%",
                maxWidth: 720,
                borderCollapse: "collapse",
                fontSize: 13,
                background: "#fff",
              }}
            >
              <tbody>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Revenue
                  </td>
                  <td style={{ fontWeight: 700, padding: "8px 10px", border: "1px solid #f0f0f0" }}>
                    ${orderRevenue.toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Revenue Breakdown
                  </td>
                  <td style={{ padding: "8px 10px", border: "1px solid #f0f0f0" }}>
                    Sub: ${subtotalRevenue.toFixed(2)} + Ship: ${shippingRevenue.toFixed(2)} + BIS: ${bulkItemSurcharge.toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Tax Excluded
                  </td>
                  <td style={{ padding: "8px 10px", border: "1px solid #f0f0f0", color: "#8c8c8c", fontWeight: 600 }}>
                    ${taxExcluded.toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Product Cost
                  </td>
                  <td style={{ fontWeight: 700, padding: "8px 10px", border: "1px solid #f0f0f0" }}>
                    ${total_cost.toFixed(2)}
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Shipping We Pay
                  </td>
                  <td style={{ padding: "8px 10px", border: "1px solid #f0f0f0" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {[0, 1, 2, 3].map((idx) => (
                        <InputNumber
                          key={idx}
                          min={0}
                          precision={2}
                          step={1}
                          value={shippingCostParts[idx]}
                          onChange={(value) => updateShippingCostPart(record.entity_id, idx, value)}
                          placeholder="0.00"
                          style={{ width: 95 }}
                        />
                      ))}
                    </div>
                    <div style={{ marginTop: 6, fontWeight: 600, color: "#595959" }}>
                      Total Shipping We Pay: ${shippingCost.toFixed(2)}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                    Final Margin
                  </td>
                  <td
                    style={{
                      padding: "8px 10px",
                      border: "1px solid #f0f0f0",
                      fontWeight: 700,
                      color: marginAmount >= 0 ? "#389e0d" : "#cf1322",
                    }}
                  >
                    ${marginAmount.toFixed(2)} ({marginPercent.toFixed(2)}%)
                  </td>
                </tr>
                {/* Simulated Margin Row */}
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#e6f7ff" }}>
                    Simulate Extra Charge
                  </td>
                  <td style={{ padding: "8px 10px", border: "1px solid #f0f0f0", background: "#e6f7ff" }}>
                    <InputNumber
                      min={0}
                      precision={2}
                      step={1}
                      value={simulatedExtraCharge}
                      onChange={setSimulatedExtraCharge}
                      placeholder="0.00"
                      style={{ width: 120, marginRight: 8 }}
                    />
                    <span style={{ color: '#888' }}>
                      (adds to revenue for margin simulation)
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#e6f7ff" }}>
                    Simulated Margin
                  </td>
                  <td
                    style={{
                      padding: "8px 10px",
                      border: "1px solid #f0f0f0",
                      fontWeight: 700,
                      color: simulatedMarginAmount >= 0 ? "#389e0d" : "#cf1322",
                    }}
                  >
                    ${simulatedMarginAmount.toFixed(2)} ({simulatedMarginPercent.toFixed(2)}%)
                    <span style={{ marginLeft: 12, color: '#888', fontWeight: 400 }}>
                      Δ ${ (simulatedMarginAmount - marginAmount).toFixed(2) } ({ (simulatedMarginPercent - marginPercent).toFixed(2) }%)
                    </span>
                  </td>
                </tr>
                {missingItemCosts > 0 && (
                  <tr>
                    <td style={{ width: 220, fontWeight: 600, padding: "8px 10px", border: "1px solid #f0f0f0", background: "#fafafa" }}>
                      Cost Alert
                    </td>
                    <td style={{ padding: "8px 10px", border: "1px solid #f0f0f0" }}>
                      <Tag color="red">{missingItemCosts} item(s) missing product cost</Tag>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      />
    );
  };


  return (
    <>
      <div className="container-fluid" style={{ maxWidth: '100%' }}>
        <div className="container-xl" style={{ maxWidth: '100%', padding: '0 15px', marginTop: '170px' }}>
          <div className="container mb-3 order-top-bar" 
            style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '10px', marginTop: '5px' }}>
            {/* position:relative + absolutely positioned caption: the "Last sync"
                label must not add height to the top bar, otherwise it pushes or
                overlaps the filter bar */}
            <div style={{ position: "relative" }}>
              <Button
                className="update-orders-btn"
                type="primary"
                onClick={handleSeedOrders}
                size="large"
                disabled={isSeeding}
                loading={seedingType === "orders"}
                style={{
                  backgroundColor: "#dc3545",
                  borderColor: "white",
                  color: "white",
                  fontSize: "1.5rem",
                  fontWeight: "600",
                  borderRadius: "5px",
                  height: "60px",         // ✅ slightly taller to match card height
                  width: "200px",
                }}
              >
                {seedingType === "orders"
                  ? seedProgress?.total
                    ? `Seeding ${seedProgress.processed}/${seedProgress.total}`
                    : "Seeding..."
                  : "Update Orders"}
              </Button>
              {lastSyncedAt && (
                <span
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    marginTop: 2,
                    textAlign: "center",
                    fontSize: 11,
                    color: "#888",
                    whiteSpace: "nowrap",
                    pointerEvents: "none",
                  }}
                >
                  Last sync:{" "}
                  {new Date(lastSyncedAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </div>


            <div className="order-top-metrics" style={{ flex: 1 }}>
              <TableTop
                orderCount={metrics.totalCount}
                notSetCount={metrics.notSetCount}
                staleNotSetCount={metrics.staleNotSetCount}
                todayCount={metrics.todayCount}
                yesterdayCount={metrics.yesterdayCount}
                last7DaysCount={metrics.last7DaysCount}
                todaySalesTotal={canViewSalesTotals ? metrics.todaySalesTotal : null}
                yesterdaySalesTotal={canViewSalesTotals ? metrics.yesterdaySalesTotal : null}
                last7DaysSalesTotal={canViewSalesTotals ? metrics.last7DaysSalesTotal : null}
                onNotSetClick={() => handleFilterChange('poStatus', filters.poStatus === 'not_set' ? '' : 'not_set')}
                onNotSet3DaysClick={() => handleFilterChange('poStatus', filters.poStatus === 'not_set_4days' ? '' : 'not_set_4days')}
                onPmClick={() => handleFilterChange('poStatus', filters.poStatus === 'pm_not_set' ? '' : 'pm_not_set')}
                onKdClick={() => handleFilterChange('poStatus', filters.poStatus === 'kd_not_set' ? '' : 'kd_not_set')}
                onTodayClick={() => handleFilterChange('dateFilter', filters.dateFilter === 'today' ? '' : 'today')}
                onYesterdayClick={() => handleFilterChange('dateFilter', filters.dateFilter === 'yesterday' ? '' : 'yesterday')}
                onLast7DaysClick={() => handleFilterChange('dateFilter', filters.dateFilter === 'last7days' ? '' : 'last7days')}
                activePoStatus={filters.poStatus}
                activeDateFilter={filters.dateFilter}
                gwCount={metrics.gwCount}
                pmCount={metrics.pmNotSetCount}
                kdCount={metrics.kdNotSetCount}
                loading={metricsLoading}
              />
            </div>
          </div>

          {/* Filter Row */}
          <Card
            size="small"
            className="order-filters-card"
            style={{ marginBottom: 16, backgroundColor: '#fafafa' }}
            bodyStyle={{ padding: '12px 16px' }}
          >
            <Row gutter={[16, 12]} align="middle">
              {/* Filter Mode Toggle */}
              <Col xs={24} sm={12} md={4} lg={3}>
                <Segmented
                  options={[
                    { label: 'Order', value: 'order' },
                    { label: 'Items', value: 'items' },
                  ]}
                  value={filters.filterMode}
                  onChange={(value) => {
                    // Clear search and vendor when switching modes
                    setFilters(prev => ({
                      ...prev,
                      filterMode: value,
                      search: '',
                      vendor: '',
                    }));
                  }}
                  style={{ width: '100%' }}
                />
              </Col>

              <Col xs={24} sm={12} md={6} lg={4}>
                <Input.Search
                  placeholder={filters.filterMode === 'items' ? "Search by SKU or product..." : "Search orders..."}
                  allowClear
                  value={filters.search}
                  onChange={(e) => handleFilterChange('search', e.target.value)}
                  onSearch={(value) => handleFilterChange('search', value)}
                  style={{ width: '100%' }}
                />
              </Col>
              {/* Exclude Keywords Field */}
              <Col xs={24} sm={12} md={6} lg={4}>
                <Input
                  placeholder="Exclude keywords (space-separated)"
                  allowClear
                  value={filters.exclude}
                  onChange={e => handleFilterChange('exclude', e.target.value)}
                  style={{ width: '100%' }}
                />
              </Col>

              <Col xs={12} sm={6} md={4} lg={3}>
                <Select
                  placeholder="Star"
                  allowClear
                  value={filters.starStatus || undefined}
                  onChange={(value) => handleFilterChange('starStatus', value || '')}
                  style={{ width: '100%' }}
                >
                  <Select.Option value="starred">
                    <Tag color="gold">STARRED PO</Tag>
                  </Select.Option>
                  <Select.Option value="starred_ready">
                    <Tag color="lime">STARRED READY</Tag>
                  </Select.Option>
                  <Select.Option value="not_set_no_star">
                    <Tag color="red">NOT SET NO STAR</Tag>
                  </Select.Option>
                  <Select.Option value="po_orders">
                    <Tag color="blue">PO ORDERS</Tag>
                  </Select.Option>
                </Select>
              </Col>

              <Col xs={12} sm={6} md={4} lg={3}>
                <Select
                  placeholder="PO Status"
                  allowClear
                  value={filters.poStatus || undefined}
                  onChange={(value) => handleFilterChange('poStatus', value || '')}
                  style={{ width: '100%' }}
                >
                  <Select.Option value="not_set">
                    <span style={{ color: 'red' }}>Not Set</span>
                  </Select.Option>
                  <Select.Option value="not_set_4days">
                    <span style={{ color: '#cf1322' }}>Not Set {'>'} 4 Days</span>
                  </Select.Option>
                  <Select.Option value="partial">
                    <span style={{ color: '#faad14' }}>Partial</span>
                  </Select.Option>
                  <Select.Option value="pm_not_set">
                    <span style={{ color: '#eb2f96' }}>PM Not Set</span>
                  </Select.Option>
                  <Select.Option value="kd_not_set">
                    <span style={{ color: '#13c2c2' }}>KD Not Set</span>
                  </Select.Option>
                  <Select.Option value="set">
                    <span style={{ color: 'green' }}>Set</span>
                  </Select.Option>
                </Select>
              </Col>

              <Col xs={12} sm={6} md={4} lg={3}>
                <Select
                  placeholder="Region"
                  allowClear
                  showSearch
                  value={filters.region || undefined}
                  onChange={(value) => handleFilterChange('region', value || '')}
                  style={{ width: '100%' }}
                  filterOption={(input, option) =>
                    option.children.toLowerCase().includes(input.toLowerCase())
                  }
                >
                  <Select.Option value="Ontario">Ontario</Select.Option>
                  <Select.Option value="Quebec">Quebec</Select.Option>
                  <Select.Option value="British Columbia">British Columbia</Select.Option>
                  <Select.Option value="Alberta">Alberta</Select.Option>
                  <Select.Option value="Manitoba">Manitoba</Select.Option>
                  <Select.Option value="Saskatchewan">Saskatchewan</Select.Option>
                  <Select.Option value="Nova Scotia">Nova Scotia</Select.Option>
                  <Select.Option value="New Brunswick">New Brunswick</Select.Option>
                  <Select.Option value="Newfoundland and Labrador">Newfoundland & Labrador</Select.Option>
                  <Select.Option value="Prince Edward Island">Prince Edward Island</Select.Option>
                  <Select.Option value="Northwest Territories">Northwest Territories</Select.Option>
                  <Select.Option value="Yukon">Yukon</Select.Option>
                  <Select.Option value="Nunavut">Nunavut</Select.Option>
                </Select>
              </Col>

              {/* Vendor dropdown - only visible in Items mode */}
              {filters.filterMode === 'items' && (
                <Col xs={12} sm={6} md={4} lg={3}>
                  <Select
                    placeholder="Vendor"
                    allowClear
                    showSearch
                    value={filters.vendor || undefined}
                    onChange={(value) => handleFilterChange('vendor', value || '')}
                    style={{ width: '100%' }}
                    filterOption={(input, option) =>
                      option.children.toLowerCase().includes(input.toLowerCase())
                    }
                  >
                    {vendors.map((vendor) => (
                      <Select.Option key={vendor.id} value={vendor.name}>
                        {vendor.name}
                      </Select.Option>
                    ))}
                  </Select>
                </Col>
              )}

              <Col xs={12} sm={6} md={4} lg={3}>
                <Space>
                  <Button
                    icon={<ClearOutlined />}
                    onClick={handleClearFilters}
                  >
                    Clear
                  </Button>
                  <Button
                    type="primary"
                    icon={<ReloadOutlined />}
                    onClick={() => loadData(1, pagination.pageSize, filters)}
                  >
                    Refresh
                  </Button>
                </Space>
              </Col>

              <Col xs={24} sm={12} md={6} lg={8} style={{ textAlign: 'right' }}>
                <Space>
                  <FilterOutlined style={{ color: '#1890ff' }} />


            {/* Expand Mode Toggle */}
            <div className="order-expand-controls" style={{ marginLeft: 16, marginRight: 16 }}>
              <div
                className="order-expand-row"
                style={{ display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: 4 }}
              >
                <span style={{ fontWeight: 500, marginRight: 8, whiteSpace: "nowrap" }}>Expand Mode:</span>
                <Segmented
                  options={[
                    { label: 'Expand One', value: 'single' },
                    { label: 'Expand Multi', value: 'multi' },
                  ]}
                  value={expandMode}
                  onChange={setExpandMode}
                  style={{ minWidth: 180, flexShrink: 0 }}
                />
                <Button
                  type="primary"
                  onClick={handleSeedOrdersAll}
                  size="small"
                  className="update-orders-all-btn"
                  disabled={isSeeding}
                  loading={seedingType === "orders-all"}
                  style={{
                    marginLeft: 12,
                    backgroundColor: "#0f766e",
                    borderColor: "#0f766e",
                    color: "white",
                    fontWeight: 600,
                    borderRadius: 6,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {seedingType === "orders-all"
                    ? `Seeding All... ${seedProgress?.processed ?? 0}`
                    : "Update Orders (All)"}
                </Button>
              </div>
            </div>

                  <span style={{ color: '#666' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>
                      Showing {orders.length} of {pagination.total} orders
                    </span>
                    {filters.filterMode === 'items' && <Tag color="cyan" style={{ marginLeft: 8 }}>ITEMS MODE</Tag>}
                    {filters.starStatus === 'starred' && <Tag color="gold" style={{ marginLeft: 4 }}>STARRED PO</Tag>}
                    {filters.starStatus === 'starred_ready' && <Tag color="lime" style={{ marginLeft: 4 }}>STARRED READY</Tag>}
                    {filters.starStatus === 'not_set_no_star' && <Tag color="red" style={{ marginLeft: 4 }}>NOT SET NO STAR</Tag>}
                    {filters.starStatus === 'po_orders' && <Tag color="blue" style={{ marginLeft: 4 }}>PO ORDERS</Tag>}
                    {filters.poStatus && <Tag color="orange" style={{ marginLeft: 4 }}>{filters.poStatus.replace(/_/g, ' ').toUpperCase()}</Tag>}
                    {filters.region && <Tag color="purple" style={{ marginLeft: 4 }}>{filters.region}</Tag>}
                    {filters.vendor && <Tag color="green" style={{ marginLeft: 4 }}>{filters.vendor}</Tag>}
                    {filters.dateFilter && <Tag color="geekblue" style={{ marginLeft: 4 }}>{filters.dateFilter.toUpperCase()}</Tag>}
                  </span>
                </Space>
              </Col>
            </Row>
          </Card>



          <div className="table-wrapper" style={{ width: '100%', overflowX: 'auto' }}>

          <Form form={form}>
            <Table
              columns={columns}
              expandable={{
                expandedRowRender,
                expandedRowKeys,
                onExpand: (expanded, record) => {
                  const rowKey = getOrderRowKey(record);
                  // Auth off = the API answers 401 and the interceptor would
                  // log the user out; the feature is auth-only anyway.
                  if (expanded && replacementsEnabled) loadReplacementCounts(record);
                  if (expandMode === 'single') {
                    setExpandedRowKeys(expanded ? [rowKey] : []);
                    if (expanded) {
                      requestAnimationFrame(() => {
                        window.scrollTo({
                          top: 0,
                          behavior: "smooth",
                        });
                      });
                    }
                  } else {
                    // Multi-expand: add/remove rowKey from expandedRowKeys
                    setExpandedRowKeys(prev => {
                      if (expanded) {
                          return prev.includes(rowKey) ? prev : [...prev, rowKey];
                      } else {
                        return prev.filter(key => key !== rowKey);
                      }
                    });
                  }
                },
              }}
              dataSource={visibleData}
              bordered
              scroll={{ x: 1100 }}
              rowKey={getOrderRowKey}
              onChange={handleTableChange}
              size="small"
              loading={loading}
              rowClassName={(record, index) => index % 2 === 0 ? 'zebra-row-even' : 'zebra-row-odd'}
              pagination={{
                current: pagination.current,
                pageSize: pagination.pageSize,
                total: pagination.total,
                showSizeChanger: true,
                pageSizeOptions: ['10', '25', '50', '100', '200'],
                defaultPageSize: 25,
                showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} orders`,
                itemRender: (page, type, originalElement) => {
                  if (type === "prev") {
                    return <span style={{ padding: '0 4px' }}>← Prev</span>;
                  } else if (type === "next") {
                    return <span style={{ padding: '0 4px' }}>Next →</span>;
                  }
                  return originalElement;
                },
                position: ["topRight"],
              }}
              onRow={(record, rowIndex) => {
                return {
                  onClick: () => {
                    setCurrentOrderProductID(record.id);
                    setCurrentSku(record.sku);
                    setCurrentOrderProductPrice(record.price);
                    setCurrentCurrency(record.currency); // ✅ add this line
                  },
                };
              }}
              // onRow={(record, rowIndex) => {
              //   return {
              //     onClick: (event) => {
              //       setCurrentOrderProductID(record.id);
              //       setCurrentSku(record.sku);
              //       setCurrentOrderProductPrice(record.price);
              //     },
              //   };
              // }
            
            />
          </Form>
          </div>


        </div>
        <div id="footer">© 2023, JustJeeps.com, Inc. All Rights Reserved</div>
      </div>
      {replacementsEnabled && replacementLookupSku && (
        <ReplacementLookupDrawer
          sourceSku={replacementLookupSku}
          onClose={() => setReplacementLookupSku(null)}
        />
      )}
      {open && (
        <Popup
          placement={placement}
          onClose={onClose}
          sku={currentSku}
          orderProductId={currentOrderProductID}
          orderProductPrice={currentOrderProductPrice}
          orderIncrementId={currentOrderIncrementId}
          currency={currentCurrency} // ✅ Add this line
          onVendorCostSelect={handlePopupVendorCostSelect}

        />
      )}
    </>
  );
};

export default OrderTable;
