import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import { makeRedirectUri } from 'expo-auth-session';
import { GoogleAuthProvider, createUserWithEmailAndPassword, sendEmailVerification, signInWithCredential, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../firebase';
import { api } from '../api';
import { C, styles } from '../theme';
import { Button } from '../components/UI';
export default function AuthScreen() {
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    redirectUri: process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI || makeRedirectUri({ scheme: 'tickchat', path: 'oauthredirect' }),
    scopes: ['openid', 'profile', 'email']
  });
  useEffect(() => {
    if (response?.type === 'success') {
      const idToken = response.authentication?.idToken || response.params?.id_token;
      if (!idToken) { setError('Google did not return an ID token. Check your OAuth client IDs.'); return; }
      const credential = GoogleAuthProvider.credential(idToken);
      setLoading(true);
      signInWithCredential(auth, credential).catch(e => setError(e.message)).finally(() => setLoading(false));
    } else if (response?.type === 'error') setError(response.error?.message || 'Google sign-in failed.');
  }, [response]);
  const handleEmailAuth = async () => {
    const trimmed = email.trim();
    const trimmedPhone = phone.trim();
    if (!trimmed || !password) return setError('Enter both email and password.');
    if (isSignUp && !/^\+[1-9]\d{6,14}$/.test(trimmedPhone)) return setError('Enter a valid phone number with country code (e.g. +919876543210).');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    setError('');
    setLoading(true);
    try {
      if (isSignUp) {
        const cred = await createUserWithEmailAndPassword(auth, trimmed, password);
        await sendEmailVerification(cred.user).catch(() => {});
        await api('/profile/me', { method: 'PUT', body: JSON.stringify({ phone: trimmedPhone }) }).catch(() => {});
      } else {
        await signInWithEmailAndPassword(auth, trimmed, password);
      }
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };
  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.authWrap} keyboardShouldPersistTaps="handled">
        <View style={styles.authCard}>
          <View style={{ alignItems: 'center' }}>
            <LinearGradient colors={['#A493FF', '#6855D9']} style={[styles.brandIcon, { width: 58, height: 58, borderRadius: 20, marginBottom: 10 }]}><Ionicons name="lock-closed" size={27} color={C.white}/></LinearGradient>
            <Text style={styles.eyebrow}>A LITTLE SPACE FOR TWO</Text>
            <Text style={styles.authTitle}>Keep it <Text style={{ color: C.purple }}>between you.</Text></Text>
            <Text style={[styles.body, { textAlign: 'center', marginBottom: 20 }]}>Private conversations, encrypted before they leave your device.</Text>
          </View>
          <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email address" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
          {isSignUp ? <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone number (e.g. +919876543210)" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/> : null}
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Password (min 6 characters)" placeholderTextColor={C.dim} style={[styles.input, { width: '100%' }]}/>
          <Pressable onPress={() => setAgree(v => !v)} style={styles.consentRow}><View style={[styles.checkbox, agree && styles.checkboxOn]}>{agree ? <Ionicons name="checkmark" size={14} color={C.bg}/> : null}</View><Text style={[styles.caption, { flex: 1, lineHeight: 17 }]}>I agree to the login policy. Camera, microphone and location will only be requested when I choose to use those features.</Text></Pressable>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Button title={loading ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in with Email'} icon="mail" disabled={!agree || loading} onPress={handleEmailAuth} style={{ width: '100%' }}/>
          <Pressable onPress={() => { setIsSignUp(v => !v); setError(''); }} style={{ marginTop: 12, marginBottom: 4, alignSelf: 'center' }}><Text style={styles.link}>{isSignUp ? 'Already have an account? Sign in' : 'Need an account? Sign up'}</Text></Pressable>
          <View style={styles.authDivider}><View style={styles.authDividerLine}/><Text style={styles.caption}>OR</Text><View style={styles.authDividerLine}/></View>
          <Button title={loading ? 'Signing in…' : 'Continue with Google'} icon="logo-google" variant="secondary" disabled={!agree || !request || loading} onPress={() => promptAsync()} style={{ width: '100%' }}/>
          <Text style={[styles.caption, { textAlign: 'center', marginTop: 16 }]}>Your email and real name are not used as your public display name.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

// UI components imported from ./src/components/UI

