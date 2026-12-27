import { Env } from '../../src/core/config/env';
import { ShippingRatesJsonSchema, TaxRulesJsonSchema, provinces } from '../../src/core/config/commerce.schema';
import { quoteShipping, quoteTaxes } from '../../src/features/commerce/commerce.service';
import { orderConfirmationPayload } from '../../src/features/orders/order.emails';
const original = Env.SHIPPING_RATES_JSON;
const originalTaxes = Env.TAX_RULES_JSON;
afterEach(() => { Env.SHIPPING_RATES_JSON = original; Env.TAX_RULES_JSON = originalTaxes; });
it('limits default delivery to Canada while keeping demonstration rates', () => {
  Env.SHIPPING_RATES_JSON = undefined;
  expect(quoteShipping('CA', 9999)).toBe(995);
  expect(quoteShipping('CA', 10000)).toBe(0);
  for (const country of ['US', 'FR', 'GB']) {
    expect(() => quoteShipping(country, 10000)).toThrow('destination');
  }
});
it('quotes each destination using post-discount subtotals and nullable free thresholds', () => {
  Env.SHIPPING_RATES_JSON = [{ country: 'CA', feeCents: 750, freeThresholdCents: 10000 }, { country: 'FR', feeCents: 2400, freeThresholdCents: null }];
  expect(quoteShipping('CA', 9999)).toBe(750); expect(quoteShipping('CA', 10000)).toBe(0);
  expect(quoteShipping('FR', 100000)).toBe(2400);
  expect(() => quoteShipping('US', 10000)).toThrow('destination');
  expect(() => quoteShipping('CA', -1)).toThrow('subtotal');
});
it.each(['invalid-json', '[]', '[{"country":"CA","feeCents":-1,"freeThresholdCents":null}]', '[{"country":"ca","feeCents":0,"freeThresholdCents":null}]', '[{"country":"CA","feeCents":1.5,"freeThresholdCents":null}]', '[{"country":"CA","feeCents":0,"freeThresholdCents":null,"tax":15}]', '[{"country":"CA","feeCents":0,"freeThresholdCents":null},{"country":"CA","feeCents":20,"freeThresholdCents":null}]'])('rejects invalid shipping configuration: %s', value => {
  expect(ShippingRatesJsonSchema.safeParse(value).success).toBe(false);
});
it('permits explicit free shipping and no free threshold', () => {
  expect(ShippingRatesJsonSchema.parse('[{"country":"CA","feeCents":0,"freeThresholdCents":null}]')).toEqual([{ country: 'CA', feeCents: 0, freeThresholdCents: null }]);
});
it.each(['en', 'fr'] as const)('renders the order confirmation in %s with CAD and escaped customer data', locale => {
  const payload = orderConfirmationPayload({ locale, orderId: 'order-id', orderNumber: 'ORDER123', customerEmail: 'customer@example.com', customerName: '<img src=x>', items: [{ name: '<script>name</script>', quantity: 2, unitPriceCents: 1500 }], subtotalCents: 3000, discountCents: 100, shippingCents: 995, totalCents: 3895, couponCode: '<coupon>', shippingAddress: { city: '<City>', country: 'CA' } });
  expect(payload.html).toContain(`<html lang="${locale}">`); expect(payload.html).toContain('CAD');
  expect(payload.subject).toContain(locale === 'fr' ? 'Confirmation de commande' : 'Order Confirmation');
  expect(payload.html).toContain(locale === 'fr' ? 'Sous-total' : 'Subtotal');
  expect(payload.html).toContain('&lt;img src=x&gt;'); expect(payload.html).not.toContain('<script>');
  expect(payload.html).not.toContain('You will receive a shipping confirmation');
});

describe('Canadian tax table', () => {
  const regions = Object.fromEntries(provinces.map(region => [region, []]));
  const federal = { code: 'GST', rateMilliPercent: 5000, taxShipping: true };
  it('distinguishes an approved empty schedule from an unknown province', () => {
    Env.TAX_RULES_JSON = TaxRulesJsonSchema.parse(JSON.stringify({ ...regions, QC: [federal] }));
    for (const region of provinces) {
      expect(quoteTaxes(region, 9, 1)).toEqual(region === 'QC' ? [{ ...federal, amountCents: 1 }] : []);
    }
    expect(quoteTaxes('QC', 9, 0)[0].amountCents).toBe(0);
    expect(() => quoteTaxes(undefined, 9, 1)).toThrow('destination');
  });
  it.each([
    [federal, federal], [{ ...federal, code: 'HST' }, federal], [{ ...federal, code: 'TAX' }],
    [{ ...federal, rateMilliPercent: 12.5 }], [{ ...federal, rateMilliPercent: -1 }],
    [{ ...federal, taxShipping: undefined }], [{ ...federal, unknown: false }],
  ])('rejects invalid tax combinations %#', (...rules) => {
    expect(TaxRulesJsonSchema.safeParse(JSON.stringify({ ...regions, ON: rules })).success).toBe(false);
  });
  it('rejects malformed or additional destinations', () => {
    for (const raw of ['{', JSON.stringify({ ...regions, US: [] })]) {
      expect(TaxRulesJsonSchema.safeParse(raw).success).toBe(false);
    }
  });
  it('renders the confirmed tax names, rates and amounts on French receipts', () => {
    const mail = orderConfirmationPayload({
      locale: 'fr', orderId: 'ref', customerEmail: 'test@example.com', customerName: 'Test',
      items: [], subtotalCents: 10000, discountCents: 0, couponCode: null, totalCents: 11498,
      taxLines: [{ ...federal, code: 'GST', amountCents: 500 }, { code: 'QST', rateMilliPercent: 9975, taxShipping: true, amountCents: 998 }],
      shippingAddress: { city: 'Montréal', province: 'QC', country: 'CA' },
    });
    expect(mail.html).toContain('TPS (5 %)');
    expect(mail.html).toContain('TVQ (9,975 %)');
    expect(mail.html).toMatch(/9,98\s*CAD/);
    expect(mail.html).toMatch(/114,98\s*CAD/);
  });
});
