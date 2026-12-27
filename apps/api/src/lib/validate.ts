import type { ZodType } from 'zod';
import { AppError } from './errors.js';

export function parseWithSchema<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request', result.error.issues);
  }
  return result.data;
}
