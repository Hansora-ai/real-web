// A small ZIP reader for the model ZIP that KIE returns (stored or deflated files; no encryption, no ZIP64).
// Paths are cleaned (no folders above the ZIP, no hidden macOS files) and sizes are capped.
import zlib from "node:zlib";

const EOCD = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50;

export function cleanPath(name) {
  const parts = String(name || "").replace(/\\/g, "/").split("/").filter((p) => p && p !== ".");
  if (!parts.length || parts.some((p) => p === ".." || p.startsWith("._")) || parts[0] === "__MACOSX") return "";
  return parts.map((p) => p.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 120)).join("/");
}

// → [{ path, bytes }]. Throws on a broken, encrypted or too large ZIP.
export function unzip(buffer, { maxFiles = 200, maxBytes = 400 * 1024 * 1024 } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === EOCD) { end = i; break; }
  }
  if (end < 0) throw new Error("zip_invalid");
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw new Error("zip64_unsupported");
  if (count > maxFiles) throw new Error("zip_too_many_files");
  const files = [];
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== CENTRAL) throw new Error("zip_invalid");
    const flags = buf.readUInt16LE(at + 8), method = buf.readUInt16LE(at + 10);
    const packed = buf.readUInt32LE(at + 20), size = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString(flags & 0x800 ? "utf8" : "latin1", at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    const path = cleanPath(name);
    if (!path) continue;
    if (flags & 1) throw new Error("zip_encrypted");
    if (packed === 0xffffffff || size === 0xffffffff) throw new Error("zip64_unsupported");
    total += size;
    if (total > maxBytes) throw new Error("zip_too_large");
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== LOCAL) throw new Error("zip_invalid");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + packed);
    if (data.length !== packed) throw new Error("zip_invalid");
    let bytes;
    if (method === 0) bytes = Buffer.from(data);
    else if (method === 8) bytes = zlib.inflateRawSync(data, { maxOutputLength: Math.max(size, 1) });
    else throw new Error("zip_method_unsupported");
    if (bytes.length !== size) throw new Error("zip_invalid");
    files.push({ path, bytes });
  }
  return files;
}
