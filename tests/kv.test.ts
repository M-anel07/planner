import { test } from "node:test";
import assert from "node:assert/strict";
import { redisConfig } from "../lib/server/kv";

test("base Redis : des variables UPSTASH vides ne masquent pas les variables KV", () => {
  const config = redisConfig({
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
    KV_REST_API_URL: "https://exemple.upstash.io",
    KV_REST_API_TOKEN: "jeton",
  });
  assert.deepEqual(config, { url: "https://exemple.upstash.io", token: "jeton" });
  assert.equal(redisConfig({ KV_REST_API_URL: "https://exemple.upstash.io" }), null);
});
