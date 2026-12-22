import { describe, it, expect } from 'vitest';
import { COMPETITOR_EXPORT_COLUMNS, competitorExportFields } from '../competitorExportFields';

// The Items screen Excel exports carry the price and product link of the
// competitors whose scrapers store a link (Niagara Jeeps, MyTruckPoint, Off-Road.ca,
// Truck Part Superstore),
// each matched by its exact competitor name.

const competitorProduct = (name, price, url) => ({ competitor: { name }, competitor_price: price, product_url: url });

describe('COMPETITOR_EXPORT_COLUMNS', () => {
  it('declares price and URL for Niagara Jeeps, MyTruckPoint, Off-Road.ca, Truck Part Superstore, Four Wheel Freedom, Big Country Customs and West Coast Off Roaders, in that order', () => {
    expect(COMPETITOR_EXPORT_COLUMNS).toEqual([
      { header: 'Niagara Jeeps Price', key: 'niagara_price' },
      { header: 'Niagara Jeeps URL', key: 'niagara_url' },
      { header: 'MyTruckPoint Price', key: 'mytruckpoint_price' },
      { header: 'MyTruckPoint URL', key: 'mytruckpoint_url' },
      { header: 'Off-Road.ca Price', key: 'offroad_price' },
      { header: 'Off-Road.ca URL', key: 'offroad_url' },
      { header: 'Truck Part Superstore Price', key: 'tps_price' },
      { header: 'Truck Part Superstore URL', key: 'tps_url' },
      { header: 'Four Wheel Freedom Price', key: 'fwf_price' },
      { header: 'Four Wheel Freedom URL', key: 'fwf_url' },
      { header: 'Big Country Customs Price', key: 'bcc_price' },
      { header: 'Big Country Customs URL', key: 'bcc_url' },
      { header: 'West Coast Off Roaders Price', key: 'wco_price' },
      { header: 'West Coast Off Roaders URL', key: 'wco_url' },
    ]);
  });
});

describe('competitorExportFields', () => {
  it('takes price and link from the competitor row named Niagara Jeeps', () => {
    const product = {
      competitorProducts: [
        competitorProduct('TDOT', 99, 'https://www.tdotperformance.ca/x'),
        competitorProduct('Niagara Jeeps', 881.49, 'https://niagarajeeps.ca/products/go-rhino-dominator-d1-side-steps'),
      ],
    };
    expect(competitorExportFields(product)).toMatchObject({
      niagara_price: 881.49,
      niagara_url: 'https://niagarajeeps.ca/products/go-rhino-dominator-d1-side-steps',
    });
  });

  it('takes price and link from the competitor row named MyTruckPoint, never from another competitor', () => {
    const product = {
      competitorProducts: [
        competitorProduct('Niagara Jeeps', 881.49, 'https://niagarajeeps.ca/products/a'),
        competitorProduct('MyTruckPoint', 899.99, 'https://www.mytruckpoint.ca/products/warn-1'),
      ],
    };
    expect(competitorExportFields(product)).toEqual({
      niagara_price: 881.49,
      niagara_url: 'https://niagarajeeps.ca/products/a',
      mytruckpoint_price: 899.99,
      mytruckpoint_url: 'https://www.mytruckpoint.ca/products/warn-1',
      offroad_price: undefined,
      offroad_url: undefined,
      tps_price: undefined,
      tps_url: undefined,
      fwf_price: undefined,
      fwf_url: undefined,
      bcc_price: undefined,
      bcc_url: undefined,
      wco_price: undefined,
      wco_url: undefined,
    });
  });

  it('takes price and link from the competitor row named exactly Off-Road.ca', () => {
    const product = {
      competitorProducts: [
        competitorProduct('off-road', 1, 'https://example.com/wrong-name'),
        competitorProduct('Off-Road.ca', 1038.95, 'https://off-road.ca/products/arb-1'),
      ],
    };
    expect(competitorExportFields(product)).toMatchObject({
      offroad_price: 1038.95,
      offroad_url: 'https://off-road.ca/products/arb-1',
    });
  });

  it('takes price and link from the competitor row named exactly Truck Part Superstore', () => {
    const product = {
      competitorProducts: [
        competitorProduct('MyTruckPoint', 899.99, 'https://www.mytruckpoint.ca/products/warn-1'),
        competitorProduct('Truck Part Superstore', 912.5, 'https://www.truckpartsuperstore.ca/products/warn-100970'),
      ],
    };
    expect(competitorExportFields(product)).toMatchObject({
      mytruckpoint_price: 899.99,
      tps_price: 912.5,
      tps_url: 'https://www.truckpartsuperstore.ca/products/warn-100970',
    });
  });

  it('takes price and link from the MetalCloak competitors, each by its exact name', () => {
    const product = {
      competitorProducts: [
        competitorProduct('Four Wheel Freedom', 130, 'https://fourwheelfreedom.com/products/7043'),
        competitorProduct('Big Country Customs', 146.99, 'https://www.bigcountrycustoms.com/shop/p/7043'),
        competitorProduct('West Coast Off Roaders', 130, 'https://westcoastoffroaders.com/products/metalcloak-7043'),
        competitorProduct('West Coast', 1, 'https://example.com/wrong-name'),
      ],
    };
    expect(competitorExportFields(product)).toMatchObject({
      fwf_price: 130,
      fwf_url: 'https://fourwheelfreedom.com/products/7043',
      bcc_price: 146.99,
      bcc_url: 'https://www.bigcountrycustoms.com/shop/p/7043',
      wco_price: 130,
      wco_url: 'https://westcoastoffroaders.com/products/metalcloak-7043',
    });
  });

  it('leaves the cells empty when a competitor has no row for the product', () => {
    const empty = {
      niagara_price: undefined, niagara_url: undefined, mytruckpoint_price: undefined, mytruckpoint_url: undefined,
      offroad_price: undefined, offroad_url: undefined, tps_price: undefined, tps_url: undefined,
      fwf_price: undefined, fwf_url: undefined, bcc_price: undefined, bcc_url: undefined, wco_price: undefined, wco_url: undefined,
    };
    expect(competitorExportFields({ competitorProducts: [competitorProduct('TDOT', 99, null)] })).toEqual(empty);
    expect(competitorExportFields({})).toEqual(empty);
  });
});
