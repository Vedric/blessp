import { Env } from '../../core/config/env';
import { demoShippingRates, type ShippingRate, type TaxLine, type provinces } from '../../core/config/commerce.schema';
import { ValidationError } from '../../core/errors/http.errors';

export function shippingRates(): ShippingRate[] { return Env.SHIPPING_RATES_JSON ?? demoShippingRates; }
export function quoteShipping(country: string, discountedSubtotalCents: number): number {
  const rate = shippingRates().find(item => item.country === country);
  if (!rate) throw new ValidationError('This delivery destination is not available.');
  if (!Number.isSafeInteger(discountedSubtotalCents) || discountedSubtotalCents < 0) throw new ValidationError('Invalid order subtotal.');
  return rate.freeThresholdCents !== null && discountedSubtotalCents >= rate.freeThresholdCents ? 0 : rate.feeCents;
}

export function quoteTaxes(province: string | undefined, discountedCents: number, shippingCents: number): TaxLine[] {
  const rules = Env.TAX_RULES_JSON;
  if (!rules) return [];
  const selected = province && rules[province as typeof provinces[number]];
  if (!Array.isArray(selected)) throw new ValidationError('Tax rules unavailable for this destination.');
  return selected.map(rule => {
    const base = discountedCents + (rule.taxShipping ? shippingCents : 0);
    // Thousandths of one percent. Round once per tax, to the nearest cent.
    const amountCents = Math.floor((base * rule.rateMilliPercent + 50000) / 100000);
    return { ...rule, amountCents };
  });
}
