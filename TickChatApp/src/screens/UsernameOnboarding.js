import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../api';
import { C, styles } from '../theme';
import { Button } from '../components/UI';
export default function UsernameOnboarding({ profile, onDone, onLogout }) {
  const [uname, setUname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const clean = uname.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._]{3,30}$/.test(clean)) return setError('Username must be 3–30 characters (letters, numbers, . or _).');
    setError(''); setBusy(true);
    try {
      const check = await api(`/profile/check-username?username=${encodeURIComponent(clean)}`);
      if (!check.available) { setError(check.error || 'That username is already taken. Choose another.'); return; }
      const updated = await api('/profile/me', { method: 'PUT', body: JSON.stringify({ username: clean, displayName: profile?.displayName || clean, photoURL: profile?.photoURL || '' }) });
      onDone(updated);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={styles.safe}><View style={styles.authWrap}><View style={styles.authCard}>
    <Text style={styles.eyebrow}>STEP 2 OF 2</Text>
    <Text style={styles.sectionTitle}>Choose a unique username</Text>
    <Text style={[styles.caption, { marginBottom: 12 }]}>This is how friends will find and message you.</Text>
    <TextInput value={uname} onChangeText={setUname} autoCapitalize="none" placeholder="e.g. alex_25" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
    {error ? <Text style={styles.errorText}>{error}</Text> : null}
    <Button title={busy ? 'Checking…' : 'Continue'} disabled={busy} onPress={submit} style={{ width: '100%', marginTop: 6 }}/>
    <Pressable onPress={onLogout} style={{ marginTop: 14, alignSelf: 'center' }}><Text style={styles.caption}>Sign out</Text></Pressable>
  </View></View></SafeAreaView>;
}

