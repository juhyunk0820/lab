import { lstat, open, realpath } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";

export async function outsideGit(path) {
  let parent = path;
  for (;;) {
    try {
      await lstat(parent + "/.git");
      throw new Error("PRIVATE_PATH_REQUIRED");
    } catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
    }
    const next = dirname(parent);
    if (next === parent) return;
    parent = next;
  }
}

export async function readText(path, limit, { privatePath = false, exactPath = false } = {}) {
  const actual = await realpath(path);
  if (exactPath && relative(resolve(path), actual) !== "") throw new Error("SOURCE_CHANGED");
  if (privatePath) await outsideGit(actual);
  if (!(await lstat(actual)).isFile()) throw new Error("INVALID_LOCAL_FILE");
  const file = await open(actual, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new Error("INVALID_LOCAL_FILE");
    const buffer = Buffer.alloc(info.size + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await file.read(buffer, size, buffer.length - size, size);
      if (bytesRead === 0) break;
      size += bytesRead;
    }
    if (size > info.size) throw new Error("INVALID_LOCAL_FILE");
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size));
  } finally {
    await file.close();
  }
}
