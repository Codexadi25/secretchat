import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { onAuthStateChanged } from "firebase/auth";
import { ref, onChildAdded, onValue, onDisconnect, set, update, remove } from "firebase/database";
import { MessageCircle, Gamepad2, Settings, LogOut, Plus, Send, LockKeyhole, Camera, MapPin, Mic, Download, Upload, X, ShieldCheck, Sparkles, ArrowLeft, Check, CheckCheck, Smile, Search } from "lucide-react";
const EmojiPicker = lazy(() => import("emoji-picker-react"));
import { auth, rtdb } from "./firebase";
import { api } from "./api";
import { ProfileSkeleton } from "./components/Skeleton";
const ProfileTab = lazy(() => import("./components/ProfileTab"));
const UserProfileModal = lazy(() => import("./components/UserProfileModal"));
const Home = lazy(() => import("./components/HomeTab"));
const TicTacToe = lazy(() => import("./components/TicTacToeTab"));
const ChatPanel = lazy(() => import("./components/ChatPanel"));
const ExploreTab = lazy(() => import("./components/ExploreTab"));
import { decryptMessage, encryptMessage } from "./crypto";
import AuthScreen from "./components/AuthScreen";
import PermissionGate from "./components/PermissionGate";
import StoriesBar from "./components/StoriesBar";
import { completeEmailOtp, serializeUser, setUser, signOutUser } from "./store/authSlice";

const cartoons = ["Doraemon", "Shinchan", "Nobita", "Jerry", "Tom", "Scooby-Doo", "Pikachu", "Mickey"];
const fmt = d => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function App() {
  const dispatch = useDispatch();
  const user = useSelector((s) => s.auth.user);
  const [profile, setProfile] = useState(null);
  const [viewingUid, setViewingUid] = useState(null);
  const [liveNotif, setLiveNotif] = useState(null);
  useEffect(() => {
    if (!user?.uid || !rtdb) return;
    const unsub = onChildAdded(ref(rtdb, `notifications/${user.uid}`), snap => {
      const val = snap.val();
      if (val) setLiveNotif({ id: snap.key, ...val });
      remove(ref(rtdb, `notifications/${user.uid}/${snap.key}`)).catch(() => {});
    });
    return () => unsub();
  }, [user?.uid]);
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [tab, setTab] = useState(() => localStorage.getItem("secretchat-tab") || "home");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [permissionsReady, setPermissionsReady] = useState(false);
  const [peerStatus, setPeerStatus] = useState({ online: false, typing: false, lastSeen: null });
  const [reactions, setReactions] = useState({});
  const [deletes, setDeletes] = useState({});

  useEffect(() => {
    dispatch(completeEmailOtp(window.location.href));
  }, [dispatch]);

  useEffect(() => {
    localStorage.setItem("secretchat-tab", tab);
  }, [tab]);

  useEffect(() => {
    if (tab === "chat" && activeRoom) {
      const uname = profile?.username || profile?.displayName || "user";
      const cid = activeRoom.handle || activeRoom.roomId;
      const target = `/${encodeURIComponent(uname)}/chat?=${encodeURIComponent(cid)}`;
      if (window.location.pathname + window.location.search !== target) {
        window.history.replaceState(null, "", target);
      }
    } else if (tab === "home" && window.location.pathname !== "/") {
      window.history.replaceState(null, "", "/");
    }
  }, [tab, activeRoom, profile?.username, profile?.displayName]);

  useEffect(() => onAuthStateChanged(auth, async u => {
    dispatch(setUser(serializeUser(u)));
    if (u) {
      try {
        const p = await api("/profile/me");
        setProfile(p);
        const pathUser = window.location.pathname.replace(/^\/+|\/+$/g, "");
        if (pathUser && !["home", "chat", "explore", "game", "profile"].includes(pathUser.toLowerCase())) {
          if (p?.username && pathUser.toLowerCase() === p.username.toLowerCase()) {
            setTab("profile");
          } else {
            api(`/profile/search?q=${encodeURIComponent(pathUser)}`)
              .then(list => {
                const match = Array.isArray(list) && list.find(u => u.username?.toLowerCase() === pathUser.toLowerCase());
                if (match) setViewingUid(match.uid);
              })
              .catch(() => {});
          }
        }
        const fetchedRooms = await api("/rooms");
        setRooms(fetchedRooms);
        const savedRoomId = localStorage.getItem("secretchat-active-room");
        const queryChatId = decodeURIComponent((window.location.search || "").replace(/^\?=/, ""));
        const targetId = queryChatId || savedRoomId;
        if (targetId) {
          const match = fetchedRooms.find(r => r.roomId === targetId || r.handle === targetId);
          if (match) {
            setActiveRoom(match);
            if (queryChatId) setTab("chat");
          }
        }
      } catch (e) { setNotice(e.message); }
    } else { setProfile(null); setRooms([]); setActiveRoom(null); }
  }), [dispatch]);

  const refreshRooms = async () => setRooms(await api("/rooms"));
  const logout = async () => { await dispatch(signOutUser()); setTab("home"); };

  const createRoom = async () => {
    const handle = prompt("Choose a custom Chatroom ID (like @my_chat, optional):");
    if (handle === null) return;
    try {
      const room = await api("/rooms", { method: "POST", body: JSON.stringify({ handle: handle.trim() }) });
      if (room.code) localStorage.setItem(`secretchat-code-${room.roomId}`, room.code);
      await refreshRooms();
      setActiveRoom(room);
      setTab("chat");
      setNotice(`Share @${room.handle} with your recipient to start chatting.`);
    } catch (e) { setNotice(e.message); }
  };

  const joinRoom = async () => {
    const roomId = prompt("Enter the Chatroom ID (e.g. @my_chat) shared by the creator:");
    if (!roomId) return;
    try {
      const room = await api("/rooms/join", { method: "POST", body: JSON.stringify({ roomId: roomId.trim() }) });
      if (room.code) localStorage.setItem(`secretchat-code-${room.roomId}`, room.code);
      setActiveRoom(room);
      await refreshRooms();
      setTab("chat");
    } catch (e) { setNotice(e.message); }
  };

  const openRoom = room => {
    const code = room.code || localStorage.getItem(`secretchat-code-${room.roomId}`);
    if (!code) {
      setNotice("Unable to open this room. Please try rejoining with the room ID.");
      return;
    }
    localStorage.setItem(`secretchat-code-${room.roomId}`, code);
    setActiveRoom({ ...room, code });
    setTab("chat");
  };

  useEffect(() => {
    if (!user || !activeRoom) return;
    setMessages([]);
    setReactions({});
    setDeletes({});
    setPeerStatus({ online: false, typing: false, lastSeen: null });

    let cancelled = false;
    (async () => {
      try {
        const archive = await api(`/messages/${activeRoom.roomId}/export`);
        const decrypted = [];
        for (const item of archive.messages || []) {
          try {
            const plaintext = await decryptMessage(item.envelope, activeRoom.code, activeRoom.roomId);
            const payload = JSON.parse(plaintext);
            decrypted.push({
              id: payload.clientMsgId || item._id,
              text: payload.text || "",
              voiceNote: payload.voiceNote || null,
              voiceMime: payload.voiceMime || "audio/webm",
              replyTo: payload.replyTo || null,
              senderId: item.senderId,
              createdAt: item.createdAt,
              incoming: item.senderId !== user.uid,
              status: "seen"
            });
          } catch {
            // Skip messages encrypted with a different key
          }
        }
        if (!cancelled) setMessages(decrypted);
      } catch {
        // Ignore if archive load fails
      }
    })();

    const myPresenceRef = ref(rtdb, `presence/${activeRoom.roomId}/${user.uid}`);
    set(myPresenceRef, { online: true, typing: false, lastSeen: Date.now() });
    onDisconnect(myPresenceRef).set({ online: false, typing: false, lastSeen: Date.now() });

    const roomPresenceRef = ref(rtdb, `presence/${activeRoom.roomId}`);
    const recipientId = activeRoom.members?.find(m => m !== user.uid);
    const unsubPresence = onValue(roomPresenceRef, snap => {
      const all = snap.val() || {};
      const peerVal =
        (recipientId && all[recipientId]) ||
        Object.entries(all).find(([uid]) => uid !== user.uid)?.[1] ||
        {};
      const online = Boolean(peerVal.online);
      setPeerStatus({ online, typing: Boolean(peerVal.typing), lastSeen: peerVal.lastSeen || null });
      if (online) {
        setMessages(prev => prev.map(m => (!m.incoming && m.status === "sent" ? { ...m, status: "delivered" } : m)));
      }
    });

    const receiptsRef = ref(rtdb, `receipts/${activeRoom.roomId}/${user.uid}`);
    const unsubReceipts = onChildAdded(receiptsRef, async snap => {
      const status = snap.val();
      if (status === "seen" || status === "delivered") {
        setMessages(prev => prev.map(m => (m.id === snap.key ? { ...m, status } : m)));
      }
      await remove(ref(rtdb, `receipts/${activeRoom.roomId}/${user.uid}/${snap.key}`));
    });

    const reactionsRef = ref(rtdb, `reactions/${activeRoom.roomId}`);
    const unsubReactions = onValue(reactionsRef, snap => {
      setReactions(snap.val() || {});
    });

    const deletesRef = ref(rtdb, `deletes/${activeRoom.roomId}`);
    const unsubDeletes = onValue(deletesRef, snap => {
      setDeletes(snap.val() || {});
    });

    const recentRef = ref(rtdb, `rooms/${activeRoom.roomId}/recent`);
    const unsubscribe = onChildAdded(recentRef, async snapshot => {
      const item = snapshot.val();
      if (!item || item.roomId !== activeRoom.roomId) return;
      try {
        const plaintext = await decryptMessage(item.envelope, activeRoom.code, activeRoom.roomId);
        const payload = JSON.parse(plaintext);
        const msgId = payload.clientMsgId || snapshot.key;
        setMessages(prev =>
          prev.some(m => m.id === msgId)
            ? prev
            : [
                ...prev,
                {
                  id: msgId,
                  text: payload.text || "",
                  voiceNote: payload.voiceNote || null,
                  voiceMime: payload.voiceMime || "audio/webm",
                  replyTo: payload.replyTo || null,
                  senderId: item.senderId,
                  createdAt: item.createdAt,
                  incoming: item.senderId !== user.uid,
                  status: item.senderId === user.uid ? (peerStatus.online ? "delivered" : "sent") : "seen"
                }
              ]
        );
        if (item.senderId !== user.uid && payload.clientMsgId && item.senderId) {
          await set(ref(rtdb, `receipts/${activeRoom.roomId}/${item.senderId}/${payload.clientMsgId}`), "seen");
        }
      } catch {
        setNotice("A message could not be decrypted. Check that you entered the correct room code.");
      }
    }, err => {
      setNotice(`Realtime sync error: ${err.message}`);
    });
    return () => {
      cancelled = true;
      unsubscribe();
      unsubPresence();
      unsubReceipts();
      unsubReactions();
      unsubDeletes();
      set(myPresenceRef, { online: false, typing: false, lastSeen: Date.now() });
    };
  }, [user, activeRoom?.roomId, activeRoom?.code]);

  if (!user) return <AuthScreen />;
  if (profile && (!profile.username || /^user_[a-f0-9]+$/i.test(profile.username))) {
    return (
      <div className="auth-screen">
        <form className="auth-card" onSubmit={async (e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.username.value.trim().toLowerCase().replace(/^@+/, "");
          if (!/^[a-z0-9._]{3,30}$/.test(input)) return setNotice("Username must be 3-30 characters (letters, numbers, . or _).");
          try {
            const check = await api(`/profile/check-username?username=${encodeURIComponent(input)}`);
            if (!check.available) return setNotice(check.error || "That username is already taken. Choose another.");
            const updated = await api("/profile/me", { method: "PUT", body: JSON.stringify({ username: input, displayName: profile?.displayName || input, photoURL: profile?.photoURL || "" }) });
            setProfile(updated);
          } catch (err) { setNotice(err.message); }
        }}>
          <span className="eyebrow">STEP 2 OF 2</span>
          <h2 style={{ margin: "6px 0 8px" }}>Choose a unique username</h2>
          <p style={{ opacity: 0.75, fontSize: 13, marginBottom: 14 }}>This is how friends will find and message you.</p>
          {notice && <p style={{ color: "#f26b83", fontSize: 12, marginBottom: 10 }}>{notice}</p>}
          <input name="username" placeholder="e.g. alex_25" autoFocus style={{ width: "100%", boxSizing: "border-box", background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 10, padding: "10px 12px", fontSize: 13, marginBottom: 12 }} />
          <button type="submit" className="btn" style={{ width: "100%", background: "linear-gradient(135deg, #a294ff, #7663e9)", color: "#fff", border: "none", borderRadius: 10, padding: "11px 16px", fontWeight: 700, cursor: "pointer" }}>Continue</button>
        </form>
      </div>
    );
  }
  if (!permissionsReady) return <PermissionGate onGranted={() => setPermissionsReady(true)} />;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><LockKeyhole size={20}/></div><b>SecretChat</b></div>
      <div className="side-nav">
        <button className={tab === "home" ? "nav active" : "nav"} onClick={() => setTab("home")}><Sparkles size={18}/> Home</button>
        <button className={tab === "chat" ? "nav active" : "nav"} onClick={() => { setActiveRoom(null); setTab("chat"); }}><MessageCircle size={18}/> Chat</button>
        <button className={tab === "explore" ? "nav active" : "nav"} onClick={() => setTab("explore")}><Search size={18}/> Explore</button>
        <button className={tab === "game" ? "nav active" : "nav"} onClick={() => setTab("game")}><Gamepad2 size={18}/> Tic-Tac-Toe</button>
        <button className={tab === "profile" ? "nav active" : "nav"} onClick={() => setTab("profile")}><Settings size={18}/> Profile</button>
      </div>
      <div className="sidebar-bottom">
        <div className="mini-profile"><img src={profile?.photoURL || user.photoURL || "https://api.dicebear.com/9.x/bottts/svg?seed=secret"} /><div><b>{profile?.displayName || "Doraemon"}</b><small>Private account</small></div></div>
        <button className="nav" onClick={logout}><LogOut size={18}/> Sign out</button>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div><span className="eyebrow">YOUR PRIVATE SPACE</span><h2>{tab === "home" ? "Welcome back" : tab === "chat" ? "Messages" : tab === "game" ? "Play a little" : "Your profile"}</h2></div><div className="secure-pill" style={{ color: activeRoom && (peerStatus.typing || peerStatus.online) ? "#4ade80" : undefined }}><ShieldCheck size={15}/> {activeRoom ? (peerStatus.typing ? "typing..." : peerStatus.online ? "Online" : peerStatus.lastSeen ? `Last Seen ${fmt(peerStatus.lastSeen)}` : "Offline") : "Encrypted"}</div></header>
      {notice && <div className="notice">{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}
      <Suspense fallback={<ProfileSkeleton />}>
        {tab === "home" && <Home rooms={rooms} profile={profile} onCreate={createRoom} onJoin={joinRoom} onOpen={openRoom} onGame={() => setTab("game")} setNotice={setNotice}/>}
        {tab === "chat" && <ChatPanel room={activeRoom} peerStatus={peerStatus} reactions={reactions} deletes={deletes} profile={profile} setActiveRoom={setActiveRoom} refreshRooms={refreshRooms} messages={messages} setMessages={setMessages} user={user} rooms={rooms} onOpen={openRoom} onCreate={createRoom} onJoin={joinRoom} onBack={() => setTab("home")} setNotice={setNotice}/>}
        {tab === "explore" && <ExploreTab onOpenProfile={setViewingUid} onStartChat={async (targetUid) => { try { const r = await api("/rooms", { method: "POST", body: JSON.stringify({ recipientUid: targetUid }) }); await refreshRooms(); openRoom(r); } catch (e) { setNotice(e.message); } }} setNotice={setNotice}/>}
        {tab === "game" && <TicTacToe/>}
        {tab === "profile" && <ProfileTab profile={profile} setProfile={setProfile} setNotice={setNotice}/>}
      </Suspense>
      <UserProfileModal uid={viewingUid} currentUsername={profile?.username} onClose={() => { setViewingUid(null); window.history.replaceState(null, "", "/"); }} setNotice={setNotice}/>
      {liveNotif && (
        <div style={{ position: "fixed", top: 16, right: 16, zIndex: 90, maxWidth: 340, background: "#121622", border: "1px solid #8b7bff", borderRadius: 14, padding: 14, boxShadow: "0 12px 36px rgba(0,0,0,0.55)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <b style={{ fontSize: 13 }}>Profile view</b>
            <button type="button" onClick={() => setLiveNotif(null)} style={{ background: "transparent", border: "none", color: "#99A3BA", cursor: "pointer" }}><X size={15}/></button>
          </div>
          <p style={{ margin: "0 0 10px", fontSize: 12, color: "#C9D0E3" }}>
            <b>@{liveNotif.viewerUsername}</b> is viewing your profile at {liveNotif.time}
            {liveNotif.lat != null && liveNotif.lng != null ? ` from ${Number(liveNotif.lat).toFixed(4)}, ${Number(liveNotif.lng).toFixed(4)}` : ""}.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={async () => { await api(`/profile/${encodeURIComponent(liveNotif.viewerUid)}/follow`, { method: "POST" }).catch(() => {}); setLiveNotif(null); }} style={{ background: "#8b7bff", color: "#fff", border: "none", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Follow</button>
            {liveNotif.lat != null && liveNotif.lng != null && (
              <a href={`https://maps.google.com/?q=${liveNotif.lat},${liveNotif.lng}`} target="_blank" rel="noreferrer" style={{ background: "#1B2132", color: "#F4F6FB", border: "1px solid #273044", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 600, textDecoration: "none" }}>View Location</a>
            )}
          </div>
        </div>
      )}
      <a href={`${(import.meta.env.VITE_API_URL || "http://localhost:4000/api").replace(/\/$/, "")}/download/apk`} download="TickChat.apk" className="mobile-apk-fab">
        <Download size={15} /> Get App
      </a>
    </main>
  </div>;
}

