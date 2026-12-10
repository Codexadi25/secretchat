/**
 * User Connection Graph / Tree
 * Models follow relationships as a directed adjacency graph (uid -> Set<followingUid>)
 * to compute mutual friends and 2-hop friend-of-friend suggestions.
 */

export function buildConnectionGraph(users = []) {
  const graph = new Map();
  for (const u of users) {
    graph.set(u.uid, new Set(Array.isArray(u.following) ? u.following : []));
  }
  return graph;
}

export function getMutualFriends(graph, uidA, uidB) {
  const setA = graph.get(uidA);
  const setB = graph.get(uidB);
  if (!setA || !setB) return [];
  const mutual = [];
  for (const id of setA) {
    if (setB.has(id)) mutual.push(id);
  }
  return mutual;
}

export function suggestConnections(graph, users = [], targetUid, limit = 5) {
  const myFollowing = graph.get(targetUid) || new Set();
  const mutualCounts = new Map();

  // 2-hop BFS: friends of friends
  for (const friendUid of myFollowing) {
    const friendsOfFriend = graph.get(friendUid) || new Set();
    for (const candidateUid of friendsOfFriend) {
      if (candidateUid === targetUid || myFollowing.has(candidateUid)) continue;
      mutualCounts.set(candidateUid, (mutualCounts.get(candidateUid) || 0) + 1);
    }
  }

  const userMap = new Map(users.map((u) => [u.uid, u]));
  const ranked = [...mutualCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([uid, mutualCount]) => {
      const u = userMap.get(uid);
      return u ? { uid: u.uid, username: u.username, displayName: u.displayName, photoURL: u.photoURL, mutualCount } : null;
    })
    .filter(Boolean);

  // Fallback for new users with 0 connections: suggest active users
  if (ranked.length < limit) {
    const seen = new Set([targetUid, ...myFollowing, ...ranked.map((r) => r.uid)]);
    for (const u of users) {
      if (ranked.length >= limit) break;
      if (!seen.has(u.uid)) {
        seen.add(u.uid);
        ranked.push({ uid: u.uid, username: u.username, displayName: u.displayName, photoURL: u.photoURL, mutualCount: 0 });
      }
    }
  }

  return ranked;
}
