import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api';
import { C, cartoons, styles } from '../theme';
import { Avatar, Button, IconButton } from '../components/UI';
const dataUrlFromAsset = a => a.base64 ? `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` : null;
export default function ProfileScreen({ profile, setProfile, setNotice, onLogout }) {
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
  const [followList, setFollowList] = useState(null);
  const openFollowList = async type => {
    if (!profile?.uid) return;
    try {
      const users = await api(`/profile/${encodeURIComponent(profile.uid)}/${type}`);
      setFollowList({ title: type === 'followers' ? 'Followers' : 'Following', users: Array.isArray(users) ? users : [] });
    } catch (e) { setNotice(e.message); }
  };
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
        <Pressable onPress={() => openFollowList('followers')} style={{ alignItems: 'center' }}><Text style={styles.roomName}>{profile?.followers?.length || 0}</Text><Text style={styles.caption}>Followers</Text></Pressable>
        <Pressable onPress={() => openFollowList('following')} style={{ alignItems: 'center' }}><Text style={styles.roomName}>{profile?.following?.length || 0}</Text><Text style={styles.caption}>Following</Text></Pressable>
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
    <Modal visible={!!followList} transparent animationType="slide" onRequestClose={() => setFollowList(null)}>
      <View style={styles.modalShade}><ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialog}>
        <View style={styles.rowBetween}><Text style={styles.sectionTitle}>{followList?.title}</Text><IconButton name="close" onPress={() => setFollowList(null)}/></View>
        {followList?.users?.length ? followList.users.map(u => <View key={u.uid} style={styles.roomRow}>
          <Avatar uri={u.photoURL} name={u.displayName || u.username} size={36}/>
          <View style={{ flex: 1 }}><Text style={styles.roomName}>{u.displayName || u.username}</Text><Text style={styles.caption}>@{u.username}</Text></View>
        </View>) : <Text style={styles.caption}>No users yet.</Text>}
      </ScrollView></View>
    </Modal>
  </ScrollView>;
}

