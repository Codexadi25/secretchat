import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { C, styles } from '../theme';

const initials = value => (value || 'T').trim().slice(0, 1).toUpperCase();

export function TextPrompt({ visible, config, busy, onClose, onSubmit }) {
  const [value, setValue] = useState('');
  useEffect(() => { if (visible) setValue(''); }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalShade}>
        <View style={styles.dialog}>
          <Text style={styles.sectionTitle}>{config?.title}</Text>
          <TextInput autoFocus value={value} onChangeText={setValue} placeholder={config?.placeholder} placeholderTextColor={C.dim} style={styles.input} />
          <View style={styles.row}>
            <Button title="Cancel" variant="secondary" onPress={onClose} />
            <Button title={busy ? 'Please wait…' : config?.confirm || 'Continue'} disabled={busy} onPress={() => onSubmit(value)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function Button({ title, onPress, icon, variant = 'primary', disabled = false, small = false, style }) {
  const colors = variant === 'primary' ? ['#A294FF', '#7663E9'] : variant === 'ghost' ? ['transparent', 'transparent'] : ['#252B3D', '#1B2334'];
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[disabled ? { opacity: 0.45 } : null, style]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.button, variant === 'secondary' && styles.buttonSecondary, variant === 'ghost' && styles.buttonGhost, small && { paddingVertical: 8, paddingHorizontal: 11 }]}>
        {icon ? <Ionicons name={icon} size={16} color={variant === 'primary' ? C.white : C.text} /> : null}
        <Text style={[styles.buttonText, variant !== 'primary' && { color: C.text }, small && { fontSize: 12 }]}>{title}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function IconButton({ name, onPress, color = C.muted, size = 20 }) {
  return <Pressable onPress={onPress} hitSlop={8} style={styles.iconButton}><Ionicons name={name} size={size} color={color} /></Pressable>;
}

export function NavButton({ icon, label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.navItem}>
      <Ionicons name={icon} size={21} color={active ? C.purple : C.dim} />
      <Text style={[styles.navLabel, active && { color: C.purple }]}>{label}</Text>
      {active ? <View style={styles.navIndicator} /> : null}
    </Pressable>
  );
}

export function SectionHeader({ eyebrow, title, right }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
      <View><Text style={styles.eyebrow}>{eyebrow}</Text><Text style={styles.sectionTitle}>{title}</Text></View>
      {right}
    </View>
  );
}

export function Avatar({ name, uri, size = 48 }) {
  return uri
    ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.panel2 }} />
    : <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}><Text style={{ color: C.purple, fontWeight: '800', fontSize: size * .38 }}>{initials(name)}</Text></View>;
}
