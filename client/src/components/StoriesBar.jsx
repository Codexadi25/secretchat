import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../api";
import StoryCreatorModal from "./StoryCreatorModal";
import StoryViewerModal from "./StoryViewerModal";

export default function StoriesBar({ setNotice }) {
  const [stories, setStories] = useState([]);
  const [activeStory, setActiveStory] = useState(null);
  const [showAdd, setShowAdd] = useState(false);

  const loadStories = async () => {
    try {
      setStories(await api("/social/stories/meta"));
    } catch {
      // Ignore if not loaded
    }
  };

  useEffect(() => {
    loadStories();
  }, []);

  return (
    <>
      <div className="panel" style={{ padding: "14px 18px", marginBottom: "18px", display: "flex", gap: "14px", overflowX: "auto", alignItems: "center" }}>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          style={{ display: "grid", placeItems: "center", gap: "6px", background: "transparent", flexShrink: 0 }}
        >
          <div style={{ width: "52px", height: "52px", borderRadius: "50%", border: "2px dashed #a899ff", display: "grid", placeItems: "center", color: "#a899ff" }}>
            <Plus size={20} />
          </div>
          <small style={{ fontSize: "11px", color: "#9da6bc" }}>Add Story</small>
        </button>

        {stories.map((s) => (
          <button
            key={s._id}
            type="button"
            onClick={() => setActiveStory(s)}
            style={{ display: "grid", placeItems: "center", gap: "6px", background: "transparent", flexShrink: 0 }}
          >
            <div style={{ width: "54px", height: "54px", borderRadius: "50%", padding: "2px", background: "linear-gradient(135deg, #a899ff, #ec4899)" }}>
              <img
                src={s.author?.photoURL || s.mediaUrl}
                alt={s.author?.displayName || "Story"}
                style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover", border: "2px solid #090b12" }}
              />
            </div>
            <small style={{ fontSize: "11px", color: "#eef0f8", maxWidth: "64px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {s.author?.displayName || "User"}
            </small>
          </button>
        ))}
      </div>

      {showAdd && (
        <StoryCreatorModal
          onClose={() => setShowAdd(false)}
          onPublished={() => {
            setShowAdd(false);
            loadStories();
          }}
          setNotice={setNotice}
        />
      )}

      {activeStory && (
        <StoryViewerModal
          story={activeStory}
          onClose={() => setActiveStory(null)}
          onUpdated={loadStories}
        />
      )}
    </>
  );
}
