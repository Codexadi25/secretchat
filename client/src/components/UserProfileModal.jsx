import React, { useEffect, useState } from "react";
import { ArrowLeft, Grid, MessageCircle } from "lucide-react";
import { api } from "../api";

export default function UserProfileModal({ uid, currentUsername, onClose, onStartChat, setNotice }) {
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
        if (u?.username && !u.isOwnProfile) {
          const viewerParam = currentUsername ? `?viewer=${encodeURIComponent(currentUsername)}` : "";
          window.history.replaceState(null, "", `/${u.username}${viewerParam}`);
          const sendView = (lat = null, lng = null) =>
            api(`/profile/${encodeURIComponent(uid)}/view`, {
              method: "POST",
              body: JSON.stringify({ lat, lng }),
            }).catch(() => {});
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (pos) => sendView(pos.coords.latitude, pos.coords.longitude),
              () => sendView(),
              { timeout: 3000 }
            );
          } else {
            sendView();
          }
        }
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
        style={{ maxWidth: 480, width: "100%", maxHeight: "90vh", overflowY: "auto", background: "#090B12", border: "1px solid #273044", borderRadius: 20, padding: 16 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
          <button type="button" onClick={onClose} style={{ background: "transparent", border: "none", color: "#F4F6FB", cursor: "pointer", padding: 4, display: "inline-flex" }}>
            <ArrowLeft size={20} />
          </button>
          <b style={{ fontSize: 16 }}>@{user?.username || "profile"}</b>
        </div>

        {loading ? (
          <p style={{ color: "#99A3BA", fontSize: 13 }}>Loading profile...</p>
        ) : user ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 22, marginBottom: 12 }}>
              <div style={{ padding: 2.5, borderRadius: "50%", background: "linear-gradient(45deg, #F58529, #DD2A7B, #8134AF, #515BD4)", flexShrink: 0 }}>
                <img
                  src={avatarSrc}
                  alt={user.displayName || user.username}
                  style={{ width: 78, height: 78, borderRadius: "50%", objectFit: "cover", border: "2px solid #090B12", display: "block" }}
                />
              </div>
              <div style={{ flex: 1, display: "flex", justifyContent: "space-around", textAlign: "left" }}>
                <div>
                  <b style={{ display: "block", fontSize: 16 }}>{posts.length}</b>
                  <small style={{ color: "#99A3BA", fontSize: 12 }}>posts</small>
                </div>
                <div>
                  <b style={{ display: "block", fontSize: 16 }}>{user.followers?.length || 0}</b>
                  <small style={{ color: "#99A3BA", fontSize: 12 }}>followers</small>
                </div>
                <div>
                  <b style={{ display: "block", fontSize: 16 }}>{user.following?.length || 0}</b>
                  <small style={{ color: "#99A3BA", fontSize: 12 }}>following</small>
                </div>
              </div>
            </div>

            <b style={{ display: "block", fontSize: 14 }}>{user.displayName || user.username}</b>
            {user.bio && <p style={{ margin: "4px 0 12px", fontSize: 13, color: "#C9D0E3", lineHeight: 1.4 }}>{user.bio}</p>}

            {!user.isOwnProfile && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "12px 0 16px" }}>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await api(`/profile/${encodeURIComponent(uid)}/follow`, { method: "POST" });
                      setUser((u) => ({ ...u, _following: r.following }));
                    } catch (err) {
                      setNotice?.(err.message);
                    }
                  }}
                  style={{
                    background: user._following ? "#1B2132" : "linear-gradient(135deg, #a294ff, #7663e9)",
                    color: "#F4F6FB",
                    border: user._following ? "1px solid #273044" : "none",
                    borderRadius: 10,
                    padding: "9px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {user._following ? "Following" : "Follow"}
                </button>
                {onStartChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartChat(uid);
                    }}
                    style={{ background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "9px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                  >
                    <MessageCircle size={15} /> Message
                  </button>
                )}
              </div>
            )}

            <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
              <div style={{ display: "flex", justifyContent: "center", padding: "10px 0", borderBottom: "2px solid #8b7bff", width: "33.33%" }}>
                <Grid size={17} color="#F4F6FB" />
              </div>
              {posts.length ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2, marginTop: 2 }}>
                  {posts.map((p) => (
                    <img
                      key={p._id}
                      src={p.imageUrl}
                      alt={p.caption || "Post"}
                      style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "contain", background: "#05070C", display: "block" }}
                    />
                  ))}
                </div>
              ) : (
                <p style={{ color: "#64708A", fontSize: 13, textAlign: "center", padding: "24px 0" }}>No posts yet.</p>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
