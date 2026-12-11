import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import { createAudioPlayer } from 'expo-audio';
import { api } from '../api';
import { C, styles } from '../theme';
import { Button, IconButton } from './UI';
const dataUrlFromAsset = a => a.base64 ? `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` : null;
export default function StoryCreatorModal({ visible, onClose, onPublished, setNotice }) {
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

