import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, spyOn, test } from "bun:test";
import writeFileAtomic from "../../src/util/writeFileAtomic.ts";

async function makeFolder(): Promise<string> {
  return fs.mkdtemp(path.join(tmpdir(), "atomic-"));
}

describe("writeFileAtomic", () => {
  test("creates a new file owner-only", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "config.json");
    await writeFileAtomic(location, "{}");
    expect(await fs.readFile(location, "utf-8")).toEqual("{}");
    if (process.platform !== "win32") {
      expect((await fs.stat(location)).mode & 0o777).toEqual(0o600);
    }
    expect(await fs.readdir(folder)).toEqual(["config.json"]);
  });

  test("replaces a longer file completely and keeps its mode", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "config.json");
    await fs.writeFile(location, JSON.stringify({ a: "x".repeat(1000) }));
    await fs.chmod(location, 0o640);
    await writeFileAtomic(location, '{"a":1}');
    expect(await fs.readFile(location, "utf-8")).toEqual('{"a":1}');
    if (process.platform !== "win32") {
      expect((await fs.stat(location)).mode & 0o777).toEqual(0o640);
    }
  });

  test("concurrent writes leave exactly one complete version", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "config.json");
    const versions = Array.from({ length: 20 }, (_, i) =>
      JSON.stringify({ i, padding: "x".repeat((20 - i) * 500) }, null, 2),
    );
    await Promise.all(versions.map((text) => writeFileAtomic(location, text)));
    const written = await fs.readFile(location, "utf-8");
    expect(versions).toContain(written);
    expect(await fs.readdir(folder)).toEqual(["config.json"]);
  });

  test.skipIf(process.platform === "win32")(
    "writes through a symlink and keeps the link",
    async () => {
      const folder = await makeFolder();
      const target = path.join(folder, "real.json");
      const link = path.join(folder, "link.json");
      await fs.writeFile(target, "old");
      await fs.symlink(target, link);
      await writeFileAtomic(link, "new");
      expect((await fs.lstat(link)).isSymbolicLink()).toBeTrue();
      expect(await fs.readFile(target, "utf-8")).toEqual("new");
    },
  );

  test("a failed write leaves the existing target and no temp file", async () => {
    const folder = await makeFolder();
    // renaming a file over a non-empty directory fails
    const location = path.join(folder, "config.json");
    await fs.mkdir(location);
    await fs.writeFile(path.join(location, "keep"), "keep");
    await expect(writeFileAtomic(location, "{}")).rejects.toThrow();
    expect(await fs.readdir(folder)).toEqual(["config.json"]);
    expect(await fs.readdir(location)).toEqual(["keep"]);
  });

  test("retries a rename that fails with EPERM, EACCES or EBUSY", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "config.json");
    await fs.writeFile(location, "old");
    const rename = fs.rename;
    let calls = 0;
    const spy = spyOn(fs, "rename").mockImplementation(async (from, to) => {
      calls++;
      if (calls <= 3) {
        throw Object.assign(new Error("busy"), {
          code: ["EPERM", "EACCES", "EBUSY"][calls - 1],
        });
      }
      return rename(from, to);
    });
    try {
      await writeFileAtomic(location, "new");
    } finally {
      spy.mockRestore();
    }
    expect(calls).toEqual(4);
    expect(await fs.readFile(location, "utf-8")).toEqual("new");
    expect(await fs.readdir(folder)).toEqual(["config.json"]);
  });

  test("gives up on a rename that keeps failing and removes the temp file", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "config.json");
    await fs.writeFile(location, "old");
    let calls = 0;
    const spy = spyOn(fs, "rename").mockImplementation(async () => {
      calls++;
      throw Object.assign(new Error("locked"), { code: "EPERM" });
    });
    try {
      await expect(writeFileAtomic(location, "new")).rejects.toThrow("locked");
    } finally {
      spy.mockRestore();
    }
    expect(calls).toEqual(10);
    expect(await fs.readFile(location, "utf-8")).toEqual("old");
    expect(await fs.readdir(folder)).toEqual(["config.json"]);
  });

  test("fails when the directory does not exist", async () => {
    const folder = await makeFolder();
    const location = path.join(folder, "missing", "config.json");
    await expect(writeFileAtomic(location, "{}")).rejects.toThrow();
  });
});
