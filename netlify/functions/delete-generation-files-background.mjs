// Background (up to 15 minutes): deletes the Storage files of a generation the user just deleted, except files
// another of their generations still uses. Only runs a file list signed by delete-generation.
import { deleteFiles, validSignature } from "../../lib/generations/delete.mjs";

export async function handler(event) {
  try {
    const { uid, files, sig } = JSON.parse(event.body || "{}");
    if (!uid || !Array.isArray(files) || !files.length || files.length > 200 || !validSignature(uid, files, sig)) return { statusCode: 403, body: "forbidden" };
    const deleted = await deleteFiles(String(uid), files.map(String));
    console.log("delete-generation: files deleted", { count: deleted, of: files.length });
    return { statusCode: 200, body: "ok" };
  } catch (error) {
    console.error("delete-generation-files error", { message: error?.message });
    return { statusCode: 500, body: "error" };
  }
}
