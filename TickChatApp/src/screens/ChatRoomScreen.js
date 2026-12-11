import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Image, InteractionManager, KeyboardAvoidingView, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { AudioModule, RecordingPresets, createAudioPlayer, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { ref, onChildAdded, onValue, onDisconnect, set, update, remove } from 'firebase/database';
import { rtdb } from '../firebase';
import { api } from '../api';
import { encryptMessage, decryptMessage } from '../crypto';
import { C, styles } from '../theme';
import { Avatar, Button, IconButton } from '../components/UI';
const fmtTime = v => { try { return new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const dataUrlFromAsset = a => a.base64 ? `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` : null;
function EmptyState({ icon, title, subtitle }) { return <View style={styles.empty}><Ionicons name={icon} size={30} color={C.dim}/><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.caption}>{subtitle}</Text></View>; }
export default function ChatRoomScreen({ room, user, profile, onBack, onOpenProfile, setNotice, onRoomUpdated }) {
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
  const [recentEmojis, setRecentEmojis] = useState([]);
  const pickEmoji = emoji => {
    setDraft(v => `${v}${emoji}`);
    setRecentEmojis(prev => [emoji, ...prev.filter(e => e !== emoji)].slice(0, 12));
  };
  const [emojiHeight, setEmojiHeight] = useState(170);
  const emojiPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => setEmojiHeight(h => Math.max(120, Math.min(380, h - g.dy * 0.25))),
  })).current;
  const [actionMessage, setActionMessage] = useState(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [historyCursor, setHistoryCursor] = useState(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const recipientId = room.members?.find(m => m !== user.uid);
  const actorName = profile?.displayName || profile?.username || 'User';

  useEffect(() => {
    setMessages([]); setReactions({}); setDeletes({});
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api(`/messages/${room.roomId}/history?limit=15`);
        if (cancelled) return;
        setHasMoreHistory(!!res.hasMore);
        setHistoryCursor(res.nextCursor || null);
        for (const item of (res.messages || []).slice(-3)) {
          if (cancelled) break;
          try {
            const payload = JSON.parse(await decryptMessage(item.envelope, room.code, room.roomId));
            const msg = { id: payload.clientMsgId || item.messageId || item._id, ...payload, senderId: item.senderId, createdAt: item.createdAt, incoming: item.senderId !== user.uid, status: 'seen' };
            if (!cancelled) setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
          } catch {}
          await new Promise(r => setTimeout(r, 40));
        }
      } catch (e) { if (!cancelled) setNotice(`Archive could not be loaded: ${e.message}`); }
    }, 50);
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
      cancelled = true; clearTimeout(timer); unsubRecent(); unsubPresence(); unsubReceipts(); unsubReactions(); unsubDeletes();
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
      api('/messages/archive', { method: 'POST', body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) }).catch(() => {});
      await api('/messages/deliver', { method: 'POST', body: JSON.stringify({ roomId: room.roomId, recipientId, envelope, createdAt }) });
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
    <FlatList ref={listRef} data={filtered} keyExtractor={item => item.id} contentContainerStyle={styles.messageList} ListHeaderComponent={hasMoreHistory ? <Pressable onPress={async () => { if (loadingOlder || !historyCursor) return; setLoadingOlder(true); try { const res = await api(`/messages/${room.roomId}/history?limit=15&before=${encodeURIComponent(historyCursor)}`); setHasMoreHistory(!!res.hasMore); setHistoryCursor(res.nextCursor || null); const older = []; for (const item of res.messages || []) { try { const payload = JSON.parse(await decryptMessage(item.envelope, room.code, room.roomId)); older.push({ id: payload.clientMsgId || item.messageId || item._id, ...payload, senderId: item.senderId, createdAt: item.createdAt, incoming: item.senderId !== user.uid, status: 'seen' }); } catch {} } setMessages(prev => { const seen = new Set(prev.map(m => m.id)); return [...older.filter(m => !seen.has(m.id)), ...prev]; }); } catch {} finally { setLoadingOlder(false); } }} style={{ alignSelf: 'center', paddingVertical: 8 }}><Text style={styles.link}>{loadingOlder ? 'Loading…' : 'Load older messages'}</Text></Pressable> : null} ListEmptyComponent={<EmptyState icon="lock-closed-outline" title="Your conversation starts here." subtitle="Messages are encrypted on your device."/>} renderItem={({ item }) => {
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
    {emojiOpen ? <View style={{ height: emojiHeight, borderTopWidth: 1, borderTopColor: '#1B2334', backgroundColor: '#0E1320' }}>
      <View {...emojiPan.panHandlers} style={{ alignItems: 'center', paddingVertical: 8 }}>
        <View style={{ width: 42, height: 4, borderRadius: 2, backgroundColor: C.dim }}/>
      </View>
      <ScrollView contentContainerStyle={[styles.emojiTray, { borderTopWidth: 0, paddingTop: 2 }]}>
        {recentEmojis.length ? <View style={{ width: '100%', marginBottom: 4 }}><Text style={styles.eyebrow}>RECENT</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 6 }}>{recentEmojis.map(emoji => <Pressable key={`r-${emoji}`} onPress={() => pickEmoji(emoji)}><Text style={{ fontSize: 24 }}>{emoji}</Text></Pressable>)}</View></View> : null}
        {['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','😉','😊','😇','🥰','😍','🤩','😘','😗','😚','😙','🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','🤯','🤠','🥳','🥸','😎','🤓','🧐','😕','😟','🙁','😮','😯','😲','😳','🥺','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','💩','🤡','👻','👽','🤖','❤️','🧡','💛','💚','💙','💜','🖤','🤍','💔','❤️‍🔥','💕','💞','💓','💗','💖','💘','💝','👍','👎','👏','🙌','👐','🤲','🤝','🙏','✌️','🤞','🤟','🤘','👌','🤌','🤏','👈','👉','👆','👇','☝️','✋','🤚','🖐️','🖖','👋','🤙','💪','🎉','🎊','✨','🔥','💯','⭐','🌟','💫','🎵','🎶','📸','🎥','📍','🔒','🚀'].map(emoji => <Pressable key={emoji} onPress={() => pickEmoji(emoji)}><Text style={{ fontSize: 24 }}>{emoji}</Text></Pressable>)}
      </ScrollView>
    </View> : null}
    <View style={styles.composer}><TextInput value={draft} onChangeText={v => { setDraft(v); updateTyping(!!v); }} onSubmitEditing={() => draft.trim() && !sending && sendPayload({ text: draft.trim() })} returnKeyType="send" placeholder="Write a private message…" placeholderTextColor={C.dim} style={styles.composerInput} multiline maxLength={4000}/><Pressable disabled={!draft.trim() || sending} onPress={() => sendPayload({ text: draft.trim() })} style={[styles.sendButton, (!draft.trim() || sending) && { opacity: .4 }]}><Ionicons name="send" size={18} color={C.bg}/></Pressable></View>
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

