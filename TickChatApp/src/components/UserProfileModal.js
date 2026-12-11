import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, Text, View } from 'react-native';
import { api } from '../api';
import { C, styles } from '../theme';
import { Avatar, Button, IconButton } from './UI';

export default function UserProfileModal({ uid, onClose, onStartChat, setNotice }) {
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
