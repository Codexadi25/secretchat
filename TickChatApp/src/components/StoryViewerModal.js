import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createAudioPlayer } from 'expo-audio';
import { VideoView, useVideoPlayer } from 'expo-video';
import { auth } from '../firebase';
import { api } from '../api';
import { C, styles } from '../theme';
import { IconButton } from './UI';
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

