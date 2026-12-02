import { AsyncLocalStorage } from 'node:async_hooks';

const companyContext = new AsyncLocalStorage<number>();

export function runWithCompanyContext<T>(companyId: number, callback: () => T): T {
  if (!Number.isSafeInteger(companyId) || companyId < 1) {
    throw new Error('ID perusahaan tidak valid.');
  }
  return companyContext.run(companyId, callback);
}

export function getCompanyContext(): number {
  return companyContext.getStore() ?? 1;
}
