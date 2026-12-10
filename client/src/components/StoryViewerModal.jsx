import React, { useEffect, useRef, useState } from "react";
import { Eye, Music, Trash2, Volume2, X } from "lucide-react";
import { api } from "../api";
import { auth } from "../firebase";

export default function StoryViewerModal({ story, onClose, onUpdated }) {
  const [views, setViews] = useState(story.views || []);
  const [reactions, setReactions] = useState(story.reactions || []);
  const [showViewers, setShowViewers] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const audioRef = useRef(null);

  const tryPlayAudio = () => {
    const audio = audioRef.current;
    if (!audio || !story.musicPreviewUrl) return;
    audio.volume = 1;
    if (story.musicStartSec && audio.currentTime < story.musicStartSec) {
      audio.currentTime = story.musicStartSec;
    }
    audio
      .play()
      .then(() => setAutoplayBlocked(false))
      .catch(() => setAutoplayBlocked(true));
  };

  const [fullStory, setFullStory] = useState(story);
  useEffect(() => {
    setFullStory(story);
    if (!story?.mediaUrl && story?._id) {
      api(`/social/stories/${story._id}`).then(setFullStory).catch(() => {});
    }
    api(`/social/stories/${story._id}/view`, { method: "POST" })
      .then((res) => {
        if (res.views) setViews(res.views);
        onUpdated?.();
      })
      .catch(() => {});

    tryPlayAudio();
    const stopTimer = setTimeout(() => {
      audioRef.current?.pause();
    }, (story.musicDurationSec || 15) * 1000);

    return () => {
      clearTimeout(stopTimer);
      audioRef.current?.pause();
    };
  }, [story._id]);

  const sendReaction = async (emoji) => {
    try {
      const res = await api(`/social/stories/${story._id}/react`, {
        method: "POST",
        body: JSON.stringify({ emoji })
      });
      if (res.reactions) setReactions(res.reactions);
      onUpdated?.();
    } catch {
      // Ignore
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "#000",
        display: "flex",
        flexDirection: "column"
      }}
      onClick={() => {
        if (autoplayBlocked) tryPlayAudio();
      }}
    >
      {/* Top Progress & Author Header */}
      <div style={{ position: "relative", zIndex: 2, padding: "12px 16px", background: "linear-gradient(180deg, rgba(0,0,0,.75), transparent)" }}>
        <div style={{ height: "3px", background: "rgba(255,255,255,.25)", borderRadius: "3px", overflow: "hidden", marginBottom: "10px" }}>
          <div style={{ height: "100%", width: "100%", background: "#fff" }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <img
              src={story.author?.photoURL || story.mediaUrl}
              alt={story.author?.displayName || "User"}
              style={{ width: "36px", height: "36px", borderRadius: "50%", objectFit: "cover", border: "1px solid rgba(255,255,255,.4)" }}
            />
            <div style={{ minWidth: 0 }}>
              <b style={{ display: "block", fontSize: "14px", color: "#fff" }}>{story.author?.displayName || "User"}</b>
              {story.musicPreviewUrl ? (
                <small style={{ display: "flex", alignItems: "center", gap: "4px", color: "#d8b4fe", fontSize: "11px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <Music size={11} /> {story.musicTitle} {story.musicArtist ? `· ${story.musicArtist}` : ""}
                </small>
              ) : (
                <small style={{ color: "#cbd5e1", fontSize: "11px" }}>@{story.author?.username || "user"}</small>
              )}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {autoplayBlocked && story.musicPreviewUrl && (
              <button type="button" className="chip" onClick={tryPlayAudio}>
                <Volume2 size={13} style={{ marginRight: "4px", verticalAlign: "middle" }} /> Play Song
              </button>
            )}
            {fullStory?.uid === auth?.currentUser?.uid && (
              <button
                type="button"
                className="tool"
                title="Delete story"
                onClick={async () => {
                  if (!window.confirm("Delete this story?")) return;
                  try {
                    await api(`/social/stories/${fullStory._id}`, { method: "DELETE" });
                    onUpdated?.();
                    onClose();
                  } catch {}
                }}
              >
                <Trash2 size={17} />
              </button>
            )}
            <button type="button" className="tool" onClick={onClose}><X size={18} /></button>
          </div>
        </div>
      </div>

      {/* Full-Screen Media */}
      <div style={{ flex: 1, minHeight: 0, display: "grid", placeItems: "center", position: "relative" }}>
        {(fullStory?.mediaType || story.mediaType) === "video" ? (
          <video src={fullStory?.mediaUrl || story.mediaUrl} autoPlay loop playsInline style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        ) : (
          <img src={fullStory?.mediaUrl || story.mediaUrl} alt="Story" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        )}
        {story.musicPreviewUrl && (
          <audio
            ref={audioRef}
            autoPlay
            playsInline
            src={story.musicPreviewUrl}
            onCanPlay={tryPlayAudio}
          />
        )}
      </div>

      {/* Bottom Caption, Reactions & Views */}
      <div style={{ position: "relative", zIndex: 2, padding: "14px 16px 20px", background: "linear-gradient(0deg, rgba(0,0,0,.85), transparent)", display: "grid", gap: "10px" }}>
        {story.caption && <p style={{ margin: 0, fontSize: "14px", color: "#fff", textAlign: "center" }}>{story.caption}</p>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: "6px" }}>
            {["❤️", "🔥", "😂", "😮", "👏"].map((em) => (
              <button
                key={em}
                type="button"
                className="chip"
                style={{ fontSize: "16px", padding: "6px 10px" }}
                onClick={() => sendReaction(em)}
              >
                {em}
              </button>
            ))}
          </div>
          <button type="button" className="chip" onClick={() => setShowViewers((v) => !v)}>
            <Eye size={13} style={{ marginRight: "4px", verticalAlign: "middle" }} />
            {views.length} views · {reactions.length} reactions
          </button>
        </div>

        {showViewers && (
          <div style={{ background: "rgba(15, 23, 42, 0.92)", padding: "10px", borderRadius: "10px", fontSize: "12px", display: "grid", gap: "6px", maxHeight: "160px", overflowY: "auto" }}>
            <span className="eyebrow">VIEWED BY ({views.length})</span>
            {views.length ? views.map((v, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{v.displayName}</span>
                <small style={{ color: "#8790a5" }}>@{v.username}</small>
              </div>
            )) : <small style={{ color: "#8790a5" }}>No views yet.</small>}
            {reactions.length > 0 && (
              <>
                <span className="eyebrow" style={{ marginTop: "4px" }}>REACTIONS ({reactions.length})</span>
                {reactions.map((r, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>{r.displayName}</span>
                    <span>{r.emoji}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
