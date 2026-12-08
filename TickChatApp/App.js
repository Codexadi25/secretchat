import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal,
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { makeRedirectUri } from 'expo-auth-session';
import { GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signOut } from 'firebase/auth';
import {
  child, onChildAdded, onDisconnect, onValue, ref, remove, set, update
} from 'firebase/database';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Audio, Video } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { auth, rtdb, firebaseConfigErrors } from './src/firebase';
import { api } from './src/api';
import { encryptMessage, decryptMessage } from './src/crypto';
import { C, cartoons } from './src/theme';
import { fromByteArray } from 'base64-js';

WebBrowser.maybeCompleteAuthSession();

const fmtTime = value => {
  try { return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
};
const initials = value => (value || 'T').trim().slice(0, 1).toUpperCase();
const dataUrlFromAsset = asset => asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : null;

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [tab, setTab] = useState('home');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState(null);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async user => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const [p, r] = await Promise.all([api('/profile/me'), api('/rooms')]);
          setProfile(p);
          setRooms(r);
        } catch (e) { setNotice(e.message); }
      } else {
        setProfile(null); setRooms([]); setActiveRoom(null);
      }
    });
  }, []);

  const refreshRooms = useCallback(async () => {
    const result = await api('/rooms');
    setRooms(result);
    return result;
  }, []);

  const createRoom = useCallback(async handle => {
    setBusy(true);
    try {
      const room = await api('/rooms', { method: 'POST', body: JSON.stringify({ handle: handle.trim() }) });
      await refreshRooms();
      setActiveRoom(room); setTab('room');
      Alert.alert('Private room created', `Chatroom ID: @${room.handle}\n\nShare this ID with the person you want to chat with. Your 36-character encryption code is available in Chat settings.`);
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }, [refreshRooms]);

  const joinRoom = useCallback(async roomId => {
    setBusy(true);
    try {
      const room = await api('/rooms/join', { method: 'POST', body: JSON.stringify({ roomId: roomId.trim() }) });
      await refreshRooms(); setActiveRoom(room); setTab('room');
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }, [refreshRooms]);

  const openRoom = room => {
    if (!room.code) return setNotice('The server did not return this room encryption code. Rejoin the room using its Chatroom ID.');
    setActiveRoom(room); setTab('room');
  };

  const logout = async () => {
    try { await signOut(auth); setActiveRoom(null); setTab('home'); }
    catch (e) { setNotice(e.message); }
  };

  if (firebaseConfigErrors.length) return <ConfigHelp missing={firebaseConfigErrors} />;
  if (!authReady) return <Splash />;
  if (!firebaseUser) return <AuthScreen />;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ExpoStatusBar style="light" backgroundColor={C.bg} />
      <View style={styles.topHeader}>
        <View style={styles.brandRow}>
          <LinearGradient colors={['#A493FF', '#6855D9']} style={styles.brandIcon}><Ionicons name="lock-closed" size={18} color={C.white}/></LinearGradient>
          <View><Text style={styles.brand}>TickChat</Text><Text style={styles.eyebrow}>PRIVATE BY DESIGN</Text></View>
        </View>
        <View style={styles.encryptedPill}><View style={styles.dot}/><Text style={styles.pillText}>Encrypted</Text></View>
      </View>
      {notice ? <Pressable onPress={() => setNotice('')} style={styles.notice}><Text style={styles.noticeText}>{notice}</Text><Ionicons name="close" color={C.text} size={17}/></Pressable> : null}
      <View style={styles.content}>
        {tab === 'home' && <HomeScreen profile={profile} rooms={rooms} onCreate={() => setPrompt({ title: 'Create private chat', placeholder: 'Custom ID (optional)', confirm: 'Create', onSubmit: createRoom })} onJoin={() => setPrompt({ title: 'Join a chat', placeholder: 'Enter @chatroom_id', confirm: 'Join', onSubmit: joinRoom })} onOpen={openRoom} onGame={() => setTab('game')} setNotice={setNotice}/>}
        {tab === 'chat' && <ChatListScreen rooms={rooms} profile={profile} onOpen={openRoom} onCreate={() => setPrompt({ title: 'Create private chat', placeholder: 'Custom ID (optional)', confirm: 'Create', onSubmit: createRoom })} onJoin={() => setPrompt({ title: 'Join a chat', placeholder: 'Enter @chatroom_id', confirm: 'Join', onSubmit: joinRoom })} setNotice={setNotice}/>}
        {tab === 'room' && activeRoom && <ChatRoomScreen room={activeRoom} user={firebaseUser} profile={profile} onBack={() => { setTab('chat'); refreshRooms().catch(() => {}); }} setNotice={setNotice} onRoomUpdated={room => setActiveRoom(room)}/>}
        {tab === 'game' && <GameScreen/>}
        {tab === 'profile' && <ProfileScreen profile={profile} setProfile={setProfile} setNotice={setNotice} onLogout={logout}/>}
      </View>
      <View style={styles.bottomNav}>
        <NavButton icon="sparkles" label="Home" active={tab === 'home'} onPress={() => setTab('home')}/>
        <NavButton icon="chatbubble-ellipses" label="Chat" active={tab === 'chat' || tab === 'room'} onPress={() => setTab('chat')}/>
        <NavButton icon="game-controller" label="Game" active={tab === 'game'} onPress={() => setTab('game')}/>
        <NavButton icon="person-circle" label="Profile" active={tab === 'profile'} onPress={() => setTab('profile')}/>
      </View>
      <TextPrompt visible={!!prompt} config={prompt} busy={busy} onClose={() => setPrompt(null)} onSubmit={value => { const fn = prompt?.onSubmit; setPrompt(null); fn?.(value); }}/>
    </SafeAreaView>
  );
}

function Splash() {
  return <SafeAreaView style={[styles.safe, styles.center]}><ActivityIndicator color={C.purple} size="large"/><Text style={styles.muted}>Preparing your private space…</Text></SafeAreaView>;
}

function ConfigHelp({ missing }) {
  return <SafeAreaView style={[styles.safe, { padding: 24, justifyContent: 'center' }]}>
    <View style={styles.brandIcon}><Ionicons name="warning" color={C.purple} size={24}/></View>
    <Text style={styles.title}>Firebase configuration needed</Text>
    <Text style={styles.body}>TickChat cannot start Firebase because these Expo environment variables are missing or still contain placeholders:</Text>
    {missing.map(item => <Text key={item} style={styles.mono}>• EXPO_PUBLIC_FIREBASE_{item.replace(/[A-Z]/g, m => `_${m}`).toUpperCase()}</Text>)}
    <Text style={styles.body}>Copy .env.example to .env, paste the Web App config from Firebase Console → Project settings → General, then restart Expo with npx expo start -c.</Text>
    <Text style={styles.caption}>Use the Firebase Web API key. Never put your Firebase Admin service-account private key in this app.</Text>
  </SafeAreaView>;
}

function AuthScreen() {
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [loading, setLoading] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    redirectUri: makeRedirectUri({ scheme: 'tickchat', path: 'oauthredirect' }),
    scopes: ['openid', 'profile', 'email']
  });
  useEffect(() => {
    if (response?.type === 'success') {
      const idToken = response.authentication?.idToken || response.params?.id_token;
      if (!idToken) { setError('Google did not return an ID token. Check your OAuth client IDs.'); return; }
      const credential = GoogleAuthProvider.credential(idToken);
      setLoading(true);
      signInWithCredential(auth, credential).catch(e => setError(e.message)).finally(() => setLoading(false));
    } else if (response?.type === 'error') setError(response.error?.message || 'Google sign-in failed.');
  }, [response]);
  return <SafeAreaView style={[styles.safe, styles.authWrap]}>
    <View style={styles.authCard}>
      <LinearGradient colors={['#A493FF', '#6855D9']} style={[styles.brandIcon, { width: 58, height: 58, borderRadius: 20 }]}><Ionicons name="lock-closed" size={27} color={C.white}/></LinearGradient>
      <Text style={styles.eyebrow}>A LITTLE SPACE FOR TWO</Text>
      <Text style={styles.authTitle}>Keep it <Text style={{ color: C.purple }}>between you.</Text></Text>
      <Text style={[styles.body, { textAlign: 'center', marginBottom: 20 }]}>Private conversations, encrypted before they leave your device.</Text>
      <Pressable onPress={() => setAgree(v => !v)} style={styles.consentRow}><View style={[styles.checkbox, agree && styles.checkboxOn]}>{agree ? <Ionicons name="checkmark" size={14} color={C.bg}/> : null}</View><Text style={styles.caption}>I agree to the login policy. Camera, microphone and location will only be requested when I choose to use those features.</Text></Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <Button title={loading ? 'Signing in…' : 'Continue with Google'} icon="logo-google" disabled={!agree || !request || loading} onPress={() => promptAsync()}/>
      <Text style={[styles.caption, { textAlign: 'center', marginTop: 16 }]}>Your Google email and real name are not used as your public display name.</Text>
      <Text style={[styles.caption, { textAlign: 'center', marginTop: 8 }]}>Google sign-in requires Android and Web OAuth client IDs in .env.</Text>
    </View>
  </SafeAreaView>;
}

function TextPrompt({ visible, config, busy, onClose, onSubmit }) {
  const [value, setValue] = useState('');
  useEffect(() => { if (visible) setValue(''); }, [visible]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.modalShade}><View style={styles.dialog}><Text style={styles.sectionTitle}>{config?.title}</Text><TextInput autoFocus value={value} onChangeText={setValue} placeholder={config?.placeholder} placeholderTextColor={C.dim} style={styles.input}/><View style={styles.row}><Button title="Cancel" variant="secondary" onPress={onClose}/><Button title={busy ? 'Please wait…' : config?.confirm || 'Continue'} disabled={busy} onPress={() => onSubmit(value)}/></View></View></View>
  </Modal>;
}

function Button({ title, onPress, icon, variant = 'primary', disabled = false, small = false }) {
  const colors = variant === 'primary' ? ['#A294FF', '#7663E9'] : variant === 'ghost' ? ['transparent', 'transparent'] : ['#252B3D', '#1B2334'];
  return <Pressable onPress={onPress} disabled={disabled} style={disabled ? { opacity: 0.45 } : null}>
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.button, variant === 'secondary' && styles.buttonSecondary, variant === 'ghost' && styles.buttonGhost, small && { paddingVertical: 8, paddingHorizontal: 11 }]}>
      {icon ? <Ionicons name={icon} size={16} color={variant === 'primary' ? C.white : C.text}/> : null}<Text style={[styles.buttonText, variant !== 'primary' && { color: C.text }, small && { fontSize: 12 }]}>{title}</Text>
    </LinearGradient>
  </Pressable>;
}
function IconButton({ name, onPress, color = C.muted, size = 20 }) {
  return <Pressable onPress={onPress} hitSlop={8} style={styles.iconButton}><Ionicons name={name} size={size} color={color}/></Pressable>;
}
function NavButton({ icon, label, active, onPress }) {
  return <Pressable onPress={onPress} style={styles.navItem}><Ionicons name={icon} size={21} color={active ? C.purple : C.dim}/><Text style={[styles.navLabel, active && { color: C.purple }]}>{label}</Text>{active ? <View style={styles.navIndicator}/> : null}</Pressable>;
}
function SectionHeader({ eyebrow, title, right }) {
  return <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 12 }]}><View><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.sectionTitle}>{title}</Text></View>{right}</View>;
}
function Avatar({ name, uri, size = 48 }) {
  return uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.panel2 }}/> : <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}><Text style={{ color: C.purple, fontWeight: '800', fontSize: size * .38 }}>{initials(name)}</Text></View>;
}

function HomeScreen({ profile, rooms, onCreate, onJoin, onOpen, onGame, setNotice }) {
  const [stories, setStories] = useState([]);
  const [story, setStory] = useState(null);
  const [showCreator, setShowCreator] = useState(false);
  const load = useCallback(async () => { try { setStories(await api('/social/stories')); } catch {} }, []);
  useEffect(() => { load(); }, [load]);
  return <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
    <LinearGradient colors={['#171B2C', '#201C39', '#312653']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.hero}>
      <View style={styles.heroOrb}><Ionicons name="lock-closed" size={35} color={C.purple}/></View>
      <Text style={styles.eyebrow}>A LITTLE SPACE FOR TWO</Text>
      <Text style={styles.heroTitle}>Keep it{'\n'}<Text style={{ color: C.purple, fontStyle: 'italic' }}>between you.</Text></Text>
      <Text style={styles.body}>Private conversations, encrypted before they leave your device.</Text>
      <View style={[styles.row, { marginTop: 18, flexWrap: 'wrap' }]}><Button title="Create private chat" icon="add" onPress={onCreate}/><Button title="Join a chat" variant="secondary" onPress={onJoin}/></View>
    </LinearGradient>
    <View style={styles.panel}>
      <View style={styles.rowBetween}><Text style={styles.sectionTitle}>Stories</Text><Pressable onPress={() => setShowCreator(true)}><Text style={styles.link}>+ Add story</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 14 }}>
        <Pressable onPress={() => setShowCreator(true)} style={styles.storyItem}><View style={[styles.storyRing, styles.addStory]}><Ionicons name="add" size={25} color={C.purple}/></View><Text style={styles.caption}>Your story</Text></Pressable>
        {stories.map(s => <Pressable key={s._id} onPress={() => setStory(s)} style={styles.storyItem}><View style={styles.storyRing}><Avatar size={52} name={s.author?.displayName} uri={s.author?.photoURL || (s.mediaType === 'image' ? s.mediaUrl : '')}/></View><Text numberOfLines={1} style={styles.caption}>{s.author?.displayName || 'Story'}</Text></Pressable>)}
      </ScrollView>
    </View>
    <View style={styles.panel}>
      <SectionHeader eyebrow="YOUR CONNECTIONS" title="Recent chats" right={<Text style={styles.count}>{rooms.length}</Text>}/>
      {rooms.length ? rooms.slice(0, 6).map((room, index) => <RoomRow key={room.roomId} room={room} index={index} onPress={() => onOpen(room)}/>) : <EmptyState icon="chatbubble-ellipses-outline" title="No recent messages yet." subtitle="Create a room and invite someone you trust."/>}
      {rooms.length > 6 ? <Text style={styles.caption}>Open Chat to see all rooms.</Text> : null}
    </View>
    <Pressable style={styles.gameBanner} onPress={onGame}><View style={{ flex: 1 }}><Text style={styles.eyebrow}>TAKE A BREAK</Text><Text style={styles.sectionTitle}>A quick game?</Text><Text style={styles.caption}>Challenge yourself to Tic-Tac-Toe.</Text></View><Ionicons name="game-controller" size={38} color={C.purple}/></Pressable>
    <StoryCreatorModal visible={showCreator} onClose={() => setShowCreator(false)} onPublished={() => { setShowCreator(false); load(); setNotice('Story published. It expires after 24 hours.'); }} setNotice={setNotice}/>
    <StoryViewerModal story={story} onClose={() => setStory(null)} setNotice={setNotice}/>
  </ScrollView>;
}

function RoomRow({ room, index, onPress }) {
  return <Pressable onPress={onPress} style={styles.roomRow}><Avatar name={cartoons[index % cartoons.length]} size={44}/><View style={{ flex: 1 }}><Text style={styles.roomName}>@{room.handle || room.roomId?.slice(0, 9)}</Text><Text style={styles.caption}>Private room · {room.members?.length || 1}/2 members</Text></View>{room.messageCount > 0 ? <Text style={styles.count}>{room.messageCount}</Text> : <Ionicons name="chevron-forward" color={C.dim} size={18}/>}</Pressable>;
}
function EmptyState({ icon, title, subtitle }) {
  return <View style={styles.empty}><Ionicons name={icon} size={30} color={C.dim}/><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.caption}>{subtitle}</Text></View>;
}

function ChatListScreen({ rooms, profile, onOpen, onCreate, onJoin, setNotice }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const search = async () => {
    if (!query.trim()) { setResults([]); return; }
    setSearching(true);
    try { setResults(await api(`/profile/search?q=${encodeURIComponent(query.trim())}`)); }
    catch (e) { setNotice(e.message); }
    finally { setSearching(false); }
  };
  const startChat = async target => {
    try { const room = await api('/rooms', { method: 'POST', body: JSON.stringify({ recipientUid: target.uid }) }); onOpen(room); }
    catch (e) { setNotice(e.message); }
  };
  return <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
    <SectionHeader eyebrow="YOUR PRIVATE SPACE" title="Messages" right={<Text style={styles.count}>{rooms.length}</Text>}/>
    <View style={styles.searchRow}><Ionicons name="search" size={18} color={C.dim}/><TextInput value={query} onChangeText={setQuery} placeholder="Search @username or name" placeholderTextColor={C.dim} style={styles.searchInput} onSubmitEditing={search}/><Pressable onPress={search}><Text style={styles.link}>{searching ? '…' : 'Search'}</Text></Pressable></View>
    {results.map(u => <Pressable key={u.uid} onPress={() => startChat(u)} style={styles.roomRow}><Avatar name={u.displayName} uri={u.photoURL}/><View style={{ flex: 1 }}><Text style={styles.roomName}>{u.displayName}</Text><Text style={styles.caption}>@{u.username}</Text></View><Text style={styles.link}>Chat</Text></Pressable>)}
    <View style={[styles.row, { marginVertical: 16 }]}><Button title="Create room" icon="add" onPress={onCreate}/><Button title="Join room" variant="secondary" onPress={onJoin}/></View>
    {rooms.length ? rooms.map((room, i) => <RoomRow key={room.roomId} room={room} index={i} onPress={() => onOpen(room)}/>) : <EmptyState icon="lock-closed-outline" title="No chat rooms yet." subtitle="Create a room or join one using a Chatroom ID."/>}
  </ScrollView>;
}

function ChatRoomScreen({ room, user, profile, onBack, setNotice, onRoomUpdated }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [peer, setPeer] = useState({ online: false, typing: false, lastSeen: null });
  const [reactions, setReactions] = useState({});
  const [deletes, setDeletes] = useState({});
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const [settings, setSettings] = useState(false);
  const [newHandle, setNewHandle] = useState(room.handle || '');
  const [recording, setRecording] = useState(null);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [playing, setPlaying] = useState(null);
  const [transcripts, setTranscripts] = useState({});
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const recipientId = room.members?.find(m => m !== user.uid);
  const actorName = profile?.displayName || profile?.username || 'User';

  useEffect(() => {
    setMessages([]); setReactions({}); setDeletes({});
    let cancelled = false;
    (async () => {
      try {
        const archive = await api(`/messages/${room.roomId}/export`);
        const restored = [];
        for (const item of archive.messages || []) {
          try {
            const payload = JSON.parse(decryptMessage(item.envelope, room.code, room.roomId));
            restored.push({ id: payload.clientMsgId || item.messageId || item._id, ...payload, senderId: item.senderId, createdAt: item.createdAt, incoming: item.senderId !== user.uid, status: 'seen' });
          } catch {}
        }
        if (!cancelled) setMessages(restored);
      } catch (e) { if (!cancelled) setNotice(`Archive could not be loaded: ${e.message}`); }
    })();
    const myPresence = ref(rtdb, `presence/${room.roomId}/${user.uid}`);
    set(myPresence, { online: true, typing: false, lastSeen: Date.now() });
    onDisconnect(myPresence).set({ online: false, typing: false, lastSeen: Date.now() });
    const unsubPresence = onValue(ref(rtdb, `presence/${room.roomId}`), snap => {
      const all = snap.val() || {};
      const other = (recipientId && all[recipientId]) || Object.entries(all).find(([uid]) => uid !== user.uid)?.[1] || {};
      setPeer({ online: !!other.online, typing: !!other.typing, lastSeen: other.lastSeen || null });
      if (other.online) setMessages(prev => prev.map(m => !m.incoming && m.status === 'sent' ? { ...m, status: 'delivered' } : m));
    });
    const unsubReceipts = onChildAdded(ref(rtdb, `receipts/${room.roomId}/${user.uid}`), async snap => {
      const status = snap.val();
      if (status === 'seen' || status === 'delivered') setMessages(prev => prev.map(m => m.id === snap.key ? { ...m, status } : m));
      await remove(ref(rtdb, `receipts/${room.roomId}/${user.uid}/${snap.key}`));
    });
    const unsubReactions = onValue(ref(rtdb, `reactions/${room.roomId}`), snap => setReactions(snap.val() || {}));
    const unsubDeletes = onValue(ref(rtdb, `deletes/${room.roomId}`), snap => setDeletes(snap.val() || {}));
    const unsubRecent = onChildAdded(ref(rtdb, `rooms/${room.roomId}/recent`), async snap => {
      const item = snap.val();
      if (!item || item.roomId !== room.roomId) return;
      try {
        const payload = JSON.parse(decryptMessage(item.envelope, room.code, room.roomId));
        const id = payload.clientMsgId || snap.key;
        setMessages(prev => prev.some(m => m.id === id) ? prev : [...prev, { id, ...payload, senderId: item.senderId, createdAt: item.createdAt, incoming: item.senderId !== user.uid, status: item.senderId === user.uid ? 'sent' : 'seen' }]);
        if (item.senderId !== user.uid && payload.clientMsgId) await set(ref(rtdb, `receipts/${room.roomId}/${item.senderId}/${payload.clientMsgId}`), 'seen');
      } catch { setNotice('A message could not be decrypted. Check the room code.'); }
    }, error => setNotice(`Realtime sync error: ${error.message}`));
    return () => {
      cancelled = true; unsubRecent(); unsubPresence(); unsubReceipts(); unsubReactions(); unsubDeletes();
      clearTimeout(typingTimer.current);
      set(myPresence, { online: false, typing: false, lastSeen: Date.now() });
    };
  }, [room.roomId, room.code, user.uid]);

  const sendPayload = async payload => {
    if (!recipientId) { setNotice('This room has one member. Ask your recipient to join before sending messages.'); return; }
    setSending(true);
    const createdAt = new Date().toISOString();
    const clientMsgId = `${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const body = { clientMsgId, text: payload.text || '', replyTo: payload.replyTo || null, voiceNote: payload.voiceNote || null, voiceMime: payload.voiceMime || 'audio/mp4', imageData: payload.imageData || null, imageMime: payload.imageMime || null, location: payload.location || null };
    try {
      const envelope = encryptMessage(JSON.stringify(body), room.code, room.roomId);
      await api('/messages/archive', { method: 'POST', body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      await api('/messages/deliver', { method: 'POST', body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      setMessages(prev => prev.some(m => m.id === clientMsgId) ? prev : [...prev, { id: clientMsgId, ...body, senderId: user.uid, createdAt, incoming: false, status: peer.online ? 'delivered' : 'sent' }]);
      setDraft(''); setReplyTo(null);
    } catch (e) { setNotice(e.message); }
    finally { setSending(false); }
  };

  const updateTyping = value => {
    update(ref(rtdb, `presence/${room.roomId}/${user.uid}`), { typing: value, lastSeen: Date.now() }).catch(() => {});
    clearTimeout(typingTimer.current);
    if (value) typingTimer.current = setTimeout(() => update(ref(rtdb, `presence/${room.roomId}/${user.uid}`), { typing: false, lastSeen: Date.now() }).catch(() => {}), 1800);
  };

  const sendImage = async fromCamera => {
    try {
      setMediaBusy(true);
      const permission = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return setNotice(`${fromCamera ? 'Camera' : 'Photo library'} permission was not granted.`);
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.55, allowsEditing: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.55, allowsEditing: true });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const data = dataUrlFromAsset(asset);
      if (!data || data.length > 3_700_000) return setNotice('This image is too large for the current server 5 MB JSON limit. Choose a smaller image.');
      await sendPayload({ text: '📷 Photo', imageData: data, imageMime: asset.mimeType || 'image/jpeg' });
    } catch (e) { setNotice(e.message); }
    finally { setMediaBusy(false); }
  };

  const shareLocation = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') return setNotice('Location permission was not granted.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await sendPayload({ text: '📍 Shared a location', location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude } });
    } catch (e) { setNotice(e.message); }
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) return setNotice('Microphone permission was not granted.');
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const result = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      setRecording(result.recording);
    } catch (e) { setNotice(`Could not start recording: ${e.message}`); }
  };
  const stopRecording = async () => {
    if (!recording) return;
    try {
      setRecordingBusy(true);
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI(); setRecording(null);
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || info.size > 2_800_000) return setNotice('Voice note is too large for the current API request limit. Record a shorter note.');
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
      await sendPayload({ text: '🎤 Voice note', voiceNote: `data:audio/mp4;base64,${base64}`, voiceMime: 'audio/mp4' });
    } catch (e) { setNotice(e.message); }
    finally { setRecordingBusy(false); }
  };

  const playVoice = async message => {
    try {
      if (playing) { await playing.sound.stopAsync(); await playing.sound.unloadAsync(); setPlaying(null); }
      if (playing?.id === message.id) return;
      const match = message.voiceNote.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return;
      const uri = `${FileSystem.cacheDirectory}tickchat-${message.id.replace(/[^a-z0-9]/gi, '')}.m4a`;
      await FileSystem.writeAsStringAsync(uri, match[2], { encoding: FileSystem.EncodingType.Base64 });
      const result = await Audio.Sound.createAsync({ uri });
      setPlaying({ id: message.id, sound: result.sound });
      result.sound.setOnPlaybackStatusUpdate(status => { if (status.didJustFinish) { result.sound.unloadAsync().catch(() => {}); setPlaying(null); } });
      await result.sound.playAsync();
    } catch (e) { setNotice(`Audio playback failed: ${e.message}`); }
  };

  const transcribe = async message => {
    try {
      const base64 = message.voiceNote.split(',').pop();
      const res = await api('/messages/transcribe', { method: 'POST', body: JSON.stringify({ audioBase64: base64, mimeType: message.voiceMime || 'audio/mp4' }) });
      setTranscripts(prev => ({ ...prev, [message.id]: res.transcript || '(No speech detected)' }));
    } catch (e) { setNotice(e.message); }
  };

  const exportArchive = async () => {
    try {
      const data = await api(`/messages/${room.roomId}/export`);
      const uri = `${FileSystem.cacheDirectory}tickchat-${room.roomId}.encrypted.json`;
      await FileSystem.writeAsStringAsync(uri, JSON.stringify(data, null, 2));
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Export encrypted TickChat archive' });
      else setNotice(`Archive saved at ${uri}`);
    } catch (e) { setNotice(e.message); }
  };
  const importArchive = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
      if (result.canceled) return;
      const text = await FileSystem.readAsStringAsync(result.assets[0].uri);
      const data = JSON.parse(text);
      const res = await api(`/messages/${room.roomId}/import`, { method: 'POST', body: JSON.stringify(data) });
      setNotice(`Imported ${res.imported} encrypted archive records.`);
    } catch (e) { setNotice(`Archive import failed: ${e.message}`); }
  };

  const refreshRoom = async () => {
    try { const all = await api('/rooms'); const latest = all.find(item => item.roomId === room.roomId); if (latest) onRoomUpdated(latest); setNotice('Room membership refreshed.'); }
    catch (e) { setNotice(e.message); }
  };

  const changeHandle = async () => {
    try {
      const updated = await api(`/rooms/${room.roomId}/handle`, { method: 'PATCH', body: JSON.stringify({ handle: newHandle }) });
      onRoomUpdated({ ...room, handle: updated.handle }); setNotice('Chatroom ID updated.');
    } catch (e) { setNotice(e.message); }
  };

  const messageAction = message => setActionMessage(message);
  const applyMessageAction = async label => {
    const message = actionMessage;
    setActionMessage(null);
    if (!message) return;
    if (['❤️', '👍', '😂', '😮', '😢', '🙏'].includes(label)) await set(ref(rtdb, `reactions/${room.roomId}/${message.id}/${user.uid}`), label);
    if (label === 'Reply') setReplyTo({ id: message.id, text: message.text || (message.imageData ? 'Photo' : 'Voice note') });
    if (label === 'Delete for me') setMessages(prev => prev.map(m => m.id === message.id ? { ...m, deletedForMe: true, deletedBy: actorName } : m));
    if (label === 'Delete for all') await set(ref(rtdb, `deletes/${room.roomId}/${message.id}`), { by: actorName });
  };

  const filtered = useMemo(() => messages.filter(m => !searchText || (m.text || '').toLowerCase().includes(searchText.toLowerCase())), [messages, searchText]);

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.chatHeader}>
      <IconButton name="arrow-back" onPress={onBack}/><Avatar name={room.handle || 'T'} size={40}/><View style={{ flex: 1 }}><Text style={styles.roomName}>@{room.handle || room.roomId.slice(0, 10)}</Text><Text style={[styles.caption, peer.online && { color: C.green }]}>{peer.typing ? 'typing…' : peer.online ? 'Online' : peer.lastSeen ? `Last seen ${fmtTime(peer.lastSeen)}` : 'Offline'}</Text></View><View style={styles.e2ePill}><Ionicons name="lock-closed" size={11} color={C.purple}/><Text style={styles.caption}>AES-GCM</Text></View><IconButton name="refresh" onPress={refreshRoom}/><IconButton name="search" onPress={() => setShowSearch(v => !v)}/><IconButton name="settings-outline" onPress={() => setSettings(true)}/>
    </View>
    {showSearch ? <TextInput value={searchText} onChangeText={setSearchText} placeholder="Search messages" placeholderTextColor={C.dim} style={styles.input}/> : null}
    <FlatList ref={listRef} data={filtered} keyExtractor={item => item.id} contentContainerStyle={styles.messageList} onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })} ListEmptyComponent={<EmptyState icon="lock-closed-outline" title="Your conversation starts here." subtitle="Messages are encrypted on your device."/>} renderItem={({ item }) => {
      const deletedAll = deletes[item.id]; const removed = item.deletedForMe || deletedAll;
      const emotes = Object.values(reactions[item.id] || {});
      return <Pressable onLongPress={() => !removed && messageAction(item)} delayLongPress={400} style={[styles.bubble, item.incoming ? styles.bubbleIn : styles.bubbleOut]}>
        {item.replyTo ? <View style={styles.replyQuote}><Text style={styles.caption} numberOfLines={2}>{item.replyTo.text}</Text></View> : null}
        {deletedAll ? <Text style={styles.deleted}>This message was deleted for all by {deletedAll.by}.</Text> : item.deletedForMe ? <Text style={styles.deleted}>This message was deleted for you.</Text> : <>
          {item.imageData ? <Image source={{ uri: item.imageData }} style={styles.messageImage} resizeMode="cover"/> : null}
          {item.voiceNote ? <View style={styles.row}><IconButton name="play-circle" color={C.purple} size={27} onPress={() => playVoice(item)}/><Text style={styles.messageText}>Voice note</Text><Pressable onPress={() => transcribe(item)}><Text style={styles.link}>Transcript</Text></Pressable></View> : null}
          {item.text && !item.imageData && !item.voiceNote ? <Text style={styles.messageText}>{item.text}</Text> : null}
          {item.location ? <Pressable onPress={() => Linking.openURL(`https://maps.google.com/?q=${item.location.latitude},${item.location.longitude}`)} style={styles.locationCard}><Ionicons name="location" size={18} color={C.purple}/><View><Text style={styles.messageText}>Shared location</Text><Text style={styles.caption}>{item.location.latitude.toFixed(5)}, {item.location.longitude.toFixed(5)}</Text><Text style={styles.link}>Open in Maps</Text></View></Pressable> : null}
          {transcripts[item.id] ? <Text style={styles.transcript}>{transcripts[item.id]}</Text> : null}
          {emotes.length ? <Text style={styles.reactionText}>{emotes.join(' ')}</Text> : null}
        </>}
        <Text style={styles.messageMeta}>{fmtTime(item.createdAt)} · {item.incoming ? 'Received' : item.status === 'seen' ? 'Seen ✓✓' : item.status === 'delivered' ? 'Delivered ✓✓' : 'Sent ✓'}</Text>
      </Pressable>;
    }}/>
    {peer.typing ? <Text style={[styles.caption, { paddingHorizontal: 16, paddingBottom: 5 }]}>Your contact is typing…</Text> : null}
    {replyTo ? <View style={styles.replyBar}><Text numberOfLines={1} style={styles.caption}>Replying to: {replyTo.text}</Text><IconButton name="close" onPress={() => setReplyTo(null)}/></View> : null}
    <View style={styles.composerTools}>
      <IconButton name="happy-outline" onPress={() => setEmojiOpen(v => !v)}/>
      <IconButton name="image-outline" onPress={() => sendImage(false)}/>
      <IconButton name="camera-outline" onPress={() => sendImage(true)}/>
      <IconButton name="location-outline" onPress={shareLocation}/>
      <IconButton name={recording ? 'stop-circle' : 'mic-outline'} color={recording ? C.danger : C.muted} onPress={recording ? stopRecording : startRecording}/>
      {recordingBusy || mediaBusy ? <ActivityIndicator color={C.purple}/> : null}
      {recording ? <Text style={styles.caption}>Recording… tap stop to send</Text> : null}
    </View>
    {emojiOpen ? <View style={styles.emojiTray}>{['😀','😂','🥹','😍','😎','🥳','😭','😮','🙏','❤️','👍','🔥','🎉','✨','🤝','💜','😊','🙌','🤔','😴','💯','🫶','😇','😉'].map(emoji => <Pressable key={emoji} onPress={() => setDraft(v => `${v}${emoji}`)}><Text style={{ fontSize: 23 }}>{emoji}</Text></Pressable>)}</View> : null}
    <View style={styles.composer}><TextInput value={draft} onChangeText={v => { setDraft(v); updateTyping(!!v); }} placeholder="Write a private message…" placeholderTextColor={C.dim} style={styles.composerInput} multiline maxLength={4000}/><Pressable disabled={!draft.trim() || sending} onPress={() => sendPayload({ text: draft.trim() })} style={[styles.sendButton, (!draft.trim() || sending) && { opacity: .4 }]}><Ionicons name="send" size={18} color={C.bg}/></Pressable></View>
    <Modal visible={!!actionMessage} transparent animationType="fade" onRequestClose={() => setActionMessage(null)}>
      <View style={styles.modalShade}><View style={styles.dialog}>
        <Text style={styles.sectionTitle}>Message actions</Text>
        <View style={styles.rowWrap}>{['❤️', '👍', '😂', '😮', '😢', '🙏'].map(emoji => <Pressable key={emoji} onPress={() => applyMessageAction(emoji)} style={styles.chip}><Text style={{ fontSize: 22 }}>{emoji}</Text></Pressable>)}</View>
        <Button title="Reply" variant="secondary" onPress={() => applyMessageAction('Reply')}/>
        <Button title="Delete for me" variant="secondary" onPress={() => applyMessageAction('Delete for me')}/>
        <Button title="Delete for all" variant="secondary" onPress={() => applyMessageAction('Delete for all')}/>
        <Button title="Cancel" variant="ghost" onPress={() => setActionMessage(null)}/>
      </View></View>
    </Modal>
    <Modal visible={settings} transparent animationType="slide" onRequestClose={() => setSettings(false)}>
      <View style={styles.modalShade}><ScrollView style={{ width: '100%', maxHeight: '92%' }} contentContainerStyle={styles.settingsSheet}><View style={styles.rowBetween}><Text style={styles.sectionTitle}>Chat security</Text><IconButton name="close" onPress={() => setSettings(false)}/></View><Text style={styles.eyebrow}>YOUR 36-CHARACTER CHAT CODE</Text><Text selectable style={styles.codeText}>{room.code?.match(/.{1,6}/g)?.join(' ')}</Text><Button title="Copy encryption code" icon="copy-outline" variant="secondary" onPress={() => Clipboard.setStringAsync(room.code || '')}/><Text style={[styles.caption, { marginTop: 12 }]}>Chatroom ID</Text><Text style={styles.roomName}>@{room.handle || room.roomId}</Text><Button title="Copy Chatroom ID" icon="copy-outline" variant="secondary" onPress={() => Clipboard.setStringAsync(`@${room.handle || room.roomId}`)}/><TextInput value={newHandle} onChangeText={setNewHandle} placeholder="Change Chatroom ID" placeholderTextColor={C.dim} style={styles.input}/><Button title="Save Chatroom ID" onPress={changeHandle}/><View style={styles.divider}/><View style={styles.rowBetween}><Text style={styles.body}>Encrypted archive</Text><Text style={{ color: C.green }}>On</Text></View><Text style={styles.caption}>Messages are encrypted before delivery and archive. Important: this backend currently stores the room code in MongoDB, so it is not zero-knowledge against the server/database administrator.</Text><View style={styles.row}><Button title="Export archive" icon="download-outline" variant="secondary" onPress={exportArchive}/><Button title="Import archive" icon="cloud-upload-outline" variant="secondary" onPress={importArchive}/></View><Text style={styles.caption}>One-time view is not implemented in the current web client; archive messages remain stored as encrypted records.</Text></ScrollView></View>
    </Modal>
  </KeyboardAvoidingView>;
}

function StoryCreatorModal({ visible, onClose, onPublished, setNotice }) {
  const [asset, setAsset] = useState(null);
  const [caption, setCaption] = useState('');
  const [mediaType, setMediaType] = useState('image');
  const [musicQuery, setMusicQuery] = useState('');
  const [tracks, setTracks] = useState([]);
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(15);
  const [publishing, setPublishing] = useState(false);
  const [previewSound, setPreviewSound] = useState(null);
  const [mediaData, setMediaData] = useState(null);
  useEffect(() => () => { previewSound?.unloadAsync().catch(() => {}); }, [previewSound]);
  const chooseMedia = async camera => {
    try {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return setNotice(`${camera ? 'Camera' : 'Media'} permission was not granted.`);
      const result = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], base64: true, quality: .55, videoMaxDuration: 60, allowsEditing: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], base64: true, quality: .55, videoMaxDuration: 60, allowsEditing: false });
      if (result.canceled || !result.assets?.[0]) return;
      const a = result.assets[0];
      const type = a.type === 'video' || a.mimeType?.startsWith('video/') ? 'video' : 'image';
      if (type === 'video' && a.duration && a.duration > 60_000) return setNotice('Select or trim a video that is 60 seconds or shorter.');
      let data = dataUrlFromAsset(a);
      if (!data && type === 'video') {
        const info = await FileSystem.getInfoAsync(a.uri);
        if (info.size > 3_500_000) return setNotice('This video exceeds the current 5 MB API request limit. Choose a shorter/smaller clip.');
        const b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
        data = `data:${a.mimeType || 'video/mp4'};base64,${b64}`;
      }
      if (!data || data.length > 4_000_000) return setNotice('Media is too large for the current API 5 MB JSON limit. Choose a smaller file.');
      setAsset(a); setMediaType(type); setMediaData(data);
    } catch (e) { setNotice(e.message); }
  };
  const searchMusic = async () => {
    try { setTracks(await api(`/social/music?q=${encodeURIComponent(musicQuery.trim() || 'top hits')}`)); }
    catch (e) { setNotice(e.message); }
  };
  const togglePreview = async track => {
    try {
      if (previewSound) { await previewSound.stopAsync(); await previewSound.unloadAsync(); setPreviewSound(null); }
      if (selectedTrack?.id === track.id && previewSound) return;
      setSelectedTrack(track);
      const result = await Audio.Sound.createAsync({ uri: track.previewUrl });
      setPreviewSound(result.sound); await result.sound.playAsync();
      setTimeout(() => result.sound.stopAsync().catch(() => {}), durationSec * 1000);
    } catch (e) { setNotice(e.message); }
  };
  const publish = async () => {
    if (!mediaData) return;
    setPublishing(true);
    try {
      await api('/social/stories', { method: 'POST', body: JSON.stringify({ mediaUrl: mediaData, mediaType, caption, musicTitle: selectedTrack?.title || '', musicArtist: selectedTrack?.artist || '', musicPreviewUrl: selectedTrack?.previewUrl || '', musicStartSec: startSec, musicDurationSec: durationSec }) });
      setAsset(null); setMediaData(null); setCaption(''); onPublished();
    } catch (e) { setNotice(e.message); }
    finally { setPublishing(false); }
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.modalShade}><ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
    <View style={styles.rowBetween}><Text style={styles.sectionTitle}>Create 24h story</Text><IconButton name="close" onPress={onClose}/></View>
    {!mediaData ? <><Text style={styles.caption}>Choose a photo or a video (up to 60 seconds).</Text><View style={styles.row}><Button title="Camera" icon="camera" onPress={() => chooseMedia(true)}/><Button title="Gallery" icon="images" variant="secondary" onPress={() => chooseMedia(false)}/></View></> : <>{mediaType === 'image' ? <Image source={{ uri: mediaData }} style={styles.storyPreview}/> : <Video source={{ uri: mediaData }} style={styles.storyPreview} useNativeControls resizeMode="contain"/>}<Button title="Change media" variant="secondary" onPress={() => { setMediaData(null); setAsset(null); }}/></>}
    <TextInput value={caption} onChangeText={setCaption} placeholder="Add a caption…" placeholderTextColor={C.dim} style={styles.input}/>
    <Text style={styles.eyebrow}>ADD MUSIC (OPTIONAL)</Text><View style={styles.searchRow}><TextInput value={musicQuery} onChangeText={setMusicQuery} placeholder="Search songs" placeholderTextColor={C.dim} style={styles.searchInput}/><Pressable onPress={searchMusic}><Text style={styles.link}>Search</Text></Pressable></View>
    {tracks.slice(0, 5).map(track => <Pressable key={track.id} onPress={() => togglePreview(track)} style={styles.roomRow}><View style={{ flex: 1 }}><Text style={styles.roomName}>{track.title}</Text><Text style={styles.caption}>{track.artist}</Text></View><Ionicons name={selectedTrack?.id === track.id ? 'pause-circle' : 'play-circle'} color={C.purple} size={26}/></Pressable>)}
    {selectedTrack ? <><Text style={styles.caption}>Selected: {selectedTrack.title} · clip {durationSec}s</Text><TextInput value={String(startSec)} onChangeText={v => setStartSec(Math.max(0, Number(v) || 0))} keyboardType="numeric" placeholder="Start at (seconds)" placeholderTextColor={C.dim} style={styles.input}/></> : null}
    <View style={styles.row}><Button title="15 sec" small variant={durationSec === 15 ? 'primary' : 'secondary'} onPress={() => setDurationSec(15)}/><Button title="30 sec" small variant={durationSec === 30 ? 'primary' : 'secondary'} onPress={() => setDurationSec(30)}/><Button title="60 sec" small variant={durationSec === 60 ? 'primary' : 'secondary'} onPress={() => setDurationSec(60)}/></View>
    <Button title={publishing ? 'Publishing…' : 'Publish story'} icon="send" disabled={!mediaData || publishing} onPress={publish}/>
  </ScrollView></View></Modal>;
}

function StoryViewerModal({ story, onClose, setNotice }) {
  const [views, setViews] = useState(story?.views || []);
  const [reactions, setReactions] = useState(story?.reactions || []);
  const [showViewers, setShowViewers] = useState(false);
  const [sound, setSound] = useState(null);
  useEffect(() => {
    if (!story) return;
    setViews(story.views || []); setReactions(story.reactions || []); setShowViewers(false);
    api(`/social/stories/${story._id}/view`, { method: 'POST' }).then(r => setViews(r.views || [])).catch(() => {});
    let activeSound;
    if (story.musicPreviewUrl) {
      Audio.Sound.createAsync({ uri: story.musicPreviewUrl, positionMillis: (story.musicStartSec || 0) * 1000 })
        .then(async result => { activeSound = result.sound; setSound(result.sound); await result.sound.playAsync(); })
        .catch(() => {});
    }
    return () => { activeSound?.stopAsync().catch(() => {}); activeSound?.unloadAsync().catch(() => {}); sound?.unloadAsync().catch(() => {}); };
  }, [story?._id]);
  if (!story) return null;
  const react = async emoji => {
    try { const r = await api(`/social/stories/${story._id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }); setReactions(r.reactions || []); }
    catch (e) { setNotice(e.message); }
  };
  const playMusic = async () => {
    if (!story.musicPreviewUrl) return;
    try { if (sound) { await sound.stopAsync(); await sound.unloadAsync(); setSound(null); return; } const r = await Audio.Sound.createAsync({ uri: story.musicPreviewUrl, positionMillis: (story.musicStartSec || 0) * 1000 }); setSound(r.sound); await r.sound.playAsync(); setTimeout(() => r.sound.stopAsync().catch(() => {}), (story.musicDurationSec || 15) * 1000); }
    catch (e) { setNotice(e.message); }
  };
  return <Modal visible={!!story} transparent animationType="fade" onRequestClose={onClose}><View style={styles.storyShade}><View style={styles.storyViewer}><View style={styles.rowBetween}><Text style={styles.roomName}>{story.author?.displayName || 'Story'}</Text><IconButton name="close" color={C.white} onPress={onClose}/></View>{story.mediaType === 'video' ? <Video source={{ uri: story.mediaUrl }} style={styles.storyMedia} shouldPlay isLooping resizeMode="contain" useNativeControls/> : <Image source={{ uri: story.mediaUrl }} style={styles.storyMedia} resizeMode="contain"/>}<Text style={styles.messageText}>{story.caption}</Text>{story.musicTitle ? <Pressable onPress={playMusic} style={styles.row}><Ionicons name="musical-notes" color={C.purple}/><Text style={styles.caption}>{story.musicTitle} · {story.musicArtist}</Text><Text style={styles.link}>Preview</Text></Pressable> : null}<View style={styles.rowBetween}><View style={styles.row}>{['❤️', '🔥', '😂', '😮', '👏'].map(e => <Pressable key={e} onPress={() => react(e)}><Text style={{ fontSize: 21, marginHorizontal: 3 }}>{e}</Text></Pressable>)}</View><Pressable onPress={() => setShowViewers(v => !v)}><Text style={styles.link}>{views.length} views · {reactions.length} reactions</Text></Pressable></View>{showViewers ? <View style={styles.viewerList}><Text style={styles.eyebrow}>VIEWED BY ({views.length})</Text>{views.length ? views.map((v, i) => <View key={`${v.uid}-${i}`} style={styles.rowBetween}><Text style={styles.caption}>{v.displayName}</Text><Text style={styles.caption}>@{v.username}</Text></View>) : <Text style={styles.caption}>No views yet.</Text>}{reactions.length ? <><Text style={styles.eyebrow}>REACTIONS ({reactions.length})</Text>{reactions.map((r, i) => <View key={`${r.uid}-${i}`} style={styles.rowBetween}><Text style={styles.caption}>{r.displayName}</Text><Text>{r.emoji}</Text></View>)}</> : null}</View> : null}</View></View></Modal>;
}

function ProfileScreen({ profile, setProfile, setNotice, onLogout }) {
  const [name, setName] = useState(profile?.displayName || 'Doraemon');
  const [username, setUsername] = useState(profile?.username || '');
  const [photo, setPhoto] = useState(profile?.photoURL || '');
  const [posts, setPosts] = useState([]);
  const [caption, setCaption] = useState('');
  const [postData, setPostData] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { setName(profile?.displayName || 'Doraemon'); setUsername(profile?.username || ''); setPhoto(profile?.photoURL || ''); loadPosts(); }, [profile]);
  const loadPosts = async () => { try { setPosts(await api('/social/posts')); } catch {} };
  const save = async () => {
    setSaving(true);
    try { const p = await api('/profile/me', { method: 'PUT', body: JSON.stringify({ displayName: name, username, photoURL: photo }) }); setProfile(p); setNotice('Profile updated.'); }
    catch (e) { setNotice(e.message); }
    finally { setSaving(false); }
  };
  const choosePost = async () => {
    try {
      const p = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!p.granted) return setNotice('Photo library permission was not granted.');
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: .55, allowsEditing: true });
      if (!r.canceled && r.assets?.[0]) {
        const data = dataUrlFromAsset(r.assets[0]);
        if (!data || data.length > 3_700_000) return setNotice('Image too large for the current API request limit.');
        setPostData(data);
      }
    } catch (e) { setNotice(e.message); }
  };
  const publish = async () => {
    if (!postData) return;
    try { await api('/social/posts', { method: 'POST', body: JSON.stringify({ imageUrl: postData, caption }) }); setPostData(''); setCaption(''); await loadPosts(); }
    catch (e) { setNotice(e.message); }
  };
  return <ScrollView contentContainerStyle={styles.scrollContent}>
    <View style={styles.panel}><Text style={styles.eyebrow}>YOUR IDENTITY</Text><Text style={styles.sectionTitle}>Make it yours.</Text><View style={[styles.row, { marginVertical: 14 }]}><Avatar name={name} uri={photo} size={60}/><View><Text style={styles.roomName}>{name || 'Your nickname'}</Text><Text style={styles.caption}>@{username || 'username'}</Text></View></View>
      <Text style={styles.fieldLabel}>Username (3–30 characters)</Text><TextInput value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="your_username" placeholderTextColor={C.dim} style={styles.input}/><Text style={styles.fieldLabel}>Display name</Text><TextInput value={name} onChangeText={setName} maxLength={32} style={styles.input}/><Text style={styles.fieldLabel}>Profile image URL</Text><TextInput value={photo} onChangeText={setPhoto} autoCapitalize="none" placeholder="https://…" placeholderTextColor={C.dim} style={styles.input}/><View style={styles.rowWrap}>{cartoons.map(n => <Pressable key={n} onPress={() => setName(n)} style={styles.chip}><Text style={styles.caption}>{n}</Text></Pressable>)}</View><Button title={saving ? 'Saving…' : 'Save profile'} disabled={saving} onPress={save}/><Text style={[styles.caption, { marginTop: 12 }]}>Your public display name is separate from your Google identity. Username can be changed twice every 14 days.</Text>
    </View>
    <View style={styles.panel}><SectionHeader eyebrow="POST IMAGES" title={`Your posts (${posts.length})`}/><Button title="Choose image" icon="image" variant="secondary" onPress={choosePost}/>{postData ? <Image source={{ uri: postData }} style={styles.postPreview}/> : null}<TextInput value={caption} onChangeText={setCaption} placeholder="Caption (optional)" placeholderTextColor={C.dim} style={styles.input}/><Button title="Publish post" disabled={!postData} onPress={publish}/><View style={styles.postsGrid}>{posts.map(p => <View key={p._id} style={styles.postItem}><Image source={{ uri: p.imageUrl }} style={styles.postImage}/>{p.caption ? <Text numberOfLines={2} style={styles.caption}>{p.caption}</Text> : null}</View>)}</View></View>
    <Button title="Sign out" icon="log-out-outline" variant="secondary" onPress={onLogout}/>
  </ScrollView>;
}

function GameScreen() {
  const [board, setBoard] = useState(Array(9).fill(''));
  const [turn, setTurn] = useState('X');
  const [score, setScore] = useState({ X: 0, O: 0, draws: 0 });
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const winner = wins.map(line => line.every(i => board[i] && board[i] === board[line[0]]) ? board[line[0]] : null).find(Boolean);
  const draw = !winner && board.every(Boolean);
  const play = i => { if (board[i] || winner || draw) return; const next = [...board]; next[i] = turn; setBoard(next); setTurn(turn === 'X' ? 'O' : 'X'); };
  const reset = () => { if (winner) setScore(s => ({ ...s, [winner]: s[winner] + 1 })); else if (draw) setScore(s => ({ ...s, draws: s.draws + 1 })); setBoard(Array(9).fill('')); setTurn('X'); };
  return <ScrollView contentContainerStyle={styles.scrollContent}><View style={styles.gameCard}><Text style={styles.eyebrow}>MINI GAME</Text><Text style={styles.heroTitle}>Three in a row.</Text><Text style={styles.body}>A little friendly competition while you wait.</Text><View style={styles.scoreRow}><Text style={styles.body}>X  <Text style={styles.scoreNum}>{score.X}</Text></Text><Text style={styles.body}>Draws  <Text style={styles.scoreNum}>{score.draws}</Text></Text><Text style={styles.body}>O  <Text style={styles.scoreNum}>{score.O}</Text></Text></View><Text style={styles.gameStatus}>{winner ? `${winner} wins!` : draw ? "It's a draw." : `Player ${turn}'s turn`}</Text><View style={styles.board}>{board.map((v, i) => <Pressable key={i} onPress={() => play(i)} style={styles.cell}><Text style={[styles.cellText, v === 'X' ? { color: C.purple } : { color: C.pink }]}>{v}</Text></Pressable>)}</View><Button title={winner || draw ? 'Next round' : 'Restart game'} onPress={reset}/></View></ScrollView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg }, center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  topHeader: { minHeight: 66, paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#171E2D' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#211F3B', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#38315F' },
  brand: { color: C.text, fontSize: 17, fontWeight: '800', letterSpacing: .2 }, eyebrow: { color: C.dim, fontSize: 9, letterSpacing: 1.5, fontWeight: '800', marginBottom: 4 },
  encryptedPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#26334A', borderRadius: 20, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: '#111827' }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.green }, pillText: { color: C.muted, fontSize: 11, fontWeight: '600' },
  content: { flex: 1 }, scrollContent: { padding: 16, paddingBottom: 28, gap: 14 },
  notice: { marginHorizontal: 14, marginTop: 8, backgroundColor: '#352335', borderColor: '#714052', borderWidth: 1, borderRadius: 11, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, noticeText: { color: '#FFD6E1', flex: 1, fontSize: 12, marginRight: 8 },
  bottomNav: { flexDirection: 'row', backgroundColor: '#0E1320', borderTopColor: '#1B2334', borderTopWidth: 1, paddingTop: 8, paddingBottom: Platform.OS === 'android' ? 8 : 4 }, navItem: { flex: 1, alignItems: 'center', gap: 3 }, navLabel: { color: C.dim, fontSize: 10, fontWeight: '600' }, navIndicator: { height: 3, width: 18, borderRadius: 3, backgroundColor: C.purple, marginTop: 2 },
  hero: { minHeight: 260, padding: 20, borderRadius: 22, backgroundColor: '#141A2A', borderWidth: 1, borderColor: '#2B3150', overflow: 'hidden' }, heroOrb: { position: 'absolute', right: 22, top: 28, width: 94, height: 94, borderRadius: 47, borderWidth: 1, borderColor: '#494174', backgroundColor: '#201E3B', alignItems: 'center', justifyContent: 'center' }, heroTitle: { color: C.text, fontSize: 34, lineHeight: 39, fontWeight: '800', marginTop: 8, marginBottom: 8 },
  body: { color: C.muted, fontSize: 13, lineHeight: 20 }, muted: { color: C.muted, fontSize: 13 }, caption: { color: C.dim, fontSize: 11, lineHeight: 16 }, link: { color: C.purple, fontWeight: '700', fontSize: 12 },
  panel: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 18, padding: 16 }, row: { flexDirection: 'row', alignItems: 'center', gap: 8 }, rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginVertical: 12 },
  sectionTitle: { color: C.text, fontSize: 18, fontWeight: '800' }, title: { color: C.text, fontSize: 24, fontWeight: '800', marginVertical: 12 }, count: { color: C.purple, fontWeight: '800', fontSize: 13 },
  button: { backgroundColor: C.purple, borderRadius: 11, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, buttonSecondary: { backgroundColor: '#1B2334', borderColor: '#35405A', borderWidth: 1 }, buttonGhost: { backgroundColor: 'transparent' }, buttonText: { color: C.white, fontSize: 12, fontWeight: '800' }, iconButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  storyItem: { alignItems: 'center', width: 62, gap: 5 }, storyRing: { padding: 3, borderRadius: 31, borderWidth: 2, borderColor: C.purple }, addStory: { width: 58, height: 58, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B1B35' },
  avatar: { backgroundColor: '#24213E', borderWidth: 1, borderColor: '#494174', alignItems: 'center', justifyContent: 'center' }, roomRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#232C3D' }, roomName: { color: C.text, fontWeight: '700', fontSize: 13 }, empty: { alignItems: 'center', paddingVertical: 26, gap: 8 }, emptyTitle: { color: C.text, fontSize: 13, fontWeight: '700' }, gameBanner: { borderRadius: 18, borderWidth: 1, borderColor: '#3A315F', backgroundColor: '#19182D', padding: 18, flexDirection: 'row', alignItems: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.input, borderWidth: 1, borderColor: C.border, borderRadius: 11, paddingHorizontal: 12, gap: 8, minHeight: 46 }, searchInput: { flex: 1, color: C.text, fontSize: 13, paddingVertical: 10 }, input: { backgroundColor: C.input, borderWidth: 1, borderColor: C.border, borderRadius: 10, color: C.text, paddingHorizontal: 12, paddingVertical: 11, fontSize: 13, marginVertical: 6 },
  authWrap: { justifyContent: 'center', padding: 18 }, authCard: { backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.border, padding: 22, alignItems: 'center' }, authTitle: { color: C.text, fontSize: 29, fontWeight: '900', textAlign: 'center', marginVertical: 10 }, consentRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 18 }, checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: C.dim, alignItems: 'center', justifyContent: 'center' }, checkboxOn: { backgroundColor: C.purple, borderColor: C.purple }, errorText: { color: C.danger, fontSize: 12, marginBottom: 12 }, mono: { color: C.purple, fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginVertical: 2 },
  modalShade: { flex: 1, backgroundColor: '#000A', justifyContent: 'center', padding: 18 }, dialog: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 20, padding: 18, gap: 10 }, dialogScroll: { maxHeight: '92%', width: '100%', flexGrow: 0 }, settingsSheet: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 22, padding: 18, gap: 10, width: '100%' }, divider: { height: 1, backgroundColor: C.border, marginVertical: 8 }, codeText: { color: C.purple, fontSize: 18, fontWeight: '900', letterSpacing: 1.3, lineHeight: 29, marginVertical: 8 },
  chatHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, gap: 5, borderBottomColor: '#1B2334', borderBottomWidth: 1 }, e2ePill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: C.border, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 4 }, messageList: { padding: 14, paddingBottom: 18, flexGrow: 1, justifyContent: 'flex-end' }, bubble: { maxWidth: '86%', padding: 11, borderRadius: 15, marginVertical: 5, borderWidth: 1 }, bubbleIn: { alignSelf: 'flex-start', backgroundColor: '#151D2D', borderColor: '#29344B', borderBottomLeftRadius: 4 }, bubbleOut: { alignSelf: 'flex-end', backgroundColor: '#2B2850', borderColor: '#4A427A', borderBottomRightRadius: 4 }, messageText: { color: C.text, fontSize: 14, lineHeight: 20 }, messageMeta: { color: '#929BB1', fontSize: 9, textAlign: 'right', marginTop: 7 }, deleted: { color: C.muted, fontStyle: 'italic', fontSize: 12 }, messageImage: { width: 210, height: 210, borderRadius: 10, backgroundColor: C.input }, replyQuote: { borderLeftWidth: 2, borderLeftColor: C.purple, paddingLeft: 7, marginBottom: 7 }, reactionText: { fontSize: 15, marginTop: 5 }, locationCard: { flexDirection: 'row', gap: 9, padding: 9, backgroundColor: '#101827', borderRadius: 9, marginTop: 4 }, transcript: { color: C.muted, fontSize: 12, borderLeftWidth: 2, borderLeftColor: C.purple, paddingLeft: 8, marginTop: 7 }, replyBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: C.border }, composerTools: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, borderTopWidth: 1, borderTopColor: '#1B2334', gap: 5 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#1B2334', backgroundColor: '#0E1320' }, composerInput: { flex: 1, maxHeight: 110, minHeight: 42, backgroundColor: C.input, borderRadius: 14, borderWidth: 1, borderColor: C.border, color: C.text, paddingHorizontal: 13, paddingVertical: 10, fontSize: 14 }, sendButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { color: C.muted, fontSize: 11, fontWeight: '700', marginTop: 8 }, chip: { borderWidth: 1, borderColor: C.border, backgroundColor: C.input, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 10 }, postPreview: { width: '100%', height: 190, borderRadius: 12, marginTop: 10 }, postsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12 }, postItem: { width: '31%', backgroundColor: C.input, borderRadius: 10, overflow: 'hidden' }, postImage: { width: '100%', aspectRatio: 1 },
  gameCard: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, borderRadius: 22, padding: 20, alignItems: 'center' }, scoreRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 25, padding: 13, backgroundColor: C.input, borderRadius: 12 }, scoreNum: { color: C.purple, fontWeight: '900', fontSize: 18 }, gameStatus: { color: C.text, fontSize: 16, fontWeight: '800', marginVertical: 18 }, board: { width: 270, height: 270, flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 20 }, cell: { width: 86, height: 86, backgroundColor: '#1D2435', borderRadius: 13, borderWidth: 1, borderColor: '#343E56', alignItems: 'center', justifyContent: 'center' }, cellText: { fontSize: 39, fontWeight: '900' },
  storyPreview: { width: '100%', height: 260, borderRadius: 12, backgroundColor: '#000' }, storyShade: { flex: 1, backgroundColor: '#000E', justifyContent: 'center', padding: 14 }, storyViewer: { backgroundColor: C.panel, borderRadius: 20, padding: 14, borderWidth: 1, borderColor: C.border, gap: 12 }, storyMedia: { width: '100%', height: 430, backgroundColor: '#05070C', borderRadius: 12 },
});
