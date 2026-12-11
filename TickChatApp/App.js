import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ref, set } from 'firebase/database';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { auth, rtdb, firebaseConfigErrors } from './src/firebase';
import { api } from './src/api';
import { checkForAppUpdate } from './src/updater';
import StoriesBar from './src/components/StoriesBar';
import GameScreen from './src/screens/GameScreen';
import ExploreScreen from './src/screens/ExploreScreen';
import StoryCreatorModal from './src/components/StoryCreatorModal';
import StoryViewerModal from './src/components/StoryViewerModal';
import ChatListScreen from './src/screens/ChatListScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import AuthScreen from './src/screens/AuthScreen';
import UsernameOnboarding from './src/screens/UsernameOnboarding';
import ChatRoomScreen from './src/screens/ChatRoomScreen';
import UserProfileModal from './src/components/UserProfileModal';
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

