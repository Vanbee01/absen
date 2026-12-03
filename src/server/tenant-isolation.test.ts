import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { createCompanyWorkspaceDatabase, getDb } from './database.ts';
import { runWithCompanyContext } from './tenant-context.ts';
import { deletePrivateAssets, resolvePrivateAsset, saveAttendancePhoto } from './storage.ts';

const ids = [97031, 97032];
const dbs = ids.map((id, index) =>
  createCompanyWorkspaceDatabase(id, `Isolated Company ${index + 1}`, '2026-12-03T00:00:00.000Z'),
);

after(() => {
  for (let index = 0; index < ids.length; index += 1) {
    try { dbs[index].close(); } catch { /* already closed */ }
    const dataDir = path.resolve(process.env.APP_DATA_DIR || path.resolve(process.cwd(), '.data'));
    const file = path.resolve(dataDir, 'companies', `company-${ids[index]}.db`);
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(file + suffix, { force: true });
    }
    fs.rmSync(path.resolve(dataDir, 'companies', String(ids[index])), {
      recursive: true,
      force: true,
    });
  }
});

test('private uploads resolve only inside the company workspace that created them', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7u8AAAAASUVORK5CYII=';
  const filename = runWithCompanyContext(ids[0], () => saveAttendancePhoto(png));
  try {
    assert.ok(runWithCompanyContext(ids[0], () => resolvePrivateAsset('photo', filename)));
    assert.equal(runWithCompanyContext(ids[1], () => resolvePrivateAsset('photo', filename)), null);
  } finally {
    runWithCompanyContext(ids[0], () => deletePrivateAssets('photo', [filename]));
  }
});

test('company request context selects a distinct SQLite database per workspace', async () => {
  await runWithCompanyContext(ids[0], async () => {
    const db = getDb();
    db.prepare('UPDATE company_settings SET company_name = ? WHERE id = 1').run('Workspace Alpha');
    await Promise.resolve();
    assert.equal(
      (getDb().prepare('SELECT company_name FROM company_settings WHERE id = 1').get() as { company_name: string }).company_name,
      'Workspace Alpha',
    );
  });

  await runWithCompanyContext(ids[1], () => {
    const db = getDb();
    assert.equal(
      (db.prepare('SELECT company_name FROM company_settings WHERE id = 1').get() as { company_name: string }).company_name,
      'Isolated Company 2',
    );
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM employees').get() as { count: number }).count,
      0,
    );
  });

  await runWithCompanyContext(ids[0], () => {
    assert.equal(
      (getDb().prepare('SELECT company_name FROM company_settings WHERE id = 1').get() as { company_name: string }).company_name,
      'Workspace Alpha',
    );
  });
});
