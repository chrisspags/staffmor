import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BUILD_EDITION, isPaidBuild } from '../src/build-edition.mjs';
import { PAID_OFFICE } from '../src/features.mjs';
import { DEFAULT_SERVICE_URL } from '../src/service.mjs';
import { SOURCES } from '../src/intake.mjs';
import { createApprovedProfileRepository } from '../src/catalog/approved-profile-distribution.mjs';
import { Workspace } from '../src/store.mjs';
import { initializeOrganization } from '../src/initializer.mjs';
import { getPilotUsageConfig, computeWeeklyUsage } from '../src/pilot-usage.mjs';
import { listHarnesses } from '../src/harnesses.mjs';
import { pickCrossVendorReviewer } from '../src/owner-items.mjs';

test('AGPL-3.0 open-source invariants: OSS edition, AGPL-3.0-only license, free local loop, local-only defaults, verified public catalog, opt-in usage OFF', async () => {
  assert.equal(BUILD_EDITION, 'oss');
  assert.equal(isPaidBuild(), false);
  assert.ok(!PAID_OFFICE.includes('assistant.bridge'), 'local bridge is free in OSS');
  assert.equal(DEFAULT_SERVICE_URL, '');
  assert.deepEqual(SOURCES, []);
  const lic = fs.readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');
  assert.ok(lic.includes('GNU AFFERO GENERAL PUBLIC LICENSE'), 'LICENSE must be full GNU AGPL-3.0');
  assert.ok(lic.includes('Version 3, 19 November 2007'), 'LICENSE must be AGPL version 3');
  const pkgJson = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkgJson.license, 'AGPL-3.0-only');
  assert.ok(fs.existsSync(new URL('../install-mac.sh', import.meta.url)));

  const cat = JSON.parse(fs.readFileSync(new URL('../src/catalog/runtime/catalog.json', import.meta.url), 'utf8'));
  assert.ok(cat.entries.length >= 80, `expected >=80 public skills, got ${cat.entries.length}`);
  const repo = createApprovedProfileRepository({ fetchImpl: async () => { throw new Error("offline"); } });
  const first = cat.entries[0];
  const loaded = await repo.loadSelected(cat, first.publicId);
  assert.equal(loaded.distribution.state, 'BUNDLED_OFFLINE');
  assert.ok(loaded.profileText.length > 50);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staffmor-oss-smoke-'));
  const ws = new Workspace(dir);
  try {
    const store = initializeOrganization(ws, { templateId: 'company-starter', name: 'Open Core Org' });
    const snap = store.snapshot();
    assert.ok(snap.seats.length >= 2);
    assert.ok(snap.channels.length >= 1);
    assert.equal(getPilotUsageConfig(store).optIn, false, "usage reporting must default OFF");
    const weekly = computeWeeklyUsage(store, { days: 7 });
    assert.equal(weekly.format, 'staffmor.weekly-usage');
    assert.deepEqual(listHarnesses(store), []);
    const sA = store.addSeat({ name: 'BuilderA', job: 'Build', platform: 'claude' });
    const sB = store.addSeat({ name: 'CriticB', job: 'Review', platform: 'chatgpt' });
    const picked = pickCrossVendorReviewer(store, { authorSeatId: sA.id });
    assert.equal(picked.seat.id, sB.id);
  } finally {
    ws.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
