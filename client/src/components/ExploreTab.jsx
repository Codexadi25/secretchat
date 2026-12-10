import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, Search, X } from "lucide-react";
import { api } from "../api";

export default function ExploreTab({ onOpenProfile, onStartChat, setNotice }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [posts, setPosts] = useState([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const sentinelRef = useRef(null);

  const loadMore = async (reset = false) => {
    if (loading || (!reset && !hasMore)) return;
    setLoading(true);
    try {
      const nextOff = reset ? 0 : offset;
      const res = await api(`/social/explore?offset=${nextOff}&limit=3`);
      const items = res.items || [];
      setPosts((prev) => {
        const next = reset ? items : [...prev, ...items];
        const seen = new Set();
        return next.filter((p) => !p._id || (seen.has(p._id) ? false : seen.add(p._id)));
      });
      setOffset(res.nextOffset ?? nextOff + items.length);
      setHasMore(!!res.hasMore);
    } catch (err) {
      setNotice?.(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMore(true);
  }, []);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading) return;
    const obs = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) loadMore(false); },
      { rootMargin: "200px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, offset]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setUsers([]);
      return;
    }
    const t = setTimeout(() => {
      api(`/profile/search?q=${encodeURIComponent(q)}`)
        .then((res) => setUsers(Array.isArray(res) ? res : []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "12px 14px 80px" }}>
      {/* Search Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          background: "#1B2132",
          border: "1px solid #273044",
          borderRadius: 12,
          padding: "8px 12px",
          marginBottom: 14,
        }}
      >
        <Search size={17} color="#64708A" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search users by @username or name..."
          style={{ flex: 1, background: "transparent", border: "none", color: "#F4F6FB", fontSize: 13, outline: "none" }}
        />
        {query && (
          <button type="button" onClick={() => setQuery("")} style={{ background: "transparent", border: "none", color: "#64708A", cursor: "pointer" }}>
            <X size={16} />
          </button>
        )}
      </div>

      {/* User Search Results */}
      {users.length > 0 && (
        <div style={{ background: "#121622", border: "1px solid #273044", borderRadius: 14, padding: 10, marginBottom: 16 }}>
          {users.map((u) => (
            <div
              key={u.uid}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "8px 6px",
                borderBottom: "1px solid rgba(255,255,255,0.06)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setUsers([]);
                  onOpenProfile(u.uid);
                }}
                style={{ display: "flex", alignItems: "center", gap: 10, background: "transparent", border: "none", color: "#F4F6FB", cursor: "pointer", textAlign: "left", flex: 1 }}
              >
                <img
                  src={u.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret"}
                  alt={u.username}
                  style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover" }}
                />
                <div>
                  <b style={{ display: "block", fontSize: 13 }}>{u.displayName || u.username}</b>
                  <small style={{ color: "#99A3BA", fontSize: 12 }}>@{u.username}</small>
                </div>
              </button>
              {onStartChat && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setUsers([]);
                    onStartChat(u.uid);
                  }}
                  style={{ background: "#8b7bff", color: "#fff", border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  <MessageCircle size={13} /> Chat
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Explore Posts Feed */}
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {posts.map((p, i) => (
          <React.Fragment key={`${p._id || "post"}-${i}`}>
            {i === Math.max(0, posts.length - 2) && <div ref={sentinelRef} style={{ height: 1 }} />}
            <div style={{ background: "#121622", border: "1px solid #273044", borderRadius: 16, overflow: "hidden" }}>
            <button
              type="button"
              onClick={() => p.author?.uid && onOpenProfile(p.author.uid)}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: "transparent", border: "none", color: "#F4F6FB", cursor: "pointer", width: "100%", textAlign: "left" }}
            >
              <img
                src={p.author?.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret"}
                alt={p.author?.username || "user"}
                style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover" }}
              />
              <div>
                <b style={{ display: "block", fontSize: 13 }}>{p.author?.displayName || "User"}</b>
                <small style={{ color: "#99A3BA", fontSize: 11 }}>@{p.author?.username || "user"}</small>
              </div>
            </button>
            {p.imageUrl && (
              <img
                src={p.imageUrl}
                alt={p.caption || "Post"}
                style={{ width: "100%", maxHeight: 420, objectFit: "contain", background: "#05070C", display: "block" }}
              />
            )}
            {p.caption && <p style={{ margin: 0, padding: "10px 12px", fontSize: 13, color: "#C9D0E3" }}>{p.caption}</p>}
            </div>
          </React.Fragment>
        ))}
      </div>
      {loading && <p style={{ textAlign: "center", color: "#99A3BA", fontSize: 12, marginTop: 12 }}>Loading more posts...</p>}
    </div>
  );
}
