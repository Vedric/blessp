import { z } from 'zod';
import { canadianPostalIssue, provinceCodes } from '../../shared/canada-postal';

const required = (max: number) => z.string().trim().min(1).max(max);

export const addressFields = {
  firstName: required(100),
  lastName: required(100),
  phone: z.string().trim().max(30).optional(),
  addressLine1: required(200),
  addressLine2: z.string().trim().max(200).optional(),
  city: required(100),
  postalCode: required(20),
  province: z.string().trim().max(100).optional(),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
};

const postalMessages = {
  format: 'Enter a Canadian postal code, for example H2X 1Y4.',
  unknown: 'We cannot confirm the province or territory for this postal code. Please contact support.',
  mismatch: 'The postal code must match the province or territory.',
};

export function normalizeAddress<T extends { country: string; province?: string; postalCode: string }>(
  address: T, ctx: z.RefinementCtx,
): T {
  if (address.country !== 'CA') return address;
  const province = address.province?.toUpperCase();
  const code = address.postalCode.toUpperCase();
  if (!provinceCodes.has(province ?? '')) {
    ctx.addIssue({ code: 'custom', path: ['province'], message: 'Enter the two-letter province or territory code.' });
  }
  const issue = canadianPostalIssue(code, province);
  if (issue) ctx.addIssue({ code: 'custom', path: ['postalCode'], message: postalMessages[issue] });
  return { ...address, province, postalCode: code.slice(0, 3) + ' ' + code.slice(-3) };
}

export const addressSchema = z.strictObject(addressFields).transform(normalizeAddress);
