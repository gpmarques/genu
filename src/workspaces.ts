import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type StoreRef = { key: string; file: string };

export function stateRoot(home: string) { return resolve(home, '.local/state/genu/workspaces'); }
export function workspaceKey(folder: string) { return createHash('sha256').update(folder).digest('hex'); }

export function existingStateRoot(home: string): string | undefined {
  const path = stateRoot(home);
  try { return realpathSync(path); }
  catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT') ||
        lstatSync(path, { throwIfNoEntry: false })) throw error;
  }
}

export class UnsafeStore extends Error {
  constructor() {
    super('Genu cannot use this workspace store path. Keep the files unchanged and see Saved work in the Genu README.');
  }
}

export function checkStore(file: string) {
  const directory = dirname(file);
  if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory() || realpathSync(directory) !== directory) throw new UnsafeStore();
  let exists = false;
  for (const database of [file, `${file}.owner.sqlite`]) {
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      const path = database + suffix;
      const entry = lstatSync(path, { throwIfNoEntry: false });
      if (entry && (!entry.isFile() || entry.nlink !== 1 || (suffix === '' && realpathSync(path) !== path))) throw new UnsafeStore();
      if (database === file && suffix === '') exists = entry !== undefined;
    }
  }
  return exists;
}
