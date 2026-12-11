import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ref, onValue, set, update, remove } from 'firebase/database';
import { MessageCircle, Plus, Send, LockKeyhole, Camera, MapPin, Mic, Download, Upload, X, ShieldCheck, ArrowLeft, Check, CheckCheck, Smile, Search, Settings } from 'lucide-react';
import { rtdb } from '../firebase';
import { api } from '../api';
import { encryptMessage, decryptMessage } from '../crypto';
const EmojiPicker = lazy(() => import('emoji-picker-react'));
const cartoons = ['Doraemon','Nobita','Shinchan','Pikachu','Chhota Bheem','Motu','Patlu','Tom','Jerry','Oggy','Scooby','Popeye','Goku','Naruto'];
const fmt = value => { try { return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

export default function ChatPanel({ room, peerStatus, reactions, deletes, profile, setActiveRoom, refreshRooms, messages, setMessages, user, rooms, onOpen, onCreate, onJoin, onBack, setNotice }) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [location, setLocation] = useState(null);
  const [micStream, setMicStream] = useState(null);
  const [mediaPreview, setMediaPreview] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [newHandle, setNewHandle] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiHeight, setEmojiHeight] = useState(320);
  const [reactTargetId, setReactTargetId] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const draftInputRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcripts, setTranscripts] = useState({});
  const [transcribingId, setTranscribingId] = useState(null);
  const typingTimerRef = useRef(null);
  const holdTimerRef = useRef(null);
  const touchStartXRef = useRef(0);
  const messagesEndRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, peerStatus.typing]);

  useEffect(() => () => {
    cameraStream?.getTracks().forEach(t => t.stop());
    micStream?.getTracks().forEach(t => t.stop());
  }, [cameraStream, micStream]);

  const send = async () => {
    if (!draft.trim() || !room) return;
    const recipientId = room.members?.find(m => m !== user.uid);
    if (!recipientId) return setNotice("Waiting for the other participant to join this room.");
    setSending(true);
    try {
      const createdAt = new Date().toISOString();
      const clientMsgId = crypto.randomUUID();
      const replyPayload = replyTo ? { id: replyTo.id, text: replyTo.text.slice(0, 120) } : null;
      const envelope = await encryptMessage(JSON.stringify({ text: draft.trim(), location, clientMsgId, replyTo: replyPayload }), room.code, room.roomId);
      await api("/messages/archive", { method: "POST", body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      await api("/messages/deliver", { method: "POST", body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      setMessages(prev => prev.some(m => m.id === clientMsgId) ? prev : [...prev, {
        id: clientMsgId,
        text: draft.trim(),
        replyTo: replyPayload,
        senderId: user.uid,
        createdAt,
        incoming: false,
        status: peerStatus.online ? "delivered" : "sent"
      }]);
      setDraft("");
      setReplyTo(null);
      setShowEmojiPicker(false);
      if (room?.roomId) {
        update(ref(rtdb, `presence/${room.roomId}/${user.uid}`), { typing: false, lastSeen: Date.now() });
      }
    } catch (e) { setNotice(e.message); }
    finally { setSending(false); }
  };

  const enableCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      setCameraStream(stream);
      const video = document.querySelector("#camera-preview");
      if (video) { video.srcObject = stream; await video.play(); }
    } catch { setNotice("Camera permission was denied or the camera is unavailable."); }
  };
  const capturePhoto = () => {
    const video = document.querySelector("#camera-preview");
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    setMediaPreview(canvas.toDataURL("image/jpeg", .82));
    cameraStream?.getTracks().forEach(t => t.stop()); setCameraStream(null);
  };
  const shareLocation = () => navigator.geolocation.getCurrentPosition(
    pos => setLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
    () => setNotice("Location permission was denied or location is unavailable."),
    { enableHighAccuracy: true, timeout: 12000 }
  );
  const sendVoiceNote = async (dataUrl, mimeType) => {
    if (!room) return;
    const recipientId = room.members?.find(m => m !== user.uid);
    if (!recipientId) return setNotice("Waiting for the other participant to join this room.");
    setSending(true);
    try {
      const createdAt = new Date().toISOString();
      const clientMsgId = crypto.randomUUID();
      const envelope = await encryptMessage(
        JSON.stringify({ text: "🎤 Voice note", voiceNote: dataUrl, voiceMime: mimeType, location, clientMsgId }),
        room.code,
        room.roomId
      );
      await api("/messages/archive", { method: "POST", body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      await api("/messages/deliver", { method: "POST", body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      setMessages(prev => prev.some(m => m.id === clientMsgId) ? prev : [...prev, {
        id: clientMsgId,
        text: "🎤 Voice note",
        voiceNote: dataUrl,
        voiceMime: mimeType,
        senderId: user.uid,
        createdAt,
        incoming: false,
        status: peerStatus.online ? "delivered" : "sent"
      }]);
    } catch (e) { setNotice(e.message); }
    finally { setSending(false); }
  };

  const startVoiceRecord = async () => {
    if (recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      setMicStream(stream);
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        setMicStream(null);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 200) return;
        const reader = new FileReader();
        reader.onload = () => sendVoiceNote(String(reader.result || ""), blob.type || "audio/webm");
        reader.readAsDataURL(blob);
      };
      recorder.start();
      setRecording(true);
    } catch {
      setNotice("Microphone permission was denied or unavailable.");
    }
  };

  const stopVoiceRecord = () => {
    if (!recording || !mediaRecorderRef.current) return;
    setRecording(false);
    if (mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const transcribeVoice = async m => {
    if (!m.voiceNote) return;
    setTranscribingId(m.id);
    try {
      const res = await api("/messages/transcribe", {
        method: "POST",
        body: JSON.stringify({ audioBase64: m.voiceNote, mimeType: m.voiceMime || "audio/webm" })
      });
      setTranscripts(prev => ({ ...prev, [m.id]: res.transcript || "(No speech detected)" }));
    } catch (err) {
      setNotice(err.message);
    } finally {
      setTranscribingId(null);
    }
  };

  const enableMic = async () => {
    try { setMicStream(await navigator.mediaDevices.getUserMedia({ audio: true, video: false })); }
    catch { setNotice("Microphone permission was denied or unavailable."); }
  };
  const stopMic = () => { micStream?.getTracks().forEach(t => t.stop()); setMicStream(null); };

  const exportArchive = async () => {
    try {
      const data = await api(`/messages/${room.roomId}/export`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob); const a = document.createElement("a");
      a.href = url; a.download = `secretchat-${room.roomId}.encrypted.json`; a.click(); URL.revokeObjectURL(url);
    } catch (e) { setNotice(e.message); }
  };
  const importArchive = async e => {
    const file = e.target.files?.[0]; if (!file || !room) return;
    try {
      const data = JSON.parse(await file.text());
      const result = await api(`/messages/${room.roomId}/import`, { method: "POST", body: JSON.stringify(data) });
      setNotice(`Imported ${result.imported} encrypted archive records.`);
    } catch (err) { setNotice(err.message); }
    e.target.value = "";
  };

  const searchUsers = async e => {
    e.preventDefault();
    if (!searchQuery.trim()) return setSearchResults([]);
    setSearching(true);
    try {
      setSearchResults(await api(`/profile/search?q=${encodeURIComponent(searchQuery.trim())}`));
    } catch (err) { setNotice(err.message); }
    finally { setSearching(false); }
  };

  const startChatWithUser = async target => {
    try {
      const created = await api("/rooms", { method: "POST", body: JSON.stringify({ recipientUid: target.uid }) });
      if (created.code) localStorage.setItem(`secretchat-code-${created.roomId}`, created.code);
      await refreshRooms();
      setActiveRoom(created);
      setSearchQuery("");
      setSearchResults([]);
    } catch (err) { setNotice(err.message); }
  };

  if (!room) return (
    <div className="panel recent-panel" style={{ maxWidth: "680px", margin: "0 auto" }}>
      <form onSubmit={searchUsers} style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
        <input
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Search users by @username or name..."
          style={{ flex: 1, background: "#0d121e", border: "1px solid #2a3348", color: "#eef0f8", padding: "10px 12px", borderRadius: "9px", outline: "none", fontSize: "13px" }}
        />
        <button type="submit" className="primary" disabled={searching}>
          <Search size={15}/> {searching ? "..." : "Search"}
        </button>
      </form>
      {searchResults.length > 0 && (
        <div style={{ marginBottom: "18px", borderBottom: "1px solid #242b3b", paddingBottom: "12px" }}>
          <span className="eyebrow">SEARCH RESULTS</span>
          {searchResults.map(u => (
            <button className="room-row" key={u.uid} onClick={() => startChatWithUser(u)}>
              <div className="avatar">{(u.displayName || u.username || "U")[0].toUpperCase()}</div>
              <div className="room-info"><b>{u.displayName}</b><small>@{u.username}</small></div>
              <span className="recent-count" style={{ color: "#a899ff", fontSize: "12px" }}>Chat</span>
            </button>
          ))}
        </div>
      )}
      <div className="section-head">
        <div><span className="eyebrow">YOUR CONNECTIONS</span><h3>All chat rooms</h3></div>
        <span className="count">{rooms.length}</span>
      </div>
      {rooms.length ? rooms.map((r, i) => (
        <button className="room-row" key={r.roomId} onClick={() => onOpen(r)}>
          <div className="avatar">{cartoons[i % cartoons.length][0]}</div>
          <div className="room-info"><b>{r.peer ? (r.peer.displayName || r.peer.username) : `@${r.handle || r.roomId.slice(0, 8)}`}</b><small>{r.peer ? `@${r.peer.username}` : "Private room"}</small></div>
          <span className="recent-count">{r.messageCount > 0 ? r.messageCount : ""}</span>
        </button>
      )) : (
        <div className="empty-state">
          <MessageCircle size={38}/>
          <p>No chat rooms yet.</p>
          <small>Create a room or join one with a Chatroom ID.</small>
        </div>
      )}
      <div className="actions" style={{ marginTop: "18px" }}>
        <button className="primary" onClick={onCreate}><Plus size={16}/> Create room</button>
        <button className="secondary" onClick={onJoin}>Join room</button>
      </div>
    </div>
  );
  return <div className="chat-fullscreen">
    <div className="chat-main panel">
      <div className="chat-heading">
        <button className="tool" title="Back" onClick={onBack}><ArrowLeft size={18}/></button>
        <div className="avatar">♡</div>
        <div>
          <b>{room.peer ? `${room.peer.displayName || room.peer.username} (@${room.peer.username})` : `@${room.handle || room.roomId.slice(0, 13)}`}</b>
          <small style={{ color: peerStatus.typing || peerStatus.online ? "#4ade80" : "#8790a5", fontWeight: peerStatus.typing || peerStatus.online ? 600 : 400 }}>
            {peerStatus.typing
              ? "typing..."
              : peerStatus.online
              ? "Online"
              : peerStatus.lastSeen
              ? `Last Seen at ${fmt(peerStatus.lastSeen)}`
              : "Offline"}
          </small>
        </div>
        <span className="secure-pill"><LockKeyhole size={14}/> E2E</span>
        <button className="tool" title="Chat settings" onClick={() => setShowSettings(true)}><Settings size={18}/></button>
      </div>
      <div
        className="chat-messages"
        onClick={() => {
          if (showEmojiPicker) {
            setShowEmojiPicker(false);
            draftInputRef.current?.focus();
          }
        }}
        onScroll={e => {
          const el = e.currentTarget;
          if (el.scrollHeight > el.clientHeight && el.scrollTop === 0 && messages.length > 15) {
            setMessages(prev => prev.slice(-15));
          }
        }}
      >
        {!messages.length && <div className="empty-state"><LockKeyhole size={27}/><p>Your conversation starts here.</p><small>Messages are encrypted on your device.</small></div>}
        {messages.map(m => {
          const msgReactions = Object.values(reactions[m.id] || {});
          const deletedAll = deletes[m.id];
          const isDeleted = Boolean(m.deletedForMe || deletedAll);
          const actorName = profile?.displayName || profile?.username || "User";
          return (
            <div
              className={`message ${m.incoming ? "incoming" : "outgoing"}`}
              key={m.id}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                if (!isDeleted) setReactTargetId(prev => (prev === m.id ? null : m.id));
              }}
              onTouchStart={e => {
                touchStartXRef.current = e.touches[0]?.clientX || 0;
                if (!isDeleted) holdTimerRef.current = setTimeout(() => setReactTargetId(m.id), 450);
              }}
              onTouchMove={e => {
                const dx = (e.touches[0]?.clientX || 0) - touchStartXRef.current;
                if (dx > 50 && !isDeleted) {
                  clearTimeout(holdTimerRef.current);
                  setReplyTo({ id: m.id, text: m.text });
                }
              }}
              onTouchEnd={() => clearTimeout(holdTimerRef.current)}
            >
              {m.replyTo && !isDeleted && (
                <div style={{ borderLeft: "2px solid #a899ff", paddingLeft: "8px", marginBottom: "6px", fontSize: "11px", opacity: 0.8 }}>
                  {m.replyTo.text}
                </div>
              )}
              {deletedAll ? (
                <div style={{ fontStyle: "italic", opacity: 0.75 }}>
                  This message was deleted for all by {deletedAll.by}
                </div>
              ) : m.deletedForMe ? (
                <div style={{ fontStyle: "italic", opacity: 0.75 }}>
                  This message was deleted for you by {m.deletedBy}
                </div>
              ) : m.voiceNote ? (
                <div style={{ display: "grid", gap: "6px" }}>
                  <audio controls src={m.voiceNote} style={{ width: "220px", maxWidth: "100%", height: "34px" }} />
                  <button
                    type="button"
                    className="chip"
                    style={{ width: "fit-content" }}
                    disabled={transcribingId === m.id}
                    onClick={() => transcribeVoice(m)}
                  >
                    {transcribingId === m.id ? "Transcribing..." : transcripts[m.id] ? "Re-transcribe" : "Transcribe"}
                  </button>
                  {transcripts[m.id] && (
                    <div style={{ fontSize: "12px", opacity: 0.9, borderLeft: "2px solid #a899ff", paddingLeft: "8px" }}>
                      {transcripts[m.id]}
                    </div>
                  )}
                </div>
              ) : (
                <div>{m.text}</div>
              )}
              {msgReactions.length > 0 && !isDeleted && (
                <div style={{ display: "flex", gap: "4px", marginTop: "4px", fontSize: "14px" }}>
                  {msgReactions.map((em, idx) => <span key={idx}>{em}</span>)}
                </div>
              )}
              {reactTargetId === m.id && !isDeleted && (
                <div style={{ display: "grid", gap: "6px", marginTop: "6px", background: "#141927", padding: "8px", borderRadius: "12px", border: "1px solid #2a3348" }}>
                  <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    {["❤️", "👍", "😂", "😮", "😢", "🙏"].map(em => (
                      <button
                        key={em}
                        type="button"
                        style={{ background: "transparent", fontSize: "16px", padding: "0 2px" }}
                        onClick={() => {
                          set(ref(rtdb, `reactions/${room.roomId}/${m.id}/${user.uid}`), em);
                          setReactTargetId(null);
                        }}
                      >
                        {em}
                      </button>
                    ))}
                    <button type="button" style={{ background: "transparent", fontSize: "12px", color: "#9da6bc", marginLeft: "auto" }} onClick={() => setReactTargetId(null)}>✕</button>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        setReplyTo({ id: m.id, text: m.text });
                        setReactTargetId(null);
                      }}
                    >
                      Reply
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        setMessages(prev => prev.map(item => (item.id === m.id ? { ...item, deletedForMe: true, deletedBy: actorName } : item)));
                        setReactTargetId(null);
                      }}
                    >
                      Delete for me
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        set(ref(rtdb, `deletes/${room.roomId}/${m.id}`), { by: actorName });
                        setReactTargetId(null);
                      }}
                    >
                      Delete for all
                    </button>
                  </div>
                </div>
              )}
              <small>
                {fmt(m.createdAt)} · {m.incoming ? "Received" : "Sent"}
                {!m.incoming && (
                  m.status === "seen" ? (
                    <CheckCheck size={13} title="Seen" style={{ color: "#38bdf8", verticalAlign: "middle", marginLeft: "5px" }} />
                  ) : m.status === "delivered" ? (
                    <CheckCheck size={13} title="Delivered" style={{ color: "#a5abc0", verticalAlign: "middle", marginLeft: "5px" }} />
                  ) : (
                    <Check size={13} title="Sent (offline)" style={{ color: "#a5abc0", verticalAlign: "middle", marginLeft: "5px" }} />
                  )
                )}
              </small>
            </div>
          );
        })}
        {peerStatus.typing && (
          <div className="message incoming typing-bubble">
            <span className="typing-dots"><i/><i/><i/></span>
          </div>
        )}
        <div ref={messagesEndRef}/>
      </div>
      <div className="composer-tools">
        <button className="tool" title="Emoji" onClick={() => setShowEmojiPicker(v => !v)}><Smile size={17}/></button>
        <button className="tool" title="Request camera" onClick={enableCamera}><Camera size={17}/></button>
        <button className="tool" title="Share location" onClick={shareLocation}><MapPin size={17}/></button>
        <button
          className={`tool ${recording ? "tool-on" : ""}`}
          title="Hold to record voice note"
          onMouseDown={startVoiceRecord}
          onMouseUp={stopVoiceRecord}
          onMouseLeave={stopVoiceRecord}
          onTouchStart={e => { e.preventDefault(); startVoiceRecord(); }}
          onTouchEnd={stopVoiceRecord}
        >
          <Mic size={17}/>
        </button>
      </div>
      {showEmojiPicker && (
        <div
          style={{ padding: "0 18px 8px" }}
          onClick={e => e.stopPropagation()}
        >
          <div
            title="Drag up to expand, drag down to close"
            style={{ display: "grid", placeItems: "center", padding: "8px 0", cursor: "ns-resize", touchAction: "none" }}
            onMouseDown={e => {
              const startY = e.clientY;
              const startH = emojiHeight;
              const onMove = ev => {
                const nextH = startH + (startY - ev.clientY);
                if (nextH < 170) {
                  setShowEmojiPicker(false);
                  draftInputRef.current?.focus();
                  cleanup();
                } else {
                  setEmojiHeight(Math.min(520, Math.max(200, nextH)));
                }
              };
              const cleanup = () => {
                window.removeEventListener("mousemove", onMove);
                window.removeEventListener("mouseup", cleanup);
              };
              window.addEventListener("mousemove", onMove);
              window.addEventListener("mouseup", cleanup);
            }}
            onTouchStart={e => {
              const startY = e.touches[0]?.clientY || 0;
              const startH = emojiHeight;
              const onMove = ev => {
                const nextH = startH + (startY - (ev.touches[0]?.clientY || startY));
                if (nextH < 170) {
                  setShowEmojiPicker(false);
                  draftInputRef.current?.focus();
                  cleanup();
                } else {
                  setEmojiHeight(Math.min(520, Math.max(200, nextH)));
                }
              };
              const cleanup = () => {
                window.removeEventListener("touchmove", onMove);
                window.removeEventListener("touchend", cleanup);
              };
              window.addEventListener("touchmove", onMove);
              window.addEventListener("touchend", cleanup);
            }}
          >
            <div style={{ width: "42px", height: "4px", borderRadius: "4px", background: "#4b5563" }} />
          </div>
          <Suspense fallback={<div className="tiny">Loading emojis...</div>}>
            <EmojiPicker
              theme="dark"
              height={emojiHeight}
              width="100%"
              onEmojiClick={emojiData => setDraft(prev => prev + emojiData.emoji)}
            />
          </Suspense>
        </div>
      )}
      {cameraStream && <div className="permission-panel"><video id="camera-preview" muted playsInline/><button className="primary" onClick={capturePhoto}>Capture photo</button><button className="secondary" onClick={() => {cameraStream.getTracks().forEach(t=>t.stop());setCameraStream(null);}}>Cancel</button></div>}
      {mediaPreview && <div className="permission-panel"><img src={mediaPreview} alt="Your captured preview"/><button className="secondary" onClick={() => setMediaPreview("")}>Discard photo</button><small>Preview only in this MVP; image-message sending can be added with encrypted binary payloads.</small></div>}
      {location && <div className="location-chip">Location attached to next message · {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)} <button onClick={() => setLocation(null)}>Remove</button></div>}
      {micStream && <div className="location-chip">Microphone is active. <button onClick={stopMic}>Stop microphone</button></div>}
      {replyTo && (
        <div className="location-chip" style={{ borderLeft: "3px solid #a899ff" }}>
          Replying to: <b>{replyTo.text.slice(0, 60)}</b>
          <button onClick={() => setReplyTo(null)}>✕</button>
        </div>
      )}
      <div className="composer"><textarea ref={draftInputRef} value={draft} onFocus={() => setShowEmojiPicker(false)} onChange={e => {
        setDraft(e.target.value);
        if (room?.roomId) {
          update(ref(rtdb, `presence/${room.roomId}/${user.uid}`), { typing: true, lastSeen: Date.now() });
          clearTimeout(typingTimerRef.current);
          typingTimerRef.current = setTimeout(() => {
            update(ref(rtdb, `presence/${room.roomId}/${user.uid}`), { typing: false, lastSeen: Date.now() });
          }, 2000);
        }
      }} placeholder="Write a private message…" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}}/><button className="send-btn" disabled={sending || !draft.trim()} onClick={send}><Send size={18}/></button></div>
    </div>
    {showSettings && (
      <div className="aside-modal-backdrop" onClick={() => setShowSettings(false)}>
        <aside className="chat-aside panel aside-modal" onClick={e => e.stopPropagation()}>
          <div className="aside-modal-head">
            <span className="eyebrow">SECURITY</span>
            <button className="tool" title="Close" onClick={() => setShowSettings(false)}><X size={16}/></button>
          </div>
          <h3>Your chat code</h3>
          <div className="code-box">{room.code.match(/.{1,6}/g)?.join(" ")}</div>
          <p className="tiny">Chatroom ID: <b>@{room.handle || room.roomId}</b></p>
          <button className="secondary wide" onClick={() => navigator.clipboard.writeText(`@${room.handle || room.roomId}`)}>Copy Chatroom ID</button>
          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <input
              value={newHandle}
              onChange={e => setNewHandle(e.target.value)}
              placeholder="New @chatroom_id"
              style={{ flex: 1, background: "#0d121e", border: "1px solid #2a3348", color: "#eef0f8", padding: "8px 10px", borderRadius: "8px", fontSize: "12px" }}
            />
            <button
              className="primary"
              onClick={async () => {
                if (!newHandle.trim()) return;
                try {
                  const updated = await api(`/rooms/${room.roomId}/handle`, {
                    method: "PATCH",
                    body: JSON.stringify({ handle: newHandle.trim() })
                  });
                  setActiveRoom(prev => ({ ...prev, handle: updated.handle }));
                  setNewHandle("");
                  await refreshRooms();
                } catch (e) { setNotice(e.message); }
              }}
            >
              Save
            </button>
          </div>
          <div className="divider"/>
          <div className="aside-stat"><ShieldCheck size={17}/><span>Encrypted archive</span><b>On</b></div>
          <div className="aside-stat"><MessageCircle size={17}/><span>One-time view</span><b>On</b></div>
          {room.createdBy === user.uid && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "12px" }}>
              <button className="secondary" onClick={exportArchive}><Download size={15}/> Download</button>
              <label className="secondary" style={{ cursor: "pointer" }}><Upload size={15}/> Upload<input type="file" accept="application/json" hidden onChange={importArchive}/></label>
            </div>
          )}
          <p className="tiny">Opening a message removes its live RTDB copy. The MongoDB archive is retained as ciphertext.</p>
        </aside>
      </div>
    )}
  </div>;
}

