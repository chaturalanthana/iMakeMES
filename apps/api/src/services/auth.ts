import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT, type JWK } from 'jose';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { factories, roleAssignments, rolePermissions, roles, users } from '../db/schema.js';
import { one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import type { PoolClient } from 'pg';

const db = drizzle(pool, { schema: { users, roles, rolePermissions, roleAssignments, factories } });

export type Assignment = { scopeType: string; scopeId: string | null };
export type Actor = {
  id: string;
  kind: 'user' | 'integration';
  name: string;
  permissions: string[];
  assignments: Assignment[];
};

const secret = new TextEncoder().encode(config.jwtSecret);

export async function hashSecret(value: string) {
  return argon2.hash(value);
}

export async function signUser(userId: string) {
  return new SignJWT({ kind: 'user' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(secret);
}

export async function login(email: string, password: string) {
  const client = await pool.connect();
  try {
    const row = await one<{ id: string; name: string; password_hash: string; pin_hash: string | null; status: string }>(
      client,
      'SELECT id, name, password_hash, pin_hash, status FROM core.users WHERE lower(email) = lower($1)',
      [email],
    );
    if (!row || row.status !== 'active' || !(await argon2.verify(row.password_hash, password))) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
    }
    const token = await signUser(row.id);
    return { token, user: { id: row.id, name: row.name, email } };
  } finally {
    client.release();
  }
}

export async function loginPin(email: string, pin: string) {
  const client = await pool.connect();
  try {
    const row = await one<{ id: string; name: string; pin_hash: string | null; status: string }>(
      client,
      'SELECT id, name, pin_hash, status FROM core.users WHERE lower(email) = lower($1)',
      [email],
    );
    if (!row || row.status !== 'active' || !row.pin_hash || !(await argon2.verify(row.pin_hash, pin))) {
      throw new AppError(401, 'UNAUTHENTICATED', 'PIN is incorrect');
    }
    const token = await signUser(row.id);
    return { token, user: { id: row.id, name: row.name, email } };
  } finally {
    client.release();
  }
}

export async function actorFromToken(token: string): Promise<Actor> {
  try {
    const { payload } = await jwtVerify(token, secret);
    const kind = payload.kind === 'integration' ? 'integration' : 'user';
    const id = String(payload.sub);
    if (kind === 'integration') {
      return {
        id,
        kind,
        name: String(payload.name ?? 'integration'),
        permissions: Array.isArray(payload.scopes) ? payload.scopes.map(String) : [],
        assignments: [{ scopeType: 'global', scopeId: null }],
      };
    }
    const client = await pool.connect();
    try {
      const user = await one<{ name: string; status: string }>(client, 'SELECT name, status FROM core.users WHERE id = $1', [id]);
      if (!user || user.status !== 'active') throw new AppError(401, 'UNAUTHENTICATED', 'Session is no longer valid');
      const permissions = await client.query<{ permission: string }>(
        `SELECT DISTINCT rp.permission
         FROM core.role_assignments ra
         JOIN core.role_permissions rp ON rp.role_id = ra.role_id
         WHERE ra.user_id = $1`,
        [id],
      );
      const assignments = await client.query<{ scope_type: string; scope_id: string | null }>(
        'SELECT scope_type, scope_id FROM core.role_assignments WHERE user_id = $1',
        [id],
      );
      return {
        id,
        kind,
        name: user.name,
        permissions: permissions.rows.map((row) => row.permission),
        assignments: assignments.rows.map((row) => ({ scopeType: row.scope_type, scopeId: row.scope_id })),
      };
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(401, 'UNAUTHENTICATED', 'Session is no longer valid');
  }
}

export function assertPermission(actor: Actor, permission: string) {
  if (!actor.permissions.includes(permission)) {
    throw new AppError(403, 'FORBIDDEN', `Missing permission ${permission}`);
  }
}

export function covers(actor: Actor, target: { factoryId?: string | null; shopfloorId?: string | null; workstationId?: string | null; machineId?: string | null }) {
  return actor.assignments.some((assignment) => {
    if (assignment.scopeType === 'global') return true;
    if (assignment.scopeType === 'factory') return assignment.scopeId === target.factoryId;
    if (assignment.scopeType === 'shopfloor') return assignment.scopeId === target.shopfloorId;
    if (assignment.scopeType === 'workstation') return assignment.scopeId === target.workstationId;
    if (assignment.scopeType === 'machine') return assignment.scopeId === target.machineId;
    return false;
  });
}

export async function listFactoriesDrizzle() {
  return db.select().from(factories).orderBy(factories.code);
}

export async function ensureSigningKey(client: PoolClient) {
  const existing = await one<{ public_jwk: JWK; private_jwk: JWK }>(
    client,
    "SELECT public_jwk, private_jwk FROM core.signing_keys WHERE id = 'offline'",
  );
  if (existing) return existing;
  const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
  const publicJwk = await exportJWK(publicKey);
  const privateJwk = await exportJWK(privateKey);
  await client.query('INSERT INTO core.signing_keys (id, public_jwk, private_jwk) VALUES ($1, $2, $3)', [
    'offline',
    publicJwk,
    privateJwk,
  ]);
  return { public_jwk: publicJwk, private_jwk: privateJwk };
}

export async function issueOfflinePolicy(actor: Actor, deviceId: string, hours = config.offlinePolicyHours) {
  const life = Math.min(Math.max(hours, 1), 72);
  return withTx(async (client) => {
    const device = await one<{ id: string; factory_id: string; status: string }>(
      client,
      'SELECT id, factory_id, status FROM core.devices WHERE id = $1',
      [deviceId],
    );
    if (!device || device.status !== 'active') throw new AppError(404, 'NOT_FOUND', 'Device was not found');
    if (!covers(actor, { factoryId: device.factory_id })) throw new AppError(403, 'FORBIDDEN', 'Device is outside your scope');
    const keys = await ensureSigningKey(client);
    const expiresAt = new Date(Date.now() + life * 3600_000).toISOString();
    const id = randomUUID();
    const payload = {
      id,
      userId: actor.id,
      deviceId,
      permissions: actor.permissions,
      assignments: actor.assignments,
      expiresAt,
    };
    const privateKey = await importJWK(keys.private_jwk, 'EdDSA');
    const signature = await new SignJWT(payload)
      .setProtectedHeader({ alg: 'EdDSA' })
      .setSubject(actor.id)
      .setExpirationTime(Math.floor(new Date(expiresAt).getTime() / 1000))
      .sign(privateKey);
    await client.query(
      `INSERT INTO core.offline_policies (id, user_id, device_id, expires_at, payload, signature)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, actor.id, deviceId, expiresAt, payload, signature],
    );
    return { policy: payload, signature, publicKey: keys.public_jwk };
  });
}

export async function signIntegrationToken(clientId: string, scopes: string[], name: string, id: string) {
  return new SignJWT({ kind: 'integration', scopes, name })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secret);
}

void eq;
