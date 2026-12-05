import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Body, Button, Card, Field, Notice, Screen, Title, useTheme } from '@/ui/kit';

export default function Login() {
  const t = useTheme();
  const { signIn } = useSession();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const res = await api<{ token: string }>('POST', path, mode === 'login' ? { email, password } : { name, email, password });
      await signIn(res.token);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Title sub="Rent, groceries and daily food, split fairly every month.">Room Expenses</Title>
      <Card>
        {mode === 'register' && (
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" placeholder="As your roommates call you" />
        )}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          hint={mode === 'register' ? 'At least 8 characters' : undefined}
          onSubmitEditing={submit}
        />
        {error && <Notice kind="error">{error}</Notice>}
        <Button title={mode === 'login' ? 'Sign in' : 'Create account'} onPress={submit} busy={busy} />
      </Card>
      <Pressable onPress={() => setMode(mode === 'login' ? 'register' : 'login')} style={{ padding: 14, alignItems: 'center' }}>
        <Body sub>
          {mode === 'login' ? 'New here? ' : 'Already have an account? '}
          <Text style={{ color: t.accent, fontWeight: '600' }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Text>
        </Body>
      </Pressable>
    </Screen>
  );
}
