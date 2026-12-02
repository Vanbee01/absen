import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { createCompanyWorkspaceDatabase, getDb } from './database.ts';
import { runWithCompanyContext } from './tenant-context.ts';

const ids = [97031, 97032];
const dbs = ids.map((id, index) =>
  createCompanyWorkspaceDatabase(id, `Isolated Company ${index + 1}`, '2026-12-03T00:00:00.000Z'),
);

after(() => {
  for (let index = 0; index < ids.length; index += 1) {
    try { dbs[index].close(); } catch { /* already closed */ }
    const file = path.resolve(process.cwd(), '.data', 'companies', `company-${ids[index]}.db`);
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(file + suffix, { force: true });
    }
    fs.rmSync(path.resolve(process.cwd(), '.data', 'companies', String(ids[index])), {
      recursive: true,
      force: true,
    });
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
