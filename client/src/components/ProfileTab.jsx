import React, { useEffect, useRef, useState } from "react";
import { Camera, Grid, LogOut, PlusSquare, Upload, X } from "lucide-react";
import { api } from "../api";
import { auth } from "../firebase";
import { signOut } from "firebase/auth";

export default function ProfileTab({ profile, setProfile, setNotice }) {
  const [posts, setPosts] = useState([]);
  const [editOpen, setEditOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [followList, setFollowList] = useState(null); // { title, users }

  const openFollowList = async (type) => {
    if (!profile?.uid) return;
    try {
      const users = await api(`/profile/${encodeURIComponent(profile.uid)}/${type}`);
      setFollowList({ title: type === "followers" ? "Followers" : "Following", users: Array.isArray(users) ? users : [] });
    } catch (err) { setNotice?.(err.message); }
  };

  // Edit profile state
  const [username, setUsername] = useState(profile?.username || "");
  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [bio, setBio] = useState(profile?.bio || "");
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || "");
  const [saving, setSaving] = useState(false);

  // Cropper state
  const [cropSrc, setCropSrc] = useState("");
  const [zoom, setZoom] = useState(1);
  const imgRef = useRef(null);

  // Post detail / edit modal state
  const [selectedPost, setSelectedPost] = useState(null);
  const [editCaption, setEditCaption] = useState("");
  const [musicQuery, setMusicQuery] = useState("");
  const [tracks, setTracks] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [savingPost, setSavingPost] = useState(false);

  const openPostModal = (p) => {
    setSelectedPost(p);
    setEditCaption(p.caption || "");
    setSelectedTrack(p.musicTitle ? { title: p.musicTitle, artist: p.musicArtist, previewUrl: p.musicPreviewUrl } : null);
    setTracks([]);
    setMusicQuery("");
  };
  const [postImage, setPostImage] = useState("");
  const [postCaption, setPostCaption] = useState("");
  const [publishing, setPublishing] = useState(false);

  const loadPosts = () => {
    api("/social/posts")
      .then((res) => setPosts(Array.isArray(res) ? res : []))
      .catch(() => {});
  };

  useEffect(() => {
    loadPosts();
  }, []);

  useEffect(() => {
    setUsername(profile?.username || "");
    setDisplayName(profile?.displayName || "");
    setBio(profile?.bio || "");
    setPhotoURL(profile?.photoURL || "");
  }, [profile]);

  const onSelectAvatar = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCropSrc(String(reader.result || ""));
      setZoom(1);
    };
    reader.readAsDataURL(file);
  };

  const applyCrop = () => {
    const img = imgRef.current;
    if (!img) return;
    const size = 400;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const minSide = Math.min(img.naturalWidth, img.naturalHeight);
    const cropSide = minSide / zoom;
    const sx = (img.naturalWidth - cropSide) / 2;
    const sy = (img.naturalHeight - cropSide) / 2;
    ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size);
    setPhotoURL(canvas.toDataURL("image/jpeg", 0.82));
    setCropSrc("");
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api("/profile/me", {
        method: "PUT",
        body: JSON.stringify({ username, displayName, bio, photoURL }),
      });
      setProfile(updated);
      setEditOpen(false);
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  const onSelectPostImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPostImage(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  const publishPost = async (e) => {
    e.preventDefault();
    if (!postImage) return;
    setPublishing(true);
    try {
      await api("/social/posts", {
        method: "POST",
        body: JSON.stringify({ imageUrl: postImage, caption: postCaption }),
      });
      setPostImage("");
      setPostCaption("");
      setPostOpen(false);
      loadPosts();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const avatarSrc =
    profile?.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret";

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "12px 14px 80px" }}>
      {/* Top Bar: @username on left, + & Sign out icons on right */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>@{profile?.username || "username"}</h2>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            title="New post"
            onClick={() => setPostOpen(true)}
            style={{ background: "transparent", border: "none", color: "#F4F6FB", cursor: "pointer", padding: 6, display: "inline-flex" }}
          >
            <PlusSquare size={22} />
          </button>
          <button
            type="button"
            title="Sign out"
            onClick={() => signOut(auth)}
            style={{ background: "transparent", border: "none", color: "#99A3BA", cursor: "pointer", padding: 6, display: "inline-flex" }}
          >
            <LogOut size={20} />
          </button>
        </div>
      </div>

      {/* Avatar + Stats */}
      <div style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 12 }}>
        <img
          src={avatarSrc}
          alt={profile?.displayName || "Profile"}
          style={{
            width: 82,
            height: 82,
            borderRadius: "50%",
            objectFit: "cover",
            border: "2px solid #8b7bff",
            flexShrink: 0,
          }}
        />
        <div style={{ flex: 1, display: "flex", justifyContent: "space-around", textAlign: "left" }}>
          <div>
            <b style={{ display: "block", fontSize: 17 }}>{posts.length}</b>
            <small style={{ color: "#99A3BA", fontSize: 12 }}>posts</small>
          </div>
          <div onClick={() => openFollowList("followers")} style={{ cursor: "pointer" }}>
            <b style={{ display: "block", fontSize: 17 }}>{profile?.followers?.length || 0}</b>
            <small style={{ color: "#99A3BA", fontSize: 12 }}>followers</small>
          </div>
          <div onClick={() => openFollowList("following")} style={{ cursor: "pointer" }}>
            <b style={{ display: "block", fontSize: 17 }}>{profile?.following?.length || 0}</b>
            <small style={{ color: "#99A3BA", fontSize: 12 }}>following</small>
          </div>
        </div>
      </div>

      {/* Bio */}
      <div style={{ marginBottom: 14 }}>
        <b style={{ display: "block", fontSize: 14 }}>{profile?.displayName || "Your nickname"}</b>
        <p style={{ margin: "3px 0 0", color: "#99A3BA", fontSize: 13, lineHeight: 1.4 }}>
          {profile?.bio || "Private encrypted profile"}
        </p>
      </div>

      {/* Side-by-side Action Buttons (Instagram style) */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
        <button
          type="button"
          onClick={() => setEditOpen(true)}
          style={{ background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "9px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
        >
          Edit profile
        </button>
        <button
          type="button"
          onClick={() => setPostOpen(true)}
          style={{ background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "9px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
        >
          New post
        </button>
      </div>

      {/* Posts Tab Bar + 3-Column Grid */}
      <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        <div style={{ display: "flex", justifyContent: "center", padding: "10px 0", borderBottom: "2px solid #8b7bff", width: "33.33%" }}>
          <Grid size={18} color="#F4F6FB" />
        </div>
        {posts.length ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2, marginTop: 2 }}>
            {posts.map((p) => (
              <div key={p._id} style={{ position: "relative", background: "#05070C", overflow: "hidden" }}>
                <img
                  src={p.imageUrl}
                  alt={p.caption || "Post"}
                  onClick={() => openPostModal(p)}
                  style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "contain", display: "block", cursor: "pointer" }}
                />
                <button
                  type="button"
                  title="Delete post"
                  onClick={async () => {
                    if (!window.confirm("Delete this post?")) return;
                    try {
                      await api(`/social/posts/${p._id}`, { method: "DELETE" });
                      loadPosts();
                    } catch (err) {
                      setNotice?.(err.message);
                    }
                  }}
                  style={{ position: "absolute", top: 6, right: 6, background: "rgba(0,0,0,0.65)", color: "#fff", border: "none", borderRadius: 6, padding: "4px 6px", cursor: "pointer" }}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ color: "#64708A", fontSize: 13, textAlign: "center", padding: "28px 0" }}>No posts yet. Tap New post to share your first photo.</p>
        )}
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          onClick={() => setEditOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, overflowY: "auto" }}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveProfile}
            style={{ maxWidth: 440, width: "100%", background: "#121622", border: "1px solid #273044", borderRadius: 20, padding: 22, boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h3 style={{ margin: 0 }}>Edit profile</h3>
              <button type="button" className="icon-btn" onClick={() => setEditOpen(false)}><X size={18} /></button>
            </div>

            {cropSrc ? (
              <div style={{ textAlign: "center", marginBottom: 14 }}>
                <div style={{ width: 220, height: 220, margin: "0 auto 10px", overflow: "hidden", borderRadius: "50%", border: "2px solid #8b7bff" }}>
                  <img
                    ref={imgRef}
                    src={cropSrc}
                    alt="Crop preview"
                    style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})` }}
                  />
                </div>
                <label style={{ display: "block", fontSize: 12, marginBottom: 8 }}>
                  Zoom: {zoom.toFixed(1)}x
                  <input type="range" min="1" max="3" step="0.1" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ width: "100%" }} />
                </label>
                <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                  <button type="button" className="btn secondary" onClick={() => setCropSrc("")}>Cancel</button>
                  <button type="button" className="btn" onClick={applyCrop}>Apply crop</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                <img src={photoURL || avatarSrc} alt="Avatar" style={{ width: 58, height: 58, borderRadius: "50%", objectFit: "cover" }} />
                <label className="btn secondary" style={{ cursor: "pointer" }}>
                  <Camera size={15} /> Upload & crop photo
                  <input type="file" accept="image/*" hidden onChange={onSelectAvatar} />
                </label>
                {photoURL && (
                  <button type="button" className="btn secondary" onClick={() => setPhotoURL("")}>Remove</button>
                )}
              </div>
            )}

            <label style={{ display: "block", fontSize: 12, color: "#99A3BA", marginBottom: 4 }}>Username</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="your_username" style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 12 }} />

            <label style={{ display: "block", fontSize: 12, color: "#99A3BA", marginBottom: 4 }}>Display name</label>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={32} style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 12 }} />

            <label style={{ display: "block", fontSize: 12, color: "#99A3BA", marginBottom: 4 }}>Bio</label>
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={2} maxLength={160} style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 16, resize: "vertical" }} />

            <button type="submit" disabled={saving} style={{ width: "100%", background: "linear-gradient(135deg, #a294ff, #7663e9)", color: "#fff", border: "none", borderRadius: 10, padding: "11px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {saving ? "Saving..." : "Save profile"}
            </button>
          </form>
        </div>
      )}

      {/* New Post Modal */}
      {postOpen && (
        <div
          onClick={() => setPostOpen(false)}
          style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, overflowY: "auto" }}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={publishPost}
            style={{ maxWidth: 440, width: "100%", background: "#121622", border: "1px solid #273044", borderRadius: 20, padding: 22, boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h3 style={{ margin: 0 }}>New post</h3>
              <button type="button" className="icon-btn" onClick={() => setPostOpen(false)}><X size={18} /></button>
            </div>
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                padding: 18,
                borderRadius: 14,
                border: "1.5px dashed #38415A",
                background: "#171C2B",
                cursor: "pointer",
                marginBottom: 12,
                fontSize: 13,
                color: "#C9D0E3",
              }}
            >
              <Upload size={20} />
              <span>{postImage ? "Change image" : "Choose an image to share"}</span>
              <input type="file" accept="image/*" hidden onChange={onSelectPostImage} />
            </label>
            {postImage && (
              <img src={postImage} alt="Preview" style={{ width: "100%", maxHeight: 260, objectFit: "contain", background: "#05070C", borderRadius: 12, marginBottom: 12 }} />
            )}
            <input value={postCaption} onChange={(e) => setPostCaption(e.target.value)} placeholder="Write a caption..." style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 14 }} />
            <button type="submit" disabled={!postImage || publishing} style={{ width: "100%", background: "linear-gradient(135deg, #a294ff, #7663e9)", color: "#fff", border: "none", borderRadius: 10, padding: "11px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: !postImage || publishing ? 0.5 : 1 }}>
              {publishing ? "Publishing..." : "Publish post"}
            </button>
          </form>
        </div>
      )}
      {/* Post Detail & Edit Popup */}
      {selectedPost && (
        <div
          onClick={() => setSelectedPost(null)}
          style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, overflowY: "auto" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 480, width: "100%", background: "#121622", border: "1px solid #273044", borderRadius: 20, padding: 20, maxHeight: "90vh", overflowY: "auto" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Post details</h3>
              <button type="button" className="icon-btn" onClick={() => setSelectedPost(null)}><X size={18} /></button>
            </div>
            <img src={selectedPost.imageUrl} alt={selectedPost.caption || "Post"} style={{ width: "100%", maxHeight: 280, objectFit: "contain", background: "#05070C", borderRadius: 12, marginBottom: 12 }} />
            <div style={{ display: "flex", gap: 18, fontSize: 13, color: "#99A3BA", marginBottom: 14 }}>
              <span><b style={{ color: "#F4F6FB" }}>{selectedPost.likes?.length || 0}</b> likes</span>
              <span><b style={{ color: "#F4F6FB" }}>{selectedPost.views || 0}</b> views</span>
              <span><b style={{ color: "#F4F6FB" }}>{selectedPost.comments?.length || 0}</b> comments</span>
            </div>
            <label style={{ display: "block", fontSize: 12, color: "#99A3BA", marginBottom: 4 }}>Caption</label>
            <textarea value={editCaption} onChange={(e) => setEditCaption(e.target.value)} rows={2} maxLength={300} style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 12 }} />
            <label style={{ display: "block", fontSize: 12, color: "#99A3BA", marginBottom: 4 }}>Background song</label>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input value={musicQuery} onChange={(e) => setMusicQuery(e.target.value)} placeholder="Search song..." style={{ flex: 1, background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "8px 12px", fontSize: 13 }} />
              <button type="button" onClick={() => api(`/social/music?q=${encodeURIComponent(musicQuery.trim() || "top hits")}`).then(setTracks).catch(() => {})} style={{ background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "8px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Search</button>
            </div>
            {selectedTrack && <p style={{ fontSize: 12, color: "#a294ff", margin: "0 0 8px" }}>Selected: {selectedTrack.title} · {selectedTrack.artist}</p>}
            {tracks.slice(0, 4).map((t) => (
              <button key={t.id} type="button" onClick={() => setSelectedTrack(t)} style={{ display: "block", width: "100%", textAlign: "left", background: "#171C2B", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 8, padding: "7px 10px", marginBottom: 5, fontSize: 12, cursor: "pointer" }}>
                {t.title} — <span style={{ color: "#99A3BA" }}>{t.artist}</span>
              </button>
            ))}
            <button type="button" disabled={savingPost} onClick={async () => {
              setSavingPost(true);
              try {
                await api(`/social/posts/${selectedPost._id}`, { method: "PATCH", body: JSON.stringify({ caption: editCaption, musicTitle: selectedTrack?.title || "", musicArtist: selectedTrack?.artist || "", musicPreviewUrl: selectedTrack?.previewUrl || "" }) });
                setSelectedPost(null);
                loadPosts();
              } catch (err) { setNotice?.(err.message); }
              finally { setSavingPost(false); }
            }} style={{ width: "100%", marginTop: 10, background: "linear-gradient(135deg, #a294ff, #7663e9)", color: "#fff", border: "none", borderRadius: 10, padding: "11px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {savingPost ? "Saving..." : "Save changes"}
            </button>
          </div>
        </div>
      )}
      {followList && (
        <div onClick={() => setFollowList(null)} style={{ position: "fixed", inset: 0, zIndex: 95, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380, width: "100%", background: "#121622", border: "1px solid #273044", borderRadius: 18, padding: 18, maxHeight: "75vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{followList.title}</h3>
              <button type="button" className="icon-btn" onClick={() => setFollowList(null)}><X size={18} /></button>
            </div>
            {followList.users.length ? followList.users.map((u) => (
              <div key={u.uid} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <img src={u.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret"} alt={u.username} style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
                <div>
                  <b style={{ display: "block", fontSize: 13 }}>{u.displayName || u.username}</b>
                  <small style={{ color: "#99A3BA", fontSize: 12 }}>@{u.username}</small>
                </div>
              </div>
            )) : <p style={{ color: "#64708A", fontSize: 13 }}>No users yet.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
