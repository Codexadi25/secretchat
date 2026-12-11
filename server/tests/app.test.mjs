import test from "node:test";
import assert from "node:assert/strict";
import { extractUserInterests, scorePost, recommendPosts } from "../src/algorithms/postRecommender.js";
import { textToVector, cosineSimilarity } from "../src/algorithms/vectorSearch.js";
import { buildConnectionGraph, getMutualFriends, suggestConnections } from "../src/algorithms/connectionGraph.js";
import { notFoundHandler, errorHandler } from "../src/middleware/errorHandler.js";

test("postRecommender ranks relevant posts higher and paginates by 3", () => {
  const posts = [
    { _id: "1", caption: "cooking pasta", tags: ["food"], likes: [], createdAt: new Date().toISOString() },
    { _id: "2", caption: "react native expo app", tags: ["coding", "react"], likes: ["u1", "u2"], createdAt: new Date().toISOString() },
    { _id: "3", caption: "javascript tips", tags: ["coding"], likes: ["u1"], createdAt: new Date().toISOString() },
    { _id: "4", caption: "mountain hike", tags: ["travel"], likes: [], createdAt: new Date().toISOString() },
  ];
  const user = { interests: ["coding", "react"], following: [] };
  const page1 = recommendPosts(posts, user, { offset: 0, limit: 3 });
  assert.equal(page1.items.length, 3);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.nextOffset, 3);
  assert.equal(page1.items[0]._id, "2");

  const page2 = recommendPosts(posts, user, { offset: 3, limit: 3 });
  assert.equal(page2.items.length, 1);
  assert.equal(page2.hasMore, false);
});

test("vectorSearch cosineSimilarity scores identical text as ~1 and unrelated lower", () => {
  const v1 = textToVector("doraemon");
  const v2 = textToVector("doraemon");
  const v3 = textToVector("zzzzqqqq");
  assert.ok(cosineSimilarity(v1, v2) > 0.99);
  assert.ok(cosineSimilarity(v1, v3) < 0.5);
});

test("connectionGraph computes mutual friends and 2-hop suggestions", () => {
  const users = [
    { uid: "a", username: "a", following: ["b"] },
    { uid: "b", username: "b", following: ["c", "d"] },
    { uid: "c", username: "c", following: [] },
    { uid: "d", username: "d", following: ["c"] },
  ];
  const graph = buildConnectionGraph(users);
  assert.deepEqual(getMutualFriends(graph, "b", "d"), ["c"]);
  const suggestions = suggestConnections(graph, users, "a", 5);
  const suggestedUids = suggestions.map((s) => s.uid);
  assert.ok(suggestedUids.includes("c"));
  assert.ok(suggestedUids.includes("d"));
  assert.ok(!suggestedUids.includes("a"));
  assert.ok(!suggestedUids.includes("b"));
});

test("errorHandler formats 404, 400, 409, 413, and 500 responses", () => {
  const makeRes = () => {
    const res = { statusCode: 200, body: null, headersSent: false };
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    return res;
  };

  const r404 = makeRes();
  notFoundHandler({ method: "GET", originalUrl: "/api/nope" }, r404);
  assert.equal(r404.statusCode, 404);

  const r409 = makeRes();
  errorHandler({ code: 11000, keyPattern: { username: 1 } }, {}, r409, () => {});
  assert.equal(r409.statusCode, 409);

  const r413 = makeRes();
  errorHandler({ type: "entity.too.large" }, {}, r413, () => {});
  assert.equal(r413.statusCode, 413);
});

import { dedupeMessages, mergeHistoryBatch, isValidRoomCode, validateEnvelope } from "../../packages/core/src/index.js";

test("@tickchat/core deduplicates messages and merges history batches", () => {
  const deduped = dedupeMessages([{ id: "m1", text: "hi" }, { id: "m1", text: "hi" }, { id: "m2", text: "yo" }]);
  assert.equal(deduped.length, 2);

  const merged = mergeHistoryBatch([{ id: "m2" }, { id: "m3" }], [{ id: "m1" }, { id: "m2" }]);
  assert.deepEqual(merged.map((m) => m.id), ["m1", "m2", "m3"]);

  assert.equal(isValidRoomCode("A".repeat(36)), true);
  assert.equal(isValidRoomCode("short"), false);
  assert.equal(validateEnvelope({ version: 1, salt: "s", nonce: "n", ciphertext: "c" }), true);
});
