import { z } from 'zod';

export const UpdateUserSchema = z.object({
  locale: z.enum(['en', 'fr']).optional(),
  currentPassword: z.string().max(128).optional(),
  mfaToken: z.string().min(6).max(20).optional(),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email('A valid email address is required.').max(254).toLowerCase().optional(),
}).strict();

export const ChangePasswordSchema = z.object({
  mfaToken: z.string().min(6).max(20).optional(),
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(12, 'New password must be at least 12 characters long.')
    .max(128, 'New password must not exceed 128 characters.')
    .regex(/[A-Z]/, 'New password must contain at least one uppercase letter.')
    .regex(/[0-9]/, 'New password must contain at least one number.'),
}).strict();

export const DeleteAccountSchema = z.object({
  password: z.string().min(1, 'Password confirmation is required.').optional(),
  mfaToken: z.string().min(6).max(20).optional(),
}).strict();

export const UpdateEmailPreferencesSchema = z.object({
  orderUpdates: z.boolean().optional(),
  promotions: z.boolean().optional(),
  newsletter: z.boolean().optional(),
  loyaltyAlerts: z.boolean().optional(),
}).strict();
