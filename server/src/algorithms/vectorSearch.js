/**
 * User Search & Vector Similarity Module
 * Uses MongoDB Atlas Search ($search) when configured, with a local
 * character-trigram vector cosine-similarity fallback so search always
 * returns relevant ranked results.
 */

const VECTOR_DIM = 64;

export function textToVector(text = "") {
  const vec = new Array(VECTOR_DIM).fill(0);
  const clean = String(text).toLowerCase().trim();
  if (!clean) return vec;
  const padded = `  ${clean}  `;
  for (let i = 0; i < padded.length - 2; i++) {
    const tri = padded.slice(i, i + 3);
    let hash = 2166136261;
    for (let j = 0; j < tri.length; j++) {
      hash ^= tri.charCodeAt(j);
      hash = Math.imul(hash, 16777619);
    }
    vec[Math.abs(hash) % VECTOR_DIM] += 1;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

export async function searchUsers(UserModel, rawQuery, excludeUid, limit = 10) {
  const q = String(rawQuery || "").trim().replace(/^@+/, "");
  if (!q) return [];

  // 1. Try MongoDB Atlas Search ($search)
  try {
    const atlasResults = await UserModel.aggregate([
      {
        $search: {
          index: "default",
          compound: {
            should: [
              { autocomplete: { query: q, path: "username", fuzzy: { maxEdits: 1 } } },
              { autocomplete: { query: q, path: "displayName", fuzzy: { maxEdits: 1 } } }
            ]
          }
        }
      },
      { $match: { uid: { $ne: excludeUid } } },
      { $limit: limit },
      { $project: { _id: 0, uid: 1, username: 1, displayName: 1, photoURL: 1, score: { $meta: "searchScore" } } }
    ]);
    if (atlasResults.length > 0) return atlasResults;
  } catch {
    // Atlas Search index not ready or local MongoDB; fall through to vector + regex search
  }

  // 2. Fallback: regex + trigram vector cosine similarity ranking
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const candidates = await UserModel.find({ uid: { $ne: excludeUid } })
    .select("uid username displayName photoURL")
    .limit(100)
    .lean();

  const qVec = textToVector(q);
  const qLower = q.toLowerCase();

  return candidates
    .map((u) => {
      const uname = (u.username || "").toLowerCase();
      const dname = (u.displayName || "").toLowerCase();
      let score = cosineSimilarity(qVec, textToVector(`${uname} ${dname}`));
      if (uname === qLower || dname === qLower) score += 2;
      else if (uname.startsWith(qLower) || dname.startsWith(qLower)) score += 1;
      else if (regex.test(uname) || regex.test(dname)) score += 0.5;
      return { ...u, score };
    })
    .filter((u) => u.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
