import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { inr, monthLabel } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { MonthData } from '@/lib/types';
import { useMonth } from '@/lib/useMonth';
import { Body, Button, Card, H2, Loading, Notice, Row, Screen, useTheme } from '@/ui/kit';
import { MonthNav } from '@/ui/month-nav';

function summaryText(d: MonthData, roomName: string, nameOf: (id: string | null) => string) {
  const s = d.summary;
  const lines = [
    `${roomName}: ${monthLabel(d.month)}`,
    `Common total ${inr(s.commonTotal)}, share ${inr(s.commonShare)} per person` + (s.oddManCount ? ` (Odd man rule, ${s.regularCount} regulars)` : ''),
    '',
    ...s.people.map((p) => `${p.name}: share ${inr(p.totalShare)}, paid ${inr(p.paid)}, ${p.balance >= 0 ? 'gets back' : 'owes'} ${inr(Math.abs(p.balance))}`),
    '',
    s.transfers.length ? 'To settle up:' : 'All settled.',
    ...s.transfers.map((x) => `${nameOf(x.from)} pays ${nameOf(x.to)} ${inr(x.amount)}`),
  ];
  if (d.fund.after || d.fund.before) lines.push('', `Room fund: ${inr(d.fund.after)}`);
  return lines.join('\n');
}

export default function ThisMonth() {
  const t = useTheme();
  const { room, roomId, month, refresh } = useSession();
  const { data, error, reload } = useMonth();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const nameOf = (id: string | null) => room?.members.find((m) => m.id === id)?.name ?? 'Someone';

  async function markPaid(x: { from: string; to: string; amount: number }) {
    const key = `${x.from}-${x.to}`;
    setBusy(key);
    try {
      await api('POST', `/rooms/${roomId}/payments`, { month, ...x });
      refresh();
    } catch (e: any) {
      setNote(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function undoPayment(id: string) {
    await api('DELETE', `/rooms/${roomId}/payments/${id}`).catch((e) => setNote(e.message));
    refresh();
  }

  async function copy() {
    if (!data || !room) return;
    const text = summaryText(data, room.room.name, nameOf);
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(text);
        setNote('Summary copied. Paste it in your room group.');
      } else {
        await Share.share({ message: text });
      }
    } catch {
      setNote('Could not copy the summary on this device.');
    }
  }

  const s = data?.summary;
  const maxAbs = Math.max(1, ...(s?.people.map((p) => Math.abs(p.balance)) ?? [1]));
  const byCat = new Map<string, number>();
  for (const e of data?.entries ?? []) if (!e.skipped) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount);
  const cats = [...byCat].sort((a, b) => b[1] - a[1]);
  const catMax = Math.max(1, ...cats.map((c) => c[1]));
  const total = cats.reduce((a, c) => a + c[1], 0);

  return (
    <Screen>
      <Text style={{ color: t.sub, fontSize: 14, marginBottom: 4 }}>{room?.room.name}</Text>
      <MonthNav />
      {error && <Notice kind="error">{error}</Notice>}
      {note && <Notice>{note}</Notice>}
      {!data ? (
        <Loading />
      ) : (
        <>
          <Card style={{ backgroundColor: t.accent, borderColor: t.accent }}>
            <Text style={{ color: '#FFE9DC', fontSize: 14 }}>Spent this month</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 36, fontWeight: '800', letterSpacing: -1 }}>{inr(total)}</Text>
            <Text style={{ color: '#FFE9DC', fontSize: 14, marginTop: 4 }}>
              Common {inr(s!.commonTotal)} · each pays {inr(s!.commonShare)}
              {s!.oddManCount ? ` (÷ ${s!.regularCount} regulars)` : ''}
            </Text>
          </Card>

          {data.pendingCharges.map((c) => (
            <Pressable key={c.id} onPress={() => router.push({ pathname: '/add', params: { chargeId: c.id } })}>
              <Notice>Enter this month's {c.name} amount. Tap to add it.</Notice>
            </Pressable>
          ))}
          {s!.warnings.map((w) => (
            <Notice key={w} kind="error">{w}</Notice>
          ))}

          <H2>Who owes what</H2>
          {s!.people.length === 0 && <Body sub>Add roommates in the Room tab to start.</Body>}
          {s!.people.map((p) => {
            const owes = p.balance < 0;
            const w = `${Math.round((Math.abs(p.balance) / maxAbs) * 100)}%` as const;
            return (
              <Card key={p.memberId}>
                <Row>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.ink, fontSize: 17, fontWeight: '600' }}>
                      {p.name}
                      {p.oddMan ? <Text style={{ color: t.accent, fontSize: 13 }}>  Odd man</Text> : null}
                    </Text>
                    <Body sub>
                      Share {inr(p.totalShare)} · paid {inr(p.paid)}
                      {!p.inCommon ? ' · not in common this month' : ''}
                    </Body>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: p.balance === 0 ? t.sub : owes ? t.bad : t.good, fontSize: 18, fontWeight: '700' }}>
                      {inr(Math.abs(p.balance))}
                    </Text>
                    <Text style={{ color: t.sub, fontSize: 13 }}>{p.balance === 0 ? 'settled' : owes ? 'owes' : 'gets back'}</Text>
                  </View>
                </Row>
                {p.balance !== 0 && (
                  <View style={[st.track, { backgroundColor: t.chip }]}>
                    <View style={{ width: w, height: '100%', borderRadius: 3, backgroundColor: owes ? t.bad : t.good }} />
                  </View>
                )}
              </Card>
            );
          })}

          <H2>Settle up</H2>
          {s!.transfers.length === 0 && data.payments.length === 0 && <Body sub>Nothing to settle yet.</Body>}
          {s!.transfers.map((x) => (
            <Card key={`${x.from}-${x.to}`}>
              <Row>
                <Body style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700' }}>{nameOf(x.from)}</Text> pays <Text style={{ fontWeight: '700' }}>{nameOf(x.to)}</Text>{' '}
                  {inr(x.amount)}
                  {x.to === s!.fundKeeperId && data.fund.collected > 0 ? ' (includes room fund)' : ''}
                </Body>
                <Button small title="Mark paid" kind="ghost" busy={busy === `${x.from}-${x.to}`} onPress={() => markPaid(x)} />
              </Row>
            </Card>
          ))}
          {data.payments.map((p) => (
            <Row key={p.id} style={{ paddingVertical: 6 }}>
              <Body sub style={{ flex: 1 }}>
                Paid: {nameOf(p.from)} → {nameOf(p.to)} {inr(p.amount)}
              </Body>
              <Button small title="Undo" kind="ghost" onPress={() => undoPayment(p.id)} />
            </Row>
          ))}

          <H2>Room fund</H2>
          <Card>
            <Row>
              <Body style={{ flex: 1 }}>Balance after {monthLabel(month)}</Body>
              <Text style={{ color: t.ink, fontSize: 18, fontWeight: '700' }}>{inr(data.fund.after)}</Text>
            </Row>
            <Body sub>
              Brought forward {inr(data.fund.before)} · from odd men {inr(data.fund.collected)} · spent {inr(data.fund.spent)}
              {s!.fundKeeperId ? ` · held by ${nameOf(s!.fundKeeperId)}` : ''}
            </Body>
          </Card>

          {cats.length > 0 && (
            <>
              <H2>By category</H2>
              <Card>
                {cats.map(([c, v]) => (
                  <View key={c} style={{ marginBottom: 10 }}>
                    <Row>
                      <Body style={{ flex: 1 }}>{c}</Body>
                      <Body>{inr(v)}</Body>
                    </Row>
                    <View style={[st.track, { backgroundColor: t.chip }]}>
                      <View style={{ width: `${Math.round((v / catMax) * 100)}%`, height: '100%', borderRadius: 3, backgroundColor: t.accent }} />
                    </View>
                  </View>
                ))}
              </Card>
            </>
          )}

          <View style={{ gap: 10, marginTop: 16 }}>
            <Button title={Platform.OS === 'web' ? 'Copy summary' : 'Share summary'} kind="ghost" onPress={copy} />
            <Button title="Refresh" kind="ghost" onPress={reload} />
          </View>
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  track: { height: 6, borderRadius: 3, marginTop: 10, overflow: 'hidden' },
});
