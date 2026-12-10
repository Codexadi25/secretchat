import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, BackHandler, FlatList, Image, KeyboardAvoidingView, Linking, Modal,
  Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { makeRedirectUri } from 'expo-auth-session';
import { GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, signInWithCredential, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  child, onChildAdded, onDisconnect, onValue, ref, remove, set, update
} from 'firebase/database';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { AudioModule, RecordingPresets, createAudioPlayer, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { auth, rtdb, firebaseConfigErrors } from './src/firebase';
import { api } from './src/api';
import { checkForAppUpdate } from './src/updater';
import StoriesBar from './src/components/StoriesBar';
import { C, cartoons, styles } from './src/theme';
import { Avatar, Button, IconButton, NavButton, SectionHeader, TextPrompt } from './src/components/UI';
import { encryptMessage, decryptMessage } from './src/crypto';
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
  const [viewingUid, setViewingUid] = useState(null);
  const [updateInfo, setUpdateInfo] = useState(null);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (viewingUid) { setViewingUid(null); return true; }
      if (tab === 'room') { setActiveRoom(null); setTab('chat'); refreshRooms().catch(() => {}); return true; }
      if (tab !== 'home') { setTab('home'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [tab, viewingUid, refreshRooms]);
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
  const startDirectChat = async targetUid => {
    try {
      const room = await api('/rooms', { method: 'POST', body: JSON.stringify({ recipientUid: targetUid }) });
      await refreshRooms();
      setViewingUid(null);
      setActiveRoom(room);
      setTab('room');
    } catch (e) { setNotice(e.message); }
  };

  const openRoom = room => {
    if (!room.code) return setNotice('The server did not return this room encryption code. Rejoin the room using its Chatroom ID.');
    setActiveRoom(room); setTab('room');
  };

  const logout = async () => {
    try {
      if (firebaseUser?.uid && rtdb) {
        await Promise.all(
          rooms.map(r => set(ref(rtdb, `presence/${r.roomId}/${firebaseUser.uid}`), { online: false, typing: false, lastSeen: Date.now() }).catch(() => {}))
        );
      }
      await signOut(auth); setActiveRoom(null); setTab('home');
    } catch (e) { setNotice(e.message); }
  };

  if (firebaseConfigErrors.length) return <ConfigHelp missing={firebaseConfigErrors} />;
  if (!authReady) return <Splash />;
  if (!firebaseUser) return <AuthScreen />;
  if (profile && (!profile.username || /^user_[a-f0-9]+$/i.test(profile.username))) {
    return <UsernameOnboarding profile={profile} onDone={setProfile} onLogout={logout}/>;
  }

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
        {tab === 'home' && <GameScreen/>}
        {tab === 'chat' && <ChatListScreen rooms={rooms} profile={profile} onOpen={openRoom} onCreate={() => setPrompt({ title: 'Create private chat', placeholder: 'Custom ID (optional)', confirm: 'Create', onSubmit: createRoom })} onJoin={() => setPrompt({ title: 'Join a chat', placeholder: 'Enter @chatroom_id', confirm: 'Join', onSubmit: joinRoom })} setNotice={setNotice}/>}
        {tab === 'room' && activeRoom && <ChatRoomScreen room={activeRoom} user={firebaseUser} profile={profile} onBack={() => { setActiveRoom(null); setTab('chat'); refreshRooms().catch(() => {}); }} onOpenProfile={setViewingUid} setNotice={setNotice} onRoomUpdated={room => setActiveRoom(room)}/>}
        {tab === 'explore' && <ExploreScreen profile={profile} setNotice={setNotice} onOpenProfile={setViewingUid} onStartChat={startDirectChat}/>}
        {tab === 'profile' && <ProfileScreen profile={profile} setProfile={setProfile} setNotice={setNotice} onLogout={logout}/>}
      </View>
      <View style={styles.bottomNav}>
        <NavButton icon="game-controller" label="Home" active={tab === 'home'} onPress={() => setTab('home')}/>
        <NavButton icon="chatbubble-ellipses" label="Chat" active={tab === 'chat' || tab === 'room'} onPress={() => setTab('chat')}/>
        <NavButton icon="compass" label="Explore" active={tab === 'explore'} onPress={() => setTab('explore')}/>
        <NavButton icon="person-circle" label="Profile" active={tab === 'profile'} onPress={() => setTab('profile')}/>
      </View>
      <TextPrompt visible={!!prompt} config={prompt} busy={busy} onClose={() => setPrompt(null)} onSubmit={value => { const fn = prompt?.onSubmit; setPrompt(null); fn?.(value); }}/>
      <UserProfileModal uid={viewingUid} onClose={() => setViewingUid(null)} onStartChat={startDirectChat} setNotice={setNotice}/>
      <Modal visible={!!updateInfo} transparent animationType="fade" onRequestClose={() => setUpdateInfo(null)}>
        <View style={styles.modalShade}>
          <View style={styles.dialog}>
            <Text style={styles.sectionTitle}>Update Available</Text>
            <Text style={[styles.caption, { marginBottom: 8 }]}>Current: v{updateInfo?.currentVersion} → New: v{updateInfo?.latestVersion}</Text>
            <Text style={[styles.body, { marginBottom: 16 }]}>{updateInfo?.notes}</Text>
            <View style={styles.row}>
              <Button title="Later" variant="secondary" onPress={() => setUpdateInfo(null)}/>
              <Button title="Install / Update" icon="download-outline" onPress={() => { updateInfo?.applyUpdate?.(); setUpdateInfo(null); }}/>
            </View>
          </View>
        </View>
      </Modal>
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
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    redirectUri: process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI || makeRedirectUri({ scheme: 'tickchat', path: 'oauthredirect' }),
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
  const handleEmailAuth = async () => {
    const trimmed = email.trim();
    const trimmedPhone = phone.trim();
    if (!trimmed || !password) return setError('Enter both email and password.');
    if (isSignUp && !/^\+[1-9]\d{6,14}$/.test(trimmedPhone)) return setError('Enter a valid phone number with country code (e.g. +919876543210).');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    setError('');
    setLoading(true);
    try {
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, trimmed, password);
        await sendEmailVerification(cred.user).catch(() => {});
        await api('/profile/me', { method: 'PUT', body: JSON.stringify({ phone: trimmedPhone }) }).catch(() => {});
      } else {
        await signInWithEmailAndPassword(auth, trimmed, password);
      }
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };
  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.authWrap} keyboardShouldPersistTaps="handled">
        <View style={styles.authCard}>
          <View style={{ alignItems: 'center' }}>
            <LinearGradient colors={['#A493FF', '#6855D9']} style={[styles.brandIcon, { width: 58, height: 58, borderRadius: 20, marginBottom: 10 }]}><Ionicons name="lock-closed" size={27} color={C.white}/></LinearGradient>
            <Text style={styles.eyebrow}>A LITTLE SPACE FOR TWO</Text>
            <Text style={styles.authTitle}>Keep it <Text style={{ color: C.purple }}>between you.</Text></Text>
            <Text style={[styles.body, { textAlign: 'center', marginBottom: 20 }]}>Private conversations, encrypted before they leave your device.</Text>
          </View>
          <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
          {isSignUp ? <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone number (e.g. +919876543210)" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/> : null}
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Password (min 6 characters)" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
          <Pressable onPress={() => setAgree(v => !v)} style={styles.consentRow}><View style={[styles.checkbox, agree && styles.checkboxOn]}>{agree ? <Ionicons name="checkmark" size={14} color={C.bg}/> : null}</View><Text style={[styles.caption, { flex: 1, lineHeight: 17 }]}>I agree to the login policy. Camera, microphone and location will only be requested when I choose to use those features.</Text></Pressable>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Button title={loading ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in with Email'} icon="mail" disabled={!agree || loading} onPress={handleEmailAuth} style={{ width: '100%' }}/>
          <Pressable onPress={() => { setIsSignUp(v => !v); setError(''); }} style={{ marginTop: 12, marginBottom: 4, alignSelf: 'center' }}><Text style={styles.link}>{isSignUp ? 'Already have an account? Sign in' : 'Need an account? Sign up'}</Text></Pressable>
          <View style={styles.authDivider}><View style={styles.authDividerLine}/><Text style={styles.caption}>OR</Text><View style={styles.authDividerLine}/></View>
          <Button title={loading ? 'Signing in…' : 'Continue with Google'} icon="logo-google" variant="secondary" disabled={!agree || !request || loading} onPress={() => promptAsync()} style={{ width: '100%' }}/>
          <Text style={[styles.caption, { textAlign: 'center', marginTop: 16 }]}>Your email and real name are not used as your public display name.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

// UI components imported from ./src/components/UI

function UsernameOnboarding({ profile, onDone, onLogout }) {
  const [uname, setUname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const clean = uname.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._]{3,30}$/.test(clean)) return setError('Username must be 3–30 characters (letters, numbers, . or _).');
    setError(''); setBusy(true);
    try {
      const check = await api(`/profile/check-username?username=${encodeURIComponent(clean)}`);
      if (!check.available) { setError(check.error || 'That username is already taken. Choose another.'); return; }
      const updated = await api('/profile/me', { method: 'PUT', body: JSON.stringify({ username: clean, displayName: profile?.displayName || clean, photoURL: profile?.photoURL || '' }) });
      onDone(updated);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={styles.safe}><View style={styles.authWrap}><View style={styles.authCard}>
    <Text style={styles.eyebrow}>STEP 2 OF 2</Text>
    <Text style={styles.sectionTitle}>Choose a unique username</Text>
    <Text style={[styles.caption, { marginBottom: 12 }]}>This is how friends will find and message you.</Text>
    <TextInput value={uname} onChangeText={setUname} autoCapitalize="none" placeholder="e.g. alex_25" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
    {error ? <Text style={styles.errorText}>{error}</Text> : null}
    <Button title={busy ? 'Checking…' : 'Continue'} disabled={busy} onPress={submit} style={{ width: '100%', marginTop: 6 }}/>
    <Pressable onPress={onLogout} style={{ marginTop: 14, alignSelf: 'center' }}><Text style={styles.caption}>Sign out</Text></Pressable>
  </View></View></SafeAreaView>;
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
  const title = room.peer?.displayName || room.peer?.username || `@${room.handle || room.roomId?.slice(0, 9)}`;
  const subtitle = room.peer ? `@${room.peer.username}` : `Group room · ${room.members?.length || 1} members`;
  return <Pressable onPress={onPress} style={styles.roomRow}><Avatar uri={room.peer?.photoURL} name={room.peer?.displayName || room.peer?.username || cartoons[index % cartoons.length]} size={44}/><View style={{ flex: 1 }}><Text style={styles.roomName}>{title}</Text><Text style={styles.caption}>{subtitle}</Text></View>{room.messageCount > 0 ? <Text style={styles.count}>{room.messageCount}</Text> : <Ionicons name="chevron-forward" color={C.dim} size={18}/>}</Pressable>;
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

function ChatRoomScreen({ room, user, profile, onBack, onOpenProfile, setNotice, onRoomUpdated }) {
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
        const recentArchive = (archive.messages || []).slice(-15);
        for (const item of recentArchive) {
          if (cancelled) break;
          try {
            const payload = JSON.parse(await decryptMessage(item.envelope, room.code, room.roomId));
            restored.push({ id: payload.clientMsgId || item.messageId || item._id, ...payload, senderId: item.senderId, createdAt: item.createdAt, incoming: item.senderId !== user.uid, status: 'seen' });
          } catch {}
          await new Promise(r => setTimeout(r, 16));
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
        const payload = JSON.parse(await decryptMessage(item.envelope, room.code, room.roomId));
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

  const sendingRef = useRef(false);
  const archiveQueueRef = useRef([]);
  const flushArchiveQueue = useCallback(async () => {
    if (!archiveQueueRef.current.length) return;
    const batch = archiveQueueRef.current.splice(0, archiveQueueRef.current.length);
    for (const item of batch) {
      await api('/messages/archive', { method: 'POST', body: JSON.stringify(item) }).catch(() => {});
    }
  }, []);
  useEffect(() => () => { flushArchiveQueue(); }, [flushArchiveQueue]);

  const sendPayload = async payload => {
    if (sendingRef.current) return;
    if (!recipientId) { setNotice('This room has one member. Ask your recipient to join before sending messages.'); return; }
    sendingRef.current = true;
    setSending(true);
    setDraft(''); setReplyTo(null);
    const createdAt = new Date().toISOString();
    const clientMsgId = `${user.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const body = { clientMsgId, text: payload.text || '', replyTo: payload.replyTo || null, voiceNote: payload.voiceNote || null, voiceMime: payload.voiceMime || 'audio/mp4', imageData: payload.imageData || null, imageMime: payload.imageMime || null, location: payload.location || null };
    setMessages(prev => prev.some(m => m.id === clientMsgId) ? prev : [...prev, { id: clientMsgId, ...body, senderId: user.uid, createdAt, incoming: false, status: 'sending' }]);
    try {
      const envelope = await encryptMessage(JSON.stringify(body), room.code, room.roomId);
      await api('/messages/deliver', { method: 'POST', body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
      archiveQueueRef.current.push({ roomId: room.roomId, recipientId, envelope, createdAt });
      if (archiveQueueRef.current.length >= 10) flushArchiveQueue();
      setMessages(prev => prev.map(m => m.id === clientMsgId ? { ...m, status: peer.online ? 'delivered' : 'sent' } : m));
    } catch (e) {
      setMessages(prev => prev.filter(m => m.id !== clientMsgId));
      setNotice(e.message);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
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

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const startRecording = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) return setNotice('Microphone permission was not granted.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecording(audioRecorder);
    } catch (e) { setNotice(`Could not start recording: ${e.message}`); }
  };
  const stopRecording = async () => {
    if (!recording) return;
    try {
      setRecordingBusy(true);
      await audioRecorder.stop();
      const uri = audioRecorder.uri; setRecording(null);
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || info.size > 2_800_000) return setNotice('Voice note is too large for the current API request limit. Record a shorter note.');
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      await sendPayload({ text: '🎤 Voice note', voiceNote: `data:audio/mp4;base64,${base64}`, voiceMime: 'audio/mp4' });
    } catch (e) { setNotice(e.message); }
    finally { setRecordingBusy(false); }
  };

  const playVoice = async message => {
    try {
      if (playing) { playing.sound.pause(); playing.sound.remove(); setPlaying(null); }
      if (playing?.id === message.id) return;
      const match = message.voiceNote.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return;
      const uri = `${FileSystem.cacheDirectory}tickchat-${message.id.replace(/[^a-z0-9]/gi, '')}.m4a`;
      await FileSystem.writeAsStringAsync(uri, match[2], { encoding: FileSystem.EncodingType.Base64 });
      const player = createAudioPlayer({ uri });
      setPlaying({ id: message.id, sound: player });
      player.addListener('playbackStatusUpdate', status => { if (status.didJustFinish) { try { player.remove(); } catch {} setPlaying(null); } });
      player.play();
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
      <IconButton name="arrow-back" onPress={onBack}/><Pressable onPress={() => room.peer?.uid && onOpenProfile?.(room.peer.uid)} style={[styles.row, { flex: 1 }]}><Avatar uri={room.peer?.photoURL} name={room.peer?.displayName || room.peer?.username || room.handle || 'T'} size={40}/><View style={{ flex: 1 }}><Text style={styles.roomName}>{room.peer ? `${room.peer.displayName || room.peer.username} (@${room.peer.username})` : `@${room.handle || room.roomId.slice(0, 10)}`}</Text><Text style={[styles.caption, peer.online && { color: C.green }]}>{room.peer ? `@${room.peer.username} · ` : ''}{peer.typing ? 'typing…' : peer.online ? 'Online' : peer.lastSeen ? `Last seen ${fmtTime(peer.lastSeen)}` : 'Offline'}</Text></View></Pressable><View style={styles.e2ePill}><Ionicons name="lock-closed" size={11} color={C.purple}/><Text style={styles.caption}>AES-GCM</Text></View><IconButton name="refresh" onPress={refreshRoom}/><IconButton name="search" onPress={() => setShowSearch(v => !v)}/><IconButton name="settings-outline" onPress={() => setSettings(true)}/>
    </View>
    {showSearch ? <TextInput value={searchText} onChangeText={setSearchText} placeholder="Search messages" placeholderTextColor={C.dim} style={styles.input}/> : null}
    <FlatList ref={listRef} data={filtered} keyExtractor={item => item.id} contentContainerStyle={styles.messageList} ListEmptyComponent={<EmptyState icon="lock-closed-outline" title="Your conversation starts here." subtitle="Messages are encrypted on your device."/>} renderItem={({ item }) => {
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
    {peer.typing ? <TypingDots /> : null}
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
      <View style={styles.modalShade}><ScrollView style={{ width: '100%', maxHeight: '92%' }} contentContainerStyle={styles.settingsSheet}><View style={styles.rowBetween}><Text style={styles.sectionTitle}>Chat security</Text><IconButton name="close" onPress={() => setSettings(false)}/></View><Text style={styles.eyebrow}>YOUR 36-CHARACTER CHAT CODE (6×6 MATRIX)</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 246, gap: 5, marginVertical: 10, alignSelf: 'center' }}>{(room.code || '').slice(0, 36).split('').map((ch, idx) => <View key={idx} style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: C.input, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.purple, fontSize: 15, fontWeight: '800' }}>{ch}</Text></View>)}</View><Button title="Copy encryption code" icon="copy-outline" variant="secondary" onPress={() => Clipboard.setStringAsync(room.code || '')}/><Text style={[styles.caption, { marginTop: 12 }]}>Chatroom ID</Text><Text style={styles.roomName}>@{room.handle || room.roomId}</Text><Button title="Copy Chatroom ID" icon="copy-outline" variant="secondary" onPress={() => Clipboard.setStringAsync(`@${room.handle || room.roomId}`)}/><TextInput value={newHandle} onChangeText={setNewHandle} placeholder="Change Chatroom ID" placeholderTextColor={C.dim} style={styles.input}/><Button title="Save Chatroom ID" onPress={changeHandle}/><View style={styles.divider}/><View style={styles.rowBetween}><Text style={styles.body}>Encrypted archive</Text><Text style={{ color: C.green }}>On</Text></View><Text style={styles.caption}>Messages are encrypted before delivery and archive. Important: this backend currently stores the room code in MongoDB, so it is not zero-knowledge against the server/database administrator.</Text><View style={styles.row}><Button title="Export archive" icon="download-outline" variant="secondary" onPress={exportArchive}/><Button title="Import archive" icon="cloud-upload-outline" variant="secondary" onPress={importArchive}/></View><Button title="Delete chatroom" icon="trash-outline" variant="secondary" onPress={() => Alert.alert('Delete chatroom', 'Remove this chatroom from your list? Encrypted records remain preserved on the server.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api(`/rooms/${room.roomId}`, { method: 'DELETE' }); setSettings(false); onBack(); } catch (e) { setNotice(e.message); } } }])}/><Text style={styles.caption}>One-time view is not implemented in the current web client; archive messages remain stored as encrypted records.</Text></ScrollView></View>
    </Modal>
  </KeyboardAvoidingView>;
}

function TypingDots() {
  const dots = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    const anims = dots.map((d, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 200),
      Animated.timing(d, { toValue: -4, duration: 240, useNativeDriver: true }),
      Animated.timing(d, { toValue: 0, duration: 240, useNativeDriver: true }),
      Animated.delay(720 - i * 200)
    ])));
    anims.forEach(a => a.start());
    return () => anims.forEach(a => a.stop());
  }, []);
  return <View style={[styles.bubble, styles.bubbleIn, { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 14, marginBottom: 6, paddingHorizontal: 16, paddingVertical: 12 }]}>
    {dots.map((translateY, i) => <Animated.View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.muted, transform: [{ translateY }] }}/>)}
  </View>;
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
  useEffect(() => () => { try { previewSound?.pause(); previewSound?.remove(); } catch {} }, [previewSound]);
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
      if (previewSound) { previewSound.pause(); previewSound.remove(); setPreviewSound(null); }
      if (selectedTrack?.id === track.id && previewSound) return;
      setSelectedTrack(track);
      const player = createAudioPlayer({ uri: track.previewUrl });
      setPreviewSound(player); player.play();
      setTimeout(() => { try { player.pause(); } catch {} }, durationSec * 1000);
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
    {!mediaData ? <><Text style={styles.caption}>Choose a photo or a video (up to 60 seconds).</Text><View style={styles.row}><Button title="Camera" icon="camera" onPress={() => chooseMedia(true)}/><Button title="Gallery" icon="images" variant="secondary" onPress={() => chooseMedia(false)}/></View></> : <>{mediaType === 'image' ? <Image source={{ uri: mediaData }} style={styles.storyPreview}/> : <StoryVideo uri={mediaData} style={styles.storyPreview}/>}<Button title="Change media" variant="secondary" onPress={() => { setMediaData(null); setAsset(null); }}/></>}
    <TextInput value={caption} onChangeText={setCaption} placeholder="Add a caption…" placeholderTextColor={C.dim} style={styles.input}/>
    <Text style={styles.eyebrow}>ADD MUSIC (OPTIONAL)</Text><View style={styles.searchRow}><TextInput value={musicQuery} onChangeText={setMusicQuery} placeholder="Search songs" placeholderTextColor={C.dim} style={styles.searchInput}/><Pressable onPress={searchMusic}><Text style={styles.link}>Search</Text></Pressable></View>
    {tracks.slice(0, 5).map(track => <Pressable key={track.id} onPress={() => togglePreview(track)} style={styles.roomRow}><View style={{ flex: 1 }}><Text style={styles.roomName}>{track.title}</Text><Text style={styles.caption}>{track.artist}</Text></View><Ionicons name={selectedTrack?.id === track.id ? 'pause-circle' : 'play-circle'} color={C.purple} size={26}/></Pressable>)}
    {selectedTrack ? <View style={{ marginVertical: 10, padding: 12, borderRadius: 14, backgroundColor: '#05070C', borderWidth: 1, borderColor: C.border }}>
      <View style={[styles.rowBetween, { marginBottom: 10 }]}>
        <Pressable onPress={() => setDurationSec(d => (d === 15 ? 30 : d === 30 ? 60 : 15))} style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.white, fontSize: 11, fontWeight: '800' }}>{durationSec}</Text>
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: 10 }}>
          <Text numberOfLines={1} style={styles.roomName}>{selectedTrack.title}</Text>
          <Text numberOfLines={1} style={styles.caption}>{selectedTrack.artist} · Start {startSec}s</Text>
        </View>
        <Pressable onPress={() => togglePreview(selectedTrack)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="play" size={14} color="#090B12"/>
        </Pressable>
      </View>
      <View style={{ height: 44, borderRadius: 10, backgroundColor: '#0E1320', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 }}>
        <LinearGradient colors={['#F58529', '#DD2A7B', '#8134AF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', top: 4, bottom: 4, left: `${(startSec / 25) * 60}%`, width: '38%', borderRadius: 8, opacity: 0.9 }}/>
        {Array.from({ length: 24 }).map((_, idx) => <View key={idx} style={{ width: 3, height: 10 + ((idx * 17) % 22), borderRadius: 2, backgroundColor: C.white, opacity: 0.85 }}/>)}
      </View>
      <TextInput value={String(startSec)} onChangeText={v => setStartSec(Math.min(25, Math.max(0, Number(v) || 0)))} keyboardType="numeric" placeholder="Start at (0–25s)" placeholderTextColor={C.dim} style={[styles.input, { marginTop: 8 }]}/>
    </View> : null}
    <Button title={publishing ? 'Publishing…' : 'Publish story'} icon="send" disabled={!mediaData || publishing} onPress={publish}/>
  </ScrollView></View></Modal>;
}

function StoryVideo({ uri, style, autoPlay = false }) {
  const player = useVideoPlayer(uri, p => { p.loop = autoPlay; if (autoPlay) p.play(); });
  return <VideoView player={player} style={style} nativeControls contentFit="contain"/>;
}

function StoryViewerModal({ story, onClose, setNotice }) {
  const [fullStory, setFullStory] = useState(story);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [views, setViews] = useState(story?.views || []);
  const [reactions, setReactions] = useState(story?.reactions || []);
  const [showViewers, setShowViewers] = useState(false);
  const [sound, setSound] = useState(null);
  useEffect(() => {
    if (!story) { setFullStory(null); return; }
    setFullStory(story);
    setViews(story.views || []); setReactions(story.reactions || []); setShowViewers(false);
    if (!story.mediaUrl && story._id) {
      setLoadingMedia(true);
      api(`/social/stories/${story._id}`)
        .then(s => { setFullStory(s); setViews(s.views || []); setReactions(s.reactions || []); })
        .catch(e => setNotice?.(e.message))
        .finally(() => setLoadingMedia(false));
    }
    api(`/social/stories/${story._id}/view`, { method: 'POST' }).then(r => setViews(r.views || [])).catch(() => {});
    let activeSound;
    if (story.musicPreviewUrl) {
      try {
        const player = createAudioPlayer({ uri: story.musicPreviewUrl });
        activeSound = player; setSound(player);
        if (story.musicStartSec) player.seekTo(story.musicStartSec);
        player.play();
      } catch {}
    }
    return () => { try { activeSound?.pause(); activeSound?.remove(); } catch {} try { sound?.remove(); } catch {} };
  }, [story?._id]);
  if (!story) return null;
  const react = async emoji => {
    try { const r = await api(`/social/stories/${story._id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }); setReactions(r.reactions || []); }
    catch (e) { setNotice(e.message); }
  };
  const playMusic = async () => {
    if (!story.musicPreviewUrl) return;
    try { if (sound) { sound.pause(); sound.remove(); setSound(null); return; } const player = createAudioPlayer({ uri: story.musicPreviewUrl }); setSound(player); if (story.musicStartSec) player.seekTo(story.musicStartSec); player.play(); setTimeout(() => { try { player.pause(); } catch {} }, (story.musicDurationSec || 15) * 1000); }
    catch (e) { setNotice(e.message); }
  };
  return <Modal visible={!!story} transparent animationType="fade" onRequestClose={onClose}><View style={styles.storyShade}><View style={styles.storyViewer}><View style={styles.rowBetween}><Text style={styles.roomName}>{fullStory?.author?.displayName || 'Story'}</Text><IconButton name="close" color={C.white} onPress={onClose}/></View>{loadingMedia || !fullStory?.mediaUrl ? <View style={[styles.storyMedia, styles.center]}><ActivityIndicator color={C.purple} size="large"/><Text style={styles.caption}>Loading story…</Text></View> : fullStory.mediaType === 'video' ? <StoryVideo uri={fullStory.mediaUrl} style={styles.storyMedia} autoPlay/> : <Image source={{ uri: fullStory.mediaUrl }} style={styles.storyMedia} resizeMode="contain"/>}<Text style={styles.messageText}>{fullStory?.caption}</Text>{story.musicTitle ? <Pressable onPress={playMusic} style={styles.row}><Ionicons name="musical-notes" color={C.purple}/><Text style={styles.caption}>{story.musicTitle} · {story.musicArtist}</Text><Text style={styles.link}>Preview</Text></Pressable> : null}<View style={styles.rowBetween}><View style={styles.row}>{['❤️', '🔥', '😂', '😮', '👏'].map(e => <Pressable key={e} onPress={() => react(e)}><Text style={{ fontSize: 21, marginHorizontal: 3 }}>{e}</Text></Pressable>)}</View><Pressable onPress={() => setShowViewers(v => !v)}><Text style={styles.link}>{views.length} views · {reactions.length} reactions</Text></Pressable></View>{showViewers ? <View style={styles.viewerList}><Text style={styles.eyebrow}>VIEWED BY ({views.length})</Text>{views.length ? views.map((v, i) => <View key={`${v.uid}-${i}`} style={styles.rowBetween}><Text style={styles.caption}>{v.displayName}</Text><Text style={styles.caption}>@{v.username}</Text></View>) : <Text style={styles.caption}>No views yet.</Text>}{reactions.length ? <><Text style={styles.eyebrow}>REACTIONS ({reactions.length})</Text>{reactions.map((r, i) => <View key={`${r.uid}-${i}`} style={styles.rowBetween}><Text style={styles.caption}>{r.displayName}</Text><Text>{r.emoji}</Text></View>)}</> : null}</View> : null}</View></View></Modal>;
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
  const [editOpen, setEditOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  return <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await loadPosts(); setRefreshing(false); }} tintColor={C.purple} colors={[C.purple]}/>}>
    <View style={[styles.rowBetween, { marginBottom: 14 }]}>
      <Text style={styles.screenTitle}>@{username || 'username'}</Text>
      <View style={styles.row}>
        <IconButton name="add-circle-outline" color={C.text} onPress={() => setPostOpen(true)}/>
        <IconButton name="log-out-outline" color={C.dim} onPress={onLogout}/>
      </View>
    </View>
    <View style={[styles.row, { gap: 20, marginBottom: 12 }]}>
      <Avatar name={name} uri={photo} size={82}/>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
        <View style={{ alignItems: 'center' }}><Text style={styles.roomName}>{posts.length}</Text><Text style={styles.caption}>Posts</Text></View>
        <View style={{ alignItems: 'center' }}><Text style={styles.roomName}>{profile?.followers?.length || 0}</Text><Text style={styles.caption}>Followers</Text></View>
        <View style={{ alignItems: 'center' }}><Text style={styles.roomName}>{profile?.following?.length || 0}</Text><Text style={styles.caption}>Following</Text></View>
      </View>
    </View>
    <Text style={[styles.roomName, { marginBottom: 2 }]}>{name || 'Your nickname'}</Text>
    {profile?.bio ? <Text style={[styles.body, { marginBottom: 10 }]}>{profile.bio}</Text> : <Text style={[styles.caption, { marginBottom: 10 }]}>Private encrypted profile</Text>}
    <View style={[styles.row, { gap: 8, marginBottom: 18 }]}>
      <View style={{ flex: 1 }}><Button title="Edit profile" variant="secondary" small onPress={() => setEditOpen(true)}/></View>
      <View style={{ flex: 1 }}><Button title="New post" icon="add" variant="secondary" small onPress={() => setPostOpen(true)}/></View>
    </View>
    <View style={styles.divider}/>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 10 }}>
      {posts.length ? posts.map(p => <Pressable key={p._id} onLongPress={() => Alert.alert('Delete post', 'Delete this post?', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api(`/social/posts/${p._id}`, { method: 'DELETE' }); loadPosts(); } catch (e) { setNotice(e.message); } } }])} style={{ width: '32.3%', aspectRatio: 1 }}><Image source={{ uri: p.imageUrl }} style={{ width: '100%', height: '100%', borderRadius: 4, backgroundColor: C.card }}/></Pressable>) : <Text style={[styles.caption, { marginTop: 12 }]}>No posts yet. Tap New post to share your first photo.</Text>}
    </View>

    <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
      <View style={styles.modalShade}><ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
        <View style={styles.rowBetween}><Text style={styles.sectionTitle}>Edit profile</Text><IconButton name="close" onPress={() => setEditOpen(false)}/></View>
        <View style={[styles.row, { marginVertical: 10 }]}><Avatar name={name} uri={photo} size={64}/><View style={[styles.row, { flex: 1, flexWrap: 'wrap' }]}><Button title="Upload photo" icon="images" variant="secondary" small onPress={async () => { const p = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!p.granted) return setNotice('Media permission was not granted.'); const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.5, allowsEditing: true, aspect: [1, 1] }); if (!r.canceled && r.assets?.[0]) { const d = dataUrlFromAsset(r.assets[0]); if (d) setPhoto(d); } }}/><Button title="Camera" icon="camera" variant="secondary" small onPress={async () => { const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) return setNotice('Camera permission was not granted.'); const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.5, allowsEditing: true, aspect: [1, 1] }); if (!r.canceled && r.assets?.[0]) { const d = dataUrlFromAsset(r.assets[0]); if (d) setPhoto(d); } }}/>{photo ? <Button title="Remove" variant="ghost" small onPress={() => setPhoto('')}/> : null}</View></View>
        <Text style={styles.fieldLabel}>Username (3–30 characters)</Text><TextInput value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="your_username" placeholderTextColor={C.dim} style={styles.input}/>
        <Text style={styles.fieldLabel}>Display name</Text><TextInput value={name} onChangeText={setName} maxLength={32} style={styles.input}/>
        <View style={styles.rowWrap}>{cartoons.map(n => <Pressable key={n} onPress={() => setName(n)} style={styles.chip}><Text style={styles.caption}>{n}</Text></Pressable>)}</View>
        <Button title={saving ? 'Saving…' : 'Save profile'} disabled={saving} onPress={async () => { await save(); setEditOpen(false); }}/>
      </ScrollView></View>
    </Modal>

    <Modal visible={postOpen} transparent animationType="slide" onRequestClose={() => setPostOpen(false)}>
      <View style={styles.modalShade}><ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
        <View style={styles.rowBetween}><Text style={styles.sectionTitle}>New post</Text><IconButton name="close" onPress={() => setPostOpen(false)}/></View>
        <Button title="Choose image" icon="image" variant="secondary" onPress={choosePost}/>
        {postData ? <Image source={{ uri: postData }} style={styles.postPreview}/> : null}
        <TextInput value={caption} onChangeText={setCaption} placeholder="Write a caption…" placeholderTextColor={C.dim} style={styles.input}/>
        <Button title="Publish post" disabled={!postData} onPress={async () => { await publish(); setPostOpen(false); }}/>
      </ScrollView></View>
    </Modal>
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

function ExploreScreen({ profile, setNotice, onOpenProfile, onStartChat }) {
  const [posts, setPosts] = useState([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [stories, setStories] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingStory, setCreatingStory] = useState(false);
  const [activeStory, setActiveStory] = useState(null);

  const loadStories = () => {
    api('/social/stories/meta')
      .then(res => setStories(Array.isArray(res) ? res : []))
      .catch(() => api('/social/stories').then(res => setStories(Array.isArray(res) ? res : [])).catch(() => {}));
  };

  const loadMore = async (reset = false) => {
    if (loading || (!reset && !hasMore)) return;
    setLoading(true);
    try {
      const nextOff = reset ? 0 : offset;
      const res = await api(`/social/explore?offset=${nextOff}&limit=3`);
      const items = res.items || [];
      setPosts(prev => {
        const next = reset ? items : [...prev, ...items];
        const seen = new Set();
        return next.filter(p => !p._id || (seen.has(p._id) ? false : seen.add(p._id)));
      });
      setOffset(res.nextOffset ?? nextOff + items.length);
      setHasMore(!!res.hasMore);
    } catch (e) { setNotice(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadMore(true); loadStories(); }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) { setUsers([]); return; }
    const t = setTimeout(() => {
      api(`/profile/search?q=${encodeURIComponent(q)}`).then(setUsers).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  return <View style={styles.screenPad}>
    <Text style={styles.screenTitle}>Explore</Text>
    <StoriesBar stories={stories} profile={profile} onAddStory={() => setCreatingStory(true)} onOpenStory={setActiveStory}/>
    <StoryCreatorModal visible={creatingStory} onClose={() => setCreatingStory(false)} onPublished={() => { setCreatingStory(false); loadStories(); }} setNotice={setNotice}/>
    <StoryViewerModal story={activeStory} onClose={() => setActiveStory(null)} setNotice={setNotice}/>
    <View style={styles.searchRow}>
      <Ionicons name="search" size={18} color={C.dim}/>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search users by @username or name…" placeholderTextColor={C.dim} style={styles.searchInput}/>
      {query ? <Pressable onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color={C.dim}/></Pressable> : null}
    </View>
    {users.length ? <View style={[styles.card, { marginBottom: 12 }]}>
      <Text style={styles.eyebrow}>USERS</Text>
      {users.map(u => <View key={u.uid} style={styles.roomRow}>
        <Pressable onPress={() => { setQuery(''); setUsers([]); onOpenProfile(u.uid); }} style={[styles.row, { flex: 1 }]}>
          <Avatar uri={u.photoURL} name={u.displayName || u.username} size={36}/>
          <View style={{ flex: 1 }}><Text style={styles.roomName}>{u.displayName || u.username}</Text><Text style={styles.caption}>@{u.username}</Text></View>
        </Pressable>
        <Button title="Chat" small onPress={() => { setQuery(''); setUsers([]); onStartChat(u.uid); }}/>
      </View>)}
    </View> : null}
    <FlatList
      data={posts}
      keyExtractor={(item, i) => `${item._id || 'post'}-${i}`}
      onEndReached={() => loadMore(false)}
      onEndReachedThreshold={0.4}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await Promise.all([loadMore(true), loadStories()]); setRefreshing(false); }} tintColor={C.purple} colors={[C.purple]}/>}
      ListEmptyComponent={!loading ? <Text style={styles.caption}>No posts yet. Share one from your Profile!</Text> : null}
      ListFooterComponent={loading ? <ActivityIndicator color={C.purple} style={{ marginVertical: 16 }}/> : null}
      renderItem={({ item }) => <View style={[styles.card, { marginBottom: 14 }]}>
        <Pressable onPress={() => item.author?.uid && onOpenProfile(item.author.uid)} style={[styles.row, { marginBottom: 10 }]}>
          <Avatar uri={item.author?.photoURL} name={item.author?.displayName || item.author?.username} size={34}/>
          <View><Text style={styles.roomName}>{item.author?.displayName || 'User'}</Text><Text style={styles.caption}>@{item.author?.username || 'user'}</Text></View>
        </Pressable>
        {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={{ width: '100%', height: 240, borderRadius: 14, backgroundColor: C.card }} resizeMode="cover"/> : null}
        {item.caption ? <Text style={[styles.body, { marginTop: 10 }]}>{item.caption}</Text> : null}
      </View>}
    />
  </View>;
}

function UserProfileModal({ uid, onClose, onStartChat, setNotice }) {
  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!uid) { setUser(null); setPosts([]); return; }
    setLoading(true);
    Promise.all([api(`/profile/${encodeURIComponent(uid)}`), api(`/social/posts?uid=${encodeURIComponent(uid)}`)])
      .then(([u, p]) => { setUser(u); setPosts(Array.isArray(p) ? p : []); })
      .catch(e => setNotice(e.message))
      .finally(() => setLoading(false));
  }, [uid]);

  return <Modal visible={!!uid} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.modalShade}>
      <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
        <View style={styles.rowBetween}><Text style={styles.sectionTitle}>Profile</Text><IconButton name="close" onPress={onClose}/></View>
        {loading ? <ActivityIndicator color={C.purple} style={{ marginVertical: 24 }}/> : user ? <>
          <View style={[styles.row, { marginBottom: 14 }]}>
            <Avatar uri={user.photoURL} name={user.displayName || user.username} size={64}/>
            <View style={{ flex: 1 }}>
              <Text style={styles.roomName}>{user.displayName || user.username}</Text>
              <Text style={styles.caption}>@{user.username}</Text>
              <Text style={[styles.caption, { marginTop: 4 }]}>{posts.length} posts</Text>
            </View>
          </View>
          {user.bio ? <Text style={[styles.body, { marginBottom: 12 }]}>{user.bio}</Text> : null}
          {!user.isOwnProfile ? <View style={[styles.row, { gap: 8, marginBottom: 14 }]}><View style={{ flex: 1 }}><Button title={user._following ? 'Following' : 'Follow'} variant={user._following ? 'secondary' : 'primary'} small onPress={async () => { try { const r = await api(`/profile/${encodeURIComponent(uid)}/follow`, { method: 'POST' }); setUser(u => ({ ...u, _following: r.following })); } catch (e) { setNotice(e.message); } }}/></View><View style={{ flex: 1 }}><Button title="Message" icon="chatbubble-ellipses" variant="secondary" small onPress={() => onStartChat(uid)}/></View></View> : null}
          <Text style={styles.eyebrow}>POSTS</Text>
          {posts.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {posts.map(p => <Image key={p._id} source={{ uri: p.imageUrl }} style={{ width: '31%', aspectRatio: 1, borderRadius: 10, backgroundColor: C.card }}/>)}
          </View> : <Text style={styles.caption}>No posts yet.</Text>}
        </> : null}
      </ScrollView>
    </View>
  </Modal>;
}

