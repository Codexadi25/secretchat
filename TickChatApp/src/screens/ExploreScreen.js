import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { C, styles } from '../theme';
import { Avatar, Button } from '../components/UI';
import StoriesBar from '../components/StoriesBar';
import { PostSkeleton } from '../components/Skeleton';

export default function ExploreScreen({ profile, setNotice, onOpenProfile, onStartChat, onAddStory, onOpenStory, storiesRefreshKey }) {
  const [posts, setPosts] = useState([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [stories, setStories] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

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

  useEffect(() => { loadMore(true); loadStories(); }, [storiesRefreshKey]);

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
    <StoriesBar stories={stories} profile={profile} onAddStory={onAddStory} onOpenStory={onOpenStory}/>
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
      ListFooterComponent={loading ? <PostSkeleton /> : null}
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
