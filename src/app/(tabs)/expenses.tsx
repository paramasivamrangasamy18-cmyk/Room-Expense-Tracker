import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { inr, shortDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { EntryInfo } from '@/lib/types';
import { useMonth } from '@/lib/useMonth';
import { MonthNav } from '@/ui/month-nav';
import { Body, Button, Card, Chips, Field, Loading, Notice, Row, Screen, Title, useTheme } from '@/ui/kit';

export default function Expenses() {
  const t = useTheme();
  const { room, roomId, refresh } = useSession();
  const { data, error } = useMonth();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string[]>([]);
  const [who, setWho] = useState<string[]>([]);
  const [undo, setUndo] = useState<EntryInfo | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const nameOf = (id: string | null) => room?.members.find((m) => m.id === id)?.name ?? '';

  const list = (data?.entries ?? []).filter((e) => {
    if (cat.length && !cat.includes(e.category)) return false;
    if (who.length && !(who.includes(e.paidBy ?? '') || e.people.some((p) => who.includes(p)) || (e.isCommon && who.length))) return false;
    if (q && !e.description.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  async function remove(e: EntryInfo) {
    try {
      await api('DELETE', `/rooms/${roomId}/entries/${e.id}`);
      setUndo(e);
      refresh();
    } catch (err: any) {
      setNote(err.message);
    }
  }

  async function restore() {
    if (!undo) return;
    const e = undo;
    setUndo(null);
    try {
      if (e.chargeId) {
        await api('POST', `/rooms/${roomId}/entries/${e.id}/skip`, { skipped: false });
      } else {
        await api('POST', `/rooms/${roomId}/entries`, {
          spentOn: e.spentOn,
          description: e.description,
          category: e.category,
          amount: e.amount,
          isCommon: e.isCommon,
          people: e.people,
          paidBy: e.paidBy ?? undefined,
          paidByFund: e.paidByFund,
        });
      }
      refresh();
    } catch (err: any) {
      setNote(err.message);
    }
  }

  const forText = (e: EntryInfo) =>
    e.isCommon ? 'Common' : e.people.length === 1 ? `For ${nameOf(e.people[0])}` : `${e.people.length} persons · ${inr(Math.floor(e.amount / e.people.length), { decimals: false })} each`;

  return (
    <Screen>
      <Title>Expenses</Title>
      <MonthNav />
      {error && <Notice kind="error">{error}</Notice>}
      {note && <Notice kind="error">{note}</Notice>}
      {undo && (
        <Card style={{ borderColor: t.accent }}>
          <Row>
            <Body style={{ flex: 1 }}>
              {undo.chargeId ? 'Skipped' : 'Deleted'} {undo.description}.
            </Body>
            <Button small title="Undo" onPress={restore} />
          </Row>
        </Card>
      )}
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Search by what was bought" />
      <Chips options={room?.categories ?? []} selected={cat} onToggle={(c) => setCat((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))} />
      <Chips
        options={(room?.members ?? []).map((m) => m.id)}
        selected={who}
        onToggle={(id) => setWho((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))}
        render={(id) => nameOf(id)}
      />
      {!data ? (
        <Loading />
      ) : list.length === 0 ? (
        <Body sub>{data.entries.length ? 'Nothing matches these filters.' : 'No expenses this month yet. Add one from the Add tab.'}</Body>
      ) : (
        list.map((e) => (
          <Pressable key={e.id} onPress={() => router.push({ pathname: '/add', params: { id: e.id, month: e.month } })}>
            <Card style={e.skipped ? { opacity: 0.55 } : undefined}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>
                    {e.description}
                    {e.skipped ? ' (skipped)' : ''}
                  </Text>
                  <Body sub>
                    {shortDate(e.spentOn)} · {e.category} · {e.paidByFund ? 'Room fund' : nameOf(e.paidBy)} paid · {forText(e)}
                  </Body>
                </View>
                <Text style={{ color: t.ink, fontSize: 17, fontWeight: '700' }}>{inr(e.amount)}</Text>
              </Row>
              {!e.skipped && (
                <View style={{ alignItems: 'flex-end', marginTop: 6 }}>
                  <Button small kind="danger" title={e.chargeId ? 'Skip' : 'Delete'} onPress={() => remove(e)} />
                </View>
              )}
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
