import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@resolveai/shared';
import { AppError } from './errors.js';

const TOKEN_TTL = '7d';
const BCRYPT_ROUNDS = 10;

export type AuthTokenPayload = {
  sub: string;
  email: string;
  role: UserRole;
};

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(500, 'INTERNAL_ERROR', 'JWT_SECRET is not configured');
  }
  return secret;
}

export function assertJwtSecretConfigured(): void {
  getJwtSecret();
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  passwordHash: string,
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: TOKEN_TTL });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (
      typeof decoded === 'string' ||
      !decoded.sub ||
      typeof decoded.sub !== 'string'
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }

    const email = decoded.email;
    const role = decoded.role;
    if (typeof email !== 'string' || typeof role !== 'string') {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }

    return {
      sub: decoded.sub,
      email,
      role: role as UserRole,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token');
  }
}
