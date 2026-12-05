import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Body, Button, Card, Chips, Field, H2, Notice, Screen, Title, useTheme } from '@/ui/kit';

export default function Rooms() {
  const t = useTheme();
  const { user, rooms, selectRoom, reloadMe, signOut } = useSession();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [unlinked, setUnlinked] = useState<{ id: string; name: string }[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const create = () =>
    run('create', async () => {
      const r = await api<{ id: string }>('POST', '/rooms', { name });
      await reloadMe();
      await selectRoom(r.id);
    });

  const lookUp = () =>
    run('look', async () => {
      const r = await api<{ unlinked: { id: string; name: string }[] }>('GET', `/rooms/join/${encodeURIComponent(code.trim())}`);
      setUnlinked(r.unlinked);
      if (r.unlinked.length === 0) await join(null);
    });

  const join = (memberId: string | null) =>
    run('join', async () => {
      const r = await api<{ id: string }>('POST', '/rooms/join', { code, memberId: memberId ?? undefined });
      await reloadMe();
      await selectRoom(r.id);
    });

  return (
    <Screen>
      <Title sub={`Signed in as ${user?.name ?? ''}`}>Your rooms</Title>
      {error && <Notice kind="error">{error}</Notice>}

      {rooms.map((r) => (
        <Pressable key={r.id} onPress={() => selectRoom(r.id)}>
          <Card>
            <Text style={{ color: t.ink, fontSize: 17, fontWeight: '600' }}>{r.name}</Text>
            <Body sub>{r.isAdmin ? 'You are the admin' : 'Member'}</Body>
          </Card>
        </Pressable>
      ))}

      <H2>Join a room</H2>
      <Card>
        <Field label="Invite code" value={code} onChangeText={(v) => (setCode(v.toUpperCase()), setUnlinked(null))} autoCapitalize="characters" placeholder="6 letters from your room admin" />
        {unlinked && unlinked.length > 0 ? (
          <>
            <Body>Are you one of these roommates already added by the admin?</Body>
            <Chips options={unlinked.map((u) => u.id)} selected={pick ? [pick] : []} onToggle={(id) => setPick(pick === id ? null : id)} render={(id) => unlinked.find((u) => u.id === id)!.name} />
            <Button title={pick ? 'Join as this person' : 'Join as a new person'} onPress={() => join(pick)} busy={busy === 'join'} />
          </>
        ) : (
          <Button title="Join" onPress={lookUp} busy={busy === 'look' || busy === 'join'} disabled={code.trim().length < 4} />
        )}
      </Card>

      <H2>Start a new room</H2>
      <Card>
        <Field label="Room name" value={name} onChangeText={setName} placeholder="For example, Room 4B" />
        <Button title="Create room" onPress={create} busy={busy === 'create'} disabled={!name.trim()} />
        <Body sub style={{ marginTop: 8 }}>You become the room admin and get an invite code to share.</Body>
      </Card>

      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </Screen>
  );
}
