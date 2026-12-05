/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '../server/auth';

describe('login tokens', () => {
  it('round-trips and rejects tampering, wrong secret and expiry', async () => {
    const t = await signToken('user-1', 's3cret');
    expect(await verifyToken(t, 's3cret')).toBe('user-1');
    expect(await verifyToken(t, 'other')).toBeNull();
    const [h, , s] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', exp: 9e9 })).toString('base64url');
    expect(await verifyToken(`${h}.${forged}.${s}`, 's3cret')).toBeNull();
    expect(await verifyToken(t, 's3cret', Date.now() + 61 * 86400 * 1000)).toBeNull();
    expect(await verifyToken('garbage', 's3cret')).toBeNull();
  });
});
