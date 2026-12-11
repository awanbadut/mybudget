import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';

function getSecretKey(): Uint8Array {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('[auth] FATAL: JWT_SECRET environment variable is required in production.');
    }
    return new TextEncoder().encode('mybudget-dev-secret-jwt-key-local-only');
  }
  return new TextEncoder().encode(jwtSecret);
}

export interface SessionPayload {
  userId: string;
  username: string;
  name: string;
  role: 'user' | 'admin';
  impersonatorAdminId?: string;
  impersonatorAdminName?: string;
}

export async function requireAdmin(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session || session.role !== 'admin' || session.impersonatorAdminId) {
    throw new Error('Akses ditolak: Anda harus login sebagai Administrator.');
  }
  return session;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signToken(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getSecretKey());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) return null;
    return verifyToken(token);
  } catch {
    return null;
  }
}

export async function getUserId(): Promise<string> {
  const session = await getSession();
  if (session) return session.userId;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Sesi berakhir atau tidak terautentikasi. Silakan login kembali.');
  }
  // Fallback to dev user ONLY in non-production development
  const raw = process.env.DEV_USER_ID;
  if (!raw) return '00000000-0000-0000-0000-000000000001';
  return raw.trim().replace(/^[\"']|[\"']$/g, '');
}
