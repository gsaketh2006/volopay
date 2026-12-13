import { z } from 'zod';

export const proposalStatusSchema = z.enum([
  'draft',
  'awaiting_approval',
  'changes_requested',
  'approved',
]);

export const scopeItemSchema = z.preprocess(
  (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return { title: trimmed, description: '' };
    }
    return val;
  },
  z.object({
    title: z.string().trim().min(1, 'Scope item title is required').max(200),
    description: z.string().trim().max(1000).optional().default(''),
  })
);

const stringListSchema = (fieldLabel: string) =>
  z.preprocess(
    (val) => {
      if (typeof val === 'string') {
        return val
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (Array.isArray(val)) {
        return val
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean);
      }
      return val;
    },
    z
      .array(z.string().trim().min(1).max(400))
      .min(1, `At least one ${fieldLabel} item is required`)
      .max(50)
  );

const optionalStringListSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return [];
    if (typeof val === 'string') {
      return val
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (Array.isArray(val)) {
      return val
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean);
    }
    return val;
  },
  z.array(z.string().trim().min(1).max(400)).max(50).default([])
);

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254)
  .refine(
    (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    'Client email must be a valid email address'
  )
  .optional()
  .default('');

export const proposalInputSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  client_name: z.string().trim().min(2, 'Client name is required').max(150),
  client_email: optionalEmailSchema,
  overview: z.string().trim().min(10, 'Project overview must be at least 10 characters').max(5000),
  objectives: stringListSchema('objective'),
  scope_items: z
    .array(scopeItemSchema)
    .min(1, 'At least one scope item is required')
    .max(50),
  deliverables: stringListSchema('deliverable'),
  exclusions: optionalStringListSchema,
  duration: z.string().trim().min(1, 'Project duration is required').max(120),
  budget: z.coerce
    .number({ invalid_type_error: 'Budget must be a number' })
    .finite('Budget must be a finite number')
    .nonnegative('Budget cannot be negative')
    .max(1_000_000_000, 'Budget exceeds maximum allowed value'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g. INR, USD)')
    .default('INR'),
  payment_terms: z
    .string()
    .trim()
    .min(3, 'Payment terms are required')
    .max(1000),
  additional_terms: z.string().trim().max(3000).optional().default(''),
});

export const proposalPatchSchema = proposalInputSchema.partial();

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required').max(200),
});

export const clientResponseSchema = z.object({
  decision: z.enum(['approved', 'changes_requested']),
  feedback: z.string().trim().max(2000).optional().default(''),
  responder_name: z.string().trim().max(120).optional().default(''),
});

export type ProposalInput = z.infer<typeof proposalInputSchema>;
export type ProposalPatchInput = z.infer<typeof proposalPatchSchema>;
export type ClientResponseInput = z.infer<typeof clientResponseSchema>;
