import React, { useEffect, useRef, useState } from "react";
import { Camera, Image as ImageIcon, Music, Pause, Play, RotateCcw, RotateCw, Search, Video, X } from "lucide-react";
import { api } from "../api";

function compressImageDataUrl(dataUrl, maxDim = 1080, quality = 0.72) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function StoryCreatorModal({ onClose, onPublished, setNotice }) {
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState("image");
  const [caption, setCaption] = useState("");
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [musicQuery, setMusicQuery] = useState("");
  const [tracks, setTracks] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(15);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const gestureRef = useRef({ dist: 0, angle: 0, zoom: 1, rotation: 0 });
  const previewAudioRef = useRef(null);
  const previewStopRef = useRef(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const galleryInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        // Camera unavailable; user can still pick from gallery
      }
    })();
    return () => {
      active = false;
      clearInterval(timerRef.current);
      clearTimeout(previewStopRef.current);
      previewAudioRef.current?.pause();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const capturePhoto = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d").drawImage(v, 0, 0);
    const compressed = await compressImageDataUrl(canvas.toDataURL("image/jpeg", 0.8));
    setMediaType("image");
    setMediaUrl(compressed);
  };

  const toggleVideoRecord = () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      clearInterval(timerRef.current);
      return;
    }
    if (!streamRef.current) return;
    chunksRef.current = [];
    const rec = new MediaRecorder(streamRef.current, { videoBitsPerSecond: 400_000 });
    recorderRef.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || "video/webm" });
      const reader = new FileReader();
      reader.onload = () => {
        setMediaType("video");
        setMediaUrl(String(reader.result || ""));
      };
      reader.readAsDataURL(blob);
    };
    rec.start();
    setRecording(true);
    setRecSec(0);
    timerRef.current = setInterval(() => {
      setRecSec((s) => {
        if (s >= 59) {
          rec.stop();
          setRecording(false);
          clearInterval(timerRef.current);
          return 60;
        }
        return s + 1;
      });
    }, 1000);
  };

  const handleGalleryFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVid = file.type.startsWith("video/");
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result || "");
      if (isVid) {
        setMediaType("video");
        setMediaUrl(raw);
      } else {
        setMediaType("image");
        setMediaUrl(await compressImageDataUrl(raw));
      }
    };
    reader.readAsDataURL(file);
  };

  const searchMusic = async (e) => {
    e.preventDefault();
    if (!musicQuery.trim()) return;
    try {
      setTracks(await api(`/social/music?q=${encodeURIComponent(musicQuery.trim())}`));
    } catch (err) {
      setNotice(err.message);
    }
  };

  const applyImageTransform = () => {
    if (!mediaUrl || mediaType !== "image") return;
    const img = new Image();
    img.onload = () => {
      const size = 900;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, size, size);
      ctx.translate(size / 2, size / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(zoom, zoom);
      const scale = Math.max(size / img.width, size / img.height);
      ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
      setMediaUrl(canvas.toDataURL("image/jpeg", 0.78));
      setZoom(1);
      setRotation(0);
    };
    img.src = mediaUrl;
  };

  const toggleMusicPreview = () => {
    const audio = previewAudioRef.current;
    if (!audio || !selectedTrack?.previewUrl) return;
    if (previewPlaying) {
      audio.pause();
      clearTimeout(previewStopRef.current);
      setPreviewPlaying(false);
      return;
    }
    audio.currentTime = startSec;
    audio.play().catch(() => {});
    setPreviewPlaying(true);
    clearTimeout(previewStopRef.current);
    previewStopRef.current = setTimeout(() => {
      audio.pause();
      setPreviewPlaying(false);
    }, durationSec * 1000);
  };

  const publish = async (e) => {
    e.preventDefault();
    if (!mediaUrl) return;
    setSaving(true);
    try {
      await api("/social/stories", {
        method: "POST",
        body: JSON.stringify({
          mediaUrl,
          mediaType,
          caption: caption.trim(),
          musicTitle: selectedTrack?.title || "",
          musicArtist: selectedTrack?.artist || "",
          musicPreviewUrl: selectedTrack?.previewUrl || "",
          musicStartSec: startSec,
          musicDurationSec: durationSec
        })
      });
      onPublished();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="aside-modal-backdrop" onClick={onClose}>
      <div
        className="panel aside-modal"
        style={{ padding: "16px", width: "min(440px, 100%)", maxHeight: "92vh", overflowY: "auto", display: "grid", gap: "10px", boxSizing: "border-box" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="aside-modal-head">
          <span className="eyebrow">CREATE 24H STORY</span>
          <button type="button" className="tool" onClick={onClose}><X size={16} /></button>
        </div>

        {!mediaUrl ? (
          <>
            <video ref={videoRef} muted playsInline style={{ width: "100%", maxHeight: "260px", objectFit: "cover", borderRadius: "12px", background: "#080a10" }} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
              <button type="button" className="primary" onClick={capturePhoto}><Camera size={15} /> Photo</button>
              <button type="button" className={recording ? "primary" : "secondary"} onClick={toggleVideoRecord}>
                <Video size={15} /> {recording ? `${recSec}s` : "Video 60s"}
              </button>
              <button type="button" className="secondary" onClick={() => galleryInputRef.current?.click()}>
                <ImageIcon size={15} /> Gallery
              </button>
              <input ref={galleryInputRef} type="file" accept="image/*,video/*" hidden onChange={handleGalleryFile} />
            </div>
          </>
        ) : (
          <>
            {mediaType === "video" ? (
              <video src={mediaUrl} controls style={{ width: "100%", maxHeight: "240px", borderRadius: "12px" }} />
            ) : (
              <div style={{ display: "grid", gap: "8px" }}>
                <div
                  style={{ width: "100%", height: "240px", overflow: "hidden", borderRadius: "12px", background: "#000", display: "grid", placeItems: "center", touchAction: "none" }}
                  onTouchStart={(e) => {
                    if (e.touches.length === 2) {
                      const dx = e.touches[1].clientX - e.touches[0].clientX;
                      const dy = e.touches[1].clientY - e.touches[0].clientY;
                      gestureRef.current = {
                        dist: Math.hypot(dx, dy),
                        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
                        zoom,
                        rotation
                      };
                    }
                  }}
                  onTouchMove={(e) => {
                    if (e.touches.length === 2) {
                      e.preventDefault();
                      const dx = e.touches[1].clientX - e.touches[0].clientX;
                      const dy = e.touches[1].clientY - e.touches[0].clientY;
                      const dist = Math.hypot(dx, dy);
                      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
                      const nextZoom = Math.min(3, Math.max(1, gestureRef.current.zoom * (dist / (gestureRef.current.dist || 1))));
                      const nextRot = Math.round(gestureRef.current.rotation + (angle - gestureRef.current.angle));
                      setZoom(nextZoom);
                      setRotation(nextRot);
                    }
                  }}
                >
                  <img
                    src={mediaUrl}
                    alt="Preview"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transition: "transform 0.05s linear"
                    }}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", fontSize: "11px", color: "#9da6bc" }}>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button type="button" className="chip" onClick={() => setRotation((r) => r - 90)}><RotateCcw size={12} /></button>
                    <button type="button" className="chip" onClick={() => setRotation((r) => r + 90)}><RotateCw size={12} /></button>
                    <button type="button" className="chip" onClick={() => { setZoom(1); setRotation(0); }}>Reset</button>
                  </div>
                  <span>{rotation}°</span>
                  <button type="button" className="chip" onClick={applyImageTransform}>Done</button>
                </div>
              </div>
            )}
            <button type="button" className="secondary" onClick={() => setMediaUrl("")}>Retake / Choose another</button>
          </>
        )}

        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Story caption (optional)"
          style={{ background: "#0d121e", border: "1px solid #2a3348", color: "#eef0f8", padding: "10px", borderRadius: "8px", fontSize: "12px", width: "100%" }}
        />

        <form onSubmit={searchMusic} style={{ display: "flex", gap: "6px" }}>
          <input
            value={musicQuery}
            onChange={(e) => setMusicQuery(e.target.value)}
            placeholder="Search song or artist..."
            style={{ flex: 1, minWidth: 0, background: "#0d121e", border: "1px solid #2a3348", color: "#eef0f8", padding: "9px 10px", borderRadius: "8px", fontSize: "12px" }}
          />
          <button type="submit" className="secondary"><Search size={14} /></button>
        </form>

        {tracks.length > 0 && (
          <div style={{ maxHeight: "120px", overflowY: "auto", display: "grid", gap: "6px" }}>
            {tracks.map((t) => (
              <button
                key={t.id}
                type="button"
                className="room-row"
                style={{ padding: "6px", background: selectedTrack?.id === t.id ? "#27233b" : "transparent", borderRadius: "8px" }}
                onClick={() => setSelectedTrack(t)}
              >
                <img src={t.cover} alt={t.title} style={{ width: "32px", height: "32px", borderRadius: "6px" }} />
                <div className="room-info"><b>{t.title}</b><small>{t.artist}</small></div>
              </button>
            ))}
          </div>
        )}

        {selectedTrack && (
          <div style={{ background: "#0d121e", padding: "10px", borderRadius: "10px", border: "1px solid #2a3348", display: "grid", gap: "6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px" }}>
              <button type="button" className="chip" onClick={toggleMusicPreview}>
                {previewPlaying ? <Pause size={12} /> : <Play size={12} />}
              </button>
              <Music size={14} color="#a899ff" />
              <b style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selectedTrack.title}</b>
              <span style={{ color: "#8790a5" }}>{startSec}s · {durationSec}s</span>
              <audio ref={previewAudioRef} src={selectedTrack.previewUrl} onEnded={() => setPreviewPlaying(false)} />
            </div>
            {/* Instagram-style Waveform Scrubber */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
              <button
                type="button"
                onClick={() => setDurationSec(d => (d === 15 ? 30 : d === 30 ? 60 : 15))}
                title="Tap to cycle clip duration (15s / 30s / 60s)"
                style={{ width: 32, height: 32, borderRadius: "50%", border: "1.5px solid #fff", background: "transparent", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
              >
                {durationSec}
              </button>
              <input
                type="range"
                min={0}
                max={25}
                value={startSec}
                onChange={(e) => setStartSec(Number(e.target.value))}
                style={{ flex: 1, accentColor: "#dd2a7b", cursor: "pointer" }}
              />
              <button
                type="button"
                onClick={togglePreview}
                style={{ width: 32, height: 32, borderRadius: "50%", border: "none", background: "#fff", color: "#090B12", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}
              >
                {previewPlaying ? <Pause size={13} /> : <Play size={13} />}
              </button>
            </div>
            <div style={{ position: "relative", height: 48, marginTop: 10, borderRadius: 10, background: "#090B12", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 8px", gap: 3 }}>
              <div
                style={{
                  position: "absolute",
                  top: 4,
                  bottom: 4,
                  left: `${(startSec / 25) * 62}%`,
                  width: "36%",
                  borderRadius: 8,
                  background: "linear-gradient(90deg, #F58529, #DD2A7B, #8134AF)",
                  opacity: 0.9,
                  pointerEvents: "none",
                }}
              />
              {Array.from({ length: 32 }).map((_, idx) => {
                const h = 10 + ((idx * 17) % 24);
                return (
                  <span
                    key={idx}
                    style={{ position: "relative", zIndex: 1, width: 3, height: h, borderRadius: 2, background: "#fff", opacity: 0.85 }}
                  />
                );
              })}
            </div>
          </div>
        )}

        <button type="button" className="primary wide" disabled={saving || !mediaUrl} onClick={publish}>
          {saving ? "Publishing..." : "Share Story (24h)"}
        </button>
      </div>
    </div>
  );
}
