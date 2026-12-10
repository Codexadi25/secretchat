import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

export default function StoriesBar({ stories = [], profile, onAddStory, onOpenStory }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      style={styles.container}
    >
      <Pressable onPress={onAddStory} style={styles.item}>
        <View style={styles.yourRing}>
          {profile?.photoURL ? (
            <Image source={{ uri: profile.photoURL }} style={styles.avatar} />
          ) : (
            <View style={styles.placeholder}>
              <Text style={styles.initial}>
                {(profile?.displayName || profile?.username || 'Y')[0].toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.plusBadge}>
            <Ionicons name="add" size={14} color="#fff" />
          </View>
        </View>
        <Text numberOfLines={1} style={styles.label}>Your story</Text>
      </Pressable>

      {stories.map((story) => {
        const author = story.author || {};
        const name = author.displayName || author.username || 'User';
        return (
          <Pressable key={story._id} onPress={() => onOpenStory(story)} style={styles.item}>
            <LinearGradient
              colors={['#F58529', '#DD2A7B', '#8134AF', '#515BD4']}
              start={{ x: 0, y: 1 }}
              end={{ x: 1, y: 0 }}
              style={styles.igRing}
            >
              <View style={styles.ringInner}>
                {author.photoURL || story.mediaUrl ? (
                  <Image
                    source={{ uri: author.photoURL || story.mediaUrl }}
                    style={styles.avatar}
                  />
                ) : (
                  <View style={styles.placeholder}>
                    <Text style={styles.initial}>{name[0].toUpperCase()}</Text>
                  </View>
                )}
              </View>
            </LinearGradient>
            <Text numberOfLines={1} style={styles.label}>{name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { maxHeight: 102, marginBottom: 10 },
  strip: { paddingVertical: 4, gap: 14, alignItems: 'center' },
  item: { width: 70, alignItems: 'center' },
  yourRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: '#2B3147',
    padding: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  igRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    padding: 2.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ringInner: {
    width: '100%',
    height: '100%',
    borderRadius: 31,
    backgroundColor: '#090B12',
    padding: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#161B2E' },
  placeholder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#252B42',
    justifyContent: 'center',
    alignItems: 'center',
  },
  initial: { color: '#F3F4F8', fontSize: 20, fontWeight: '700' },
  plusBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#8B7BFF',
    borderWidth: 2,
    borderColor: '#090B12',
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: { color: '#C9D0E3', fontSize: 11, marginTop: 5, textAlign: 'center' },
});
