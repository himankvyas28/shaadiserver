import assert from "node:assert/strict";
import { test } from "node:test";
import { toApiUrl } from "../src/server-url.ts";

test("server का पता: सिर्फ़ IP, port के साथ, पूरा पता", () => {
  assert.equal(toApiUrl(" 10.26.108.130 "), "http://10.26.108.130:4000/api/v1");
  assert.equal(toApiUrl("192.168.1.5:5000"), "http://192.168.1.5:5000/api/v1");
  assert.equal(toApiUrl("https://api.samaj.in/"), "https://api.samaj.in/api/v1");
  assert.equal(toApiUrl("http://10.0.0.5:4000/api/v1"), "http://10.0.0.5:4000/api/v1");
  for (const bad of ["", "abc", "10.26.108", "999.1.1.1", "ftp://x.in", "a b.in", "x.in/path"]) {
    assert.equal(toApiUrl(bad), null, bad);
  }
});
