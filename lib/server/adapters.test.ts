import { test } from "node:test"
import assert from "node:assert/strict"
import { parseServiceAccount } from "./adapters.ts"

const url = "https://x-default-rtdb.asia-southeast1.firebasedatabase.app"
const good = JSON.stringify({ project_id: "p", client_email: "a@p.iam.gserviceaccount.com", private_key: "k" })
const codeOf = (fn: () => unknown) => { try { fn() } catch (e) { return /\((\w+)\)/.exec((e as Error).message)?.[1] } return "none" }

test("each way the Firebase settings can be wrong gets its own code", () => {
  console.error = () => {} // the problems are logged for Vercel; keep the test output quiet
  assert.equal(codeOf(() => parseServiceAccount(undefined, url)), "SA_MISSING")
  assert.equal(codeOf(() => parseServiceAccount("", url)), "SA_MISSING")
  assert.equal(codeOf(() => parseServiceAccount(good, undefined)), "DB_URL_MISSING")
  assert.equal(codeOf(() => parseServiceAccount("{not json", url)), "SA_NOT_JSON")
  assert.equal(codeOf(() => parseServiceAccount('"just a string"', url)), "SA_INCOMPLETE")
  assert.equal(codeOf(() => parseServiceAccount(JSON.stringify({ project_id: "p" }), url)), "SA_INCOMPLETE")
})

test("good settings pass", () => {
  assert.equal(parseServiceAccount(good, url).project_id, "p")
})
