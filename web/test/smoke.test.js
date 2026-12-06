import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { promisify } from "node:util";
import { baseUrl, useLocalApp } from "./local-app.js";

useLocalApp();

test("make smoke checks the seeded Feed, not-found page and security headers over HTTP", async () => {
  const { stdout } = await promisify(execFile)("make", ["smoke", `URL=${baseUrl}`]);
  assert.match(stdout, /Smoke test passed/);
});
