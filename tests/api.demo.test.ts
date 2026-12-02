/**
 * Demo top-up: demo data seeded by an earlier version gains the places and care statuses
 * that newer features expect, without touching anything else.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { topUpDemo } from '../apps/api/src/db/seed.ts';
import {
  bearer,
  buildPatient,
  buildReferral,
  buildTriage,
  buildVisit,
  buildVitals,
  createTestContext,
  createTestUser,
  login,
  type TestContext,
} from './helpers/harness.ts';

let ctx: TestContext;

beforeEach(async () => {
  ctx = await createTestContext();
});

afterEach(async () => {
  await ctx.close();
});

/** A patient as an older app would have sent it: only the village. */
async function oldDemoPatient(chwId: string, token: string, localId: string, village: string, referralStatus: string) {
  const patient = buildPatient(chwId, { localId, village });
  await request(ctx.app).post('/api/v1/patients').set(bearer(token)).send(patient).expect(201);
  const visit = buildVisit(patient.id, chwId, { village });
  await request(ctx.app).post('/api/v1/visits').set(bearer(token)).send({
    visit,
    vitals: buildVitals(visit.id),
    triage: buildTriage(visit.id),
    referral: buildReferral(patient.id, visit.id, chwId, { status: referralStatus }),
  }).expect(201);
  return patient;
}

describe('topping up old demo data', () => {
  it('places demo villages and patients, adds statuses once, and leaves real records alone', async () => {
    const chw = await createTestUser(ctx.db, { username: 'chw1', role: 'CHW', village: 'Kiwoko' });
    await createTestUser(ctx.db, { username: 'nurse', role: 'NURSE' });
    const token = await login(ctx.app, 'chw1');

    const demo = [];
    for (let i = 1; i <= 12; i += 1) {
      demo.push(await oldDemoPatient(chw.id, token, `DEMO-${String(i).padStart(4, '0')}`, 'Kiwoko', 'COMPLETED'));
    }
    const real = await oldDemoPatient(chw.id, token, 'P-REAL', 'Kiwoko', 'COMPLETED');

    await topUpDemo(ctx.db, () => {});

    const place = await ctx.db.get<{ district: string; parish: string }>('SELECT district, parish FROM locations WHERE village = ?', ['Kiwoko']);
    expect(place).toMatchObject({ district: 'Nakaseke', parish: 'Kiwoko' });

    const demoRow = await ctx.db.get<{ district: string | null }>('SELECT district FROM patients WHERE id = ?', [demo[0].id]);
    expect(demoRow?.district).toBe('Nakaseke');
    const realRow = await ctx.db.get<{ district: string | null }>('SELECT district FROM patients WHERE id = ?', [real.id]);
    expect(realRow?.district).toBeNull();

    const count = async () => Number((await ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM patient_status_events'))?.n ?? 0);
    const first = await count();
    expect(first).toBeGreaterThan(0);
    const realStatuses = await ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM patient_status_events WHERE patient_id = ?', [real.id]);
    expect(Number(realStatuses?.n)).toBe(0);

    // A second start changes nothing.
    await topUpDemo(ctx.db, () => {});
    expect(await count()).toBe(first);
  });
});
