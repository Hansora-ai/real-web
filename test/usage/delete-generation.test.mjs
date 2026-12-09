import test from "node:test";
import assert from "node:assert/strict";
import { storageObject } from "../../netlify/functions/delete-generation.mjs";

const base = "https://x.supabase.co";
test("only this project's user files are deleted, never site assets or other hosts", () => {
  assert.deepEqual(storageObject(`${base}/storage/v1/object/public/generations/u1/Untitled%20design%20(23).png?t=1`, base), { bucket: "generations", path: "u1/Untitled design (23).png" });
  assert.equal(storageObject(`${base}/storage/v1/object/public/website%20content/logo.png`, base), null);
  assert.equal(storageObject("https://cdn.example.com/storage/v1/object/public/generations/a.png", base), null);
  assert.equal(storageObject(`${base}/storage/v1/object/public/generations/../secret`, base), null);
  assert.equal(storageObject(`${base}/storage/v1/object/public/generations`, base), null);
});
