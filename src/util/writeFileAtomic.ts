import process from "node:process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";

/**
 * Write `data` to `location` so that readers only ever see the old or the new content, never a
 * partial file: the data goes to a temp file in the same directory, is fsynced, then renamed over
 * the target. An interrupted or failed write leaves the existing file untouched, and concurrent
 * writes each replace the whole file.
 *
 * On Windows a rename over a file that another writer is replacing at the same moment, or that a
 * scanner has open, fails with `EPERM`, `EACCES` or `EBUSY`, so the rename is retried for about a
 * second before the error is thrown.
 *
 * A symlink at `location` is followed, so its target is replaced and the link is kept. An existing
 * file keeps its permission bits, and a new file is created owner-only (`0o600`). The temp file is
 * removed if any step fails.
 */
const RETRYABLE_RENAME_CODES = new Set(["EPERM", "EACCES", "EBUSY"]);
const RENAME_ATTEMPTS = 10;

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (attempt >= RENAME_ATTEMPTS || !RETRYABLE_RENAME_CODES.has(code)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 20));
    }
  }
}

export default async function writeFileAtomic(
  location: string,
  data: string,
): Promise<void> {
  let target = location;
  let mode = 0o600;
  try {
    target = await fs.realpath(location);
    mode = (await fs.stat(target)).mode & 0o777;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }

  const tempPath = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`,
  );
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(tempPath, "wx", mode);
    await handle.writeFile(data);
    // the umask may have narrowed the mode passed to open
    await handle.chmod(mode);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await renameWithRetry(tempPath, target);
  } catch (err) {
    await handle?.close().catch(() => {});
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw err;
  }
}
