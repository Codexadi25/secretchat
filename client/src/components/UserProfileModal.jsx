import React, { useEffect, useState } from "react";
import { Grid, MessageCircle, X } from "lucide-react";
import { api } from "../api";

export default function UserProfileModal({ uid, onClose, onStartChat, setNotice }) {
  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!uid) {
      setUser(null);
      setPosts([]);
      return;
    }
    setLoading(true);
    Promise.all([
      api(`/profile/${encodeURIComponent(uid)}`),
      api(`/social/posts?uid=${encodeURIComponent(uid)}`),
    ])
      .then(([u, p]) => {
        setUser(u);
        setPosts(Array.isArray(p) ? p : []);
      })
      .catch((err) => setNotice?.(err.message))
      .finally(() => setLoading(false));
  }, [uid]);

  if (!uid) return null;

  const avatarSrc =
    user?.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 520, width: "100%", maxHeight: "85vh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>@{user?.username || "profile"}</h3>
          <button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        {loading ? (
          <p style={{ opacity: 0.7 }}>Loading profile...</p>
        ) : user ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 14 }}>
              <img
                src={avatarSrc}
                alt={user.displayName || user.username}
                style={{ width: 78, height: 78, borderRadius: "50%", objectFit: "cover", border: "2px solid #8b7bff" }}
              />
              <div style={{ flex: 1 }}>
                <b style={{ display: "block", fontSize: 16 }}>{user.displayName || user.username}</b>
                <small style={{ opacity: 0.7 }}>@{user.username}</small>
                <div style={{ marginTop: 6, fontSize: 13 }}>
                  <b>{posts.length}</b> <span style={{ opacity: 0.7 }}>posts</span>
                </div>
              </div>
            </div>

            {user.bio && <p style={{ margin: "0 0 14px", fontSize: 13, opacity: 0.85 }}>{user.bio}</p>}

            {!user.isOwnProfile && (
              <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                <button
                  type="button"
                  className={user._following ? "btn secondary" : "btn"}
                  onClick={async () => {
                    try {
                      const r = await api(`/profile/${encodeURIComponent(uid)}/follow`, { method: "POST" });
                      setUser((u) => ({ ...u, _following: r.following }));
                    } catch (err) {
                      setNotice?.(err.message);
                    }
                  }}
                >
                  {user._following ? "Following" : "Follow"}
                </button>
                {onStartChat && (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      onClose();
                      onStartChat(uid);
                    }}
                  >
                    <MessageCircle size={15} /> Message
                  </button>
                )}
              </div>
            )}

            <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, opacity: 0.75, fontSize: 12 }}>
                <Grid size={14} /> POSTS
              </div>
              {posts.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {posts.map((p) => (
                    <img
                      key={p._id}
                      src={p.imageUrl}
                      alt={p.caption || "Post"}
                      style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 6 }}
                    />
                  ))}
                </div>
              ) : (
                <p style={{ opacity: 0.6, fontSize: 13 }}>No posts yet.</p>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
