/**
 * Post Recommendation Algorithm
 * Ranks posts by relevance to the current user's interests and post metadata
 * (tags, caption keywords, engagement, recency, and author affinity),
 * then returns a paginated slice (default: 3 posts per page).
 */

function tokenize(text = "") {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s#]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

export function extractUserInterests(userProfile = {}, userInteractions = {}) {
  const interests = new Set(
    (Array.isArray(userProfile.interests) ? userProfile.interests : []).map((t) =>
      String(t).toLowerCase().trim()
    )
  );
  for (const token of tokenize(userProfile.bio || "")) interests.add(token);
  for (const tag of userInteractions.likedTags || []) interests.add(String(tag).toLowerCase());
  return interests;
}

export function scorePost(post, interests, followingSet = new Set(), nowMs = Date.now()) {
  let score = 0;

  // 1. Tag & metadata keyword overlap with user interests
  const tags = Array.isArray(post.tags) ? post.tags.map((t) => String(t).toLowerCase()) : [];
  const captionTokens = tokenize(post.caption || "");
  for (const tag of tags) {
    if (interests.has(tag)) score += 15;
  }
  for (const token of captionTokens) {
    if (interests.has(token)) score += 6;
  }

  // 2. Author affinity
  if (post.authorUid && followingSet.has(post.authorUid)) {
    score += 12;
  }

  // 3. Engagement metadata (likes + comments)
  const likesCount = Array.isArray(post.likes) ? post.likes.length : Number(post.likesCount || 0);
  const commentsCount = Array.isArray(post.comments) ? post.comments.length : Number(post.commentsCount || 0);
  score += Math.min(likesCount * 1.5 + commentsCount * 2.5, 25);

  // 4. Recency decay (newer posts get a boost)
  const createdMs = post.createdAt ? new Date(post.createdAt).getTime() : nowMs;
  const ageHours = Math.max(0, (nowMs - createdMs) / 3_600_000);
  score += Math.max(0, 20 - ageHours * 0.4);

  return score;
}

export function recommendPosts(posts = [], userProfile = {}, options = {}) {
  const offset = Math.max(0, Number(options.offset) || 0);
  const limit = Math.max(1, Math.min(20, Number(options.limit) || 3));
  const interests = extractUserInterests(userProfile, options.interactions);
  const followingSet = new Set(Array.isArray(userProfile.following) ? userProfile.following : []);
  const nowMs = Date.now();

  const ranked = [...posts]
    .map((post) => ({
      post,
      _score: scorePost(post, interests, followingSet, nowMs),
    }))
    .sort((a, b) => b._score - a._score)
    .map((item) => item.post);

  const items = ranked.slice(offset, offset + limit);
  const nextOffset = offset + items.length;
  const hasMore = nextOffset < ranked.length;

  return { items, nextOffset, hasMore, total: ranked.length };
}
