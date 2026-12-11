import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C, cartoons, styles } from '../theme';
import { Avatar, Button, SectionHeader } from '../components/UI';

function EmptyState({ icon, title, subtitle }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={30} color={C.dim} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.caption}>{subtitle}</Text>
    </View>
  );
}

function RoomRow({ room, index, onPress }) {
  const title = room.peer?.displayName || room.peer?.username || `@${room.handle || room.roomId?.slice(0, 9)}`;
  const subtitle = room.peer ? `@${room.peer.username}` : `Group room · ${room.members?.length || 1} members`;
  return (
    <Pressable onPress={onPress} style={styles.roomRow}>
      <Avatar uri={room.peer?.photoURL} name={room.peer?.displayName || room.peer?.username || cartoons[index % cartoons.length]} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={styles.roomName}>{title}</Text>
        <Text style={styles.caption}>{subtitle}</Text>
      </View>
      {room.messageCount > 0 ? <Text style={styles.count}>{room.messageCount}</Text> : <Ionicons name="chevron-forward" color={C.dim} size={18} />}
    </Pressable>
  );
}

export default function ChatListScreen({ rooms, onOpen, onCreate, onJoin }) {
  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.panel}>
        <SectionHeader eyebrow="ENCRYPTED ROOMS" title="Your chats" />
        <View style={[styles.row, { marginBottom: 14 }]}>
          <Button title="Create" icon="add" small onPress={onCreate} />
          <Button title="Join" icon="enter-outline" small variant="secondary" onPress={onJoin} />
        </View>
        {rooms.length ? (
          rooms.map((room, i) => <RoomRow key={room.roomId} room={room} index={i} onPress={() => onOpen(room)} />)
        ) : (
          <EmptyState icon="lock-closed-outline" title="No chat rooms yet." subtitle="Create a room or join one using a Chatroom ID." />
        )}
      </View>
    </ScrollView>
  );
}
