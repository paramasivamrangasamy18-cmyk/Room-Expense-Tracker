import { useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';

import { api } from '@/lib/api';
import { inr, monthLabel, parseRupees, rupeesText, todayIST } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { ChargeInfo, MemberInfo } from '@/lib/types';
import { Body, Button, Card, Chips, Field, H2, Label, Loading, Notice, Row, Screen, Title, Toggle, useTheme } from '@/ui/kit';

function currentAmount(c: ChargeInfo, month: string) {
  let a: number | null = null;
  for (const x of c.amounts) if (x.fromMonth <= month) a = x.amount;
  return a;
}

export default function RoomScreen() {
  const t = useTheme();
  const { room, roomId, refresh, selectRoom, signOut, user, rooms } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // New member form
  const [mName, setMName] = useState('');
  const [mJoined, setMJoined] = useState(todayIST());
  // Member being edited
  const [editM, setEditM] = useState<MemberInfo | null>(null);
  // New charge form
  const [cName, setCName] = useState('');
  const [cCat, setCCat] = useState('Rent');
  const [cAmount, setCAmount] = useState('');
  const [cVaries, setCVaries] = useState(false);
  const [cPaidBy, setCPaidBy] = useState<string | null>(null);
  const [cStart, setCStart] = useState(todayIST().slice(0, 7));
  // Charge amount change
  const [editC, setEditC] = useState<ChargeInfo | null>(null);
  const [newAmount, setNewAmount] = useState('');
  const [fromMonth, setFromMonth] = useState(todayIST().slice(0, 7));

  if (!room) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  const admin = room.isAdmin;
  const nameOf = (id: string | null) => room.members.find((m) => m.id === id)?.name ?? 'No one';
  const thisMonth = todayIST().slice(0, 7);

  async function run(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setError(null);
    setNote(null);
    try {
      await fn();
      refresh();
      if (done) setNote(done);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function shareCode() {
    const text = `Join our room "${room!.room.name}" in Room Expenses with invite code ${room!.room.inviteCode}`;
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(text);
        setNote('Invite copied.');
      } else await Share.share({ message: text });
    } catch {
      setNote(`Invite code: ${room!.room.inviteCode}`);
    }
  }

  return (
    <Screen>
      <Title sub={admin ? 'You are the room admin.' : 'Only the room admin can change these settings.'}>{room.room.name}</Title>
      {error && <Notice kind="error">{error}</Notice>}
      {note && <Notice kind="good">{note}</Notice>}

      {admin && room.room.inviteCode && (
        <Card>
          <Label>Invite code</Label>
          <Text style={{ color: t.ink, fontSize: 28, fontWeight: '800', letterSpacing: 4 }}>{room.room.inviteCode}</Text>
          <Body sub>Roommates enter this code after they create an account.</Body>
          <Row style={{ marginTop: 10 }}>
            <Button small title="Share invite" onPress={shareCode} />
            <Button
              small
              kind="ghost"
              title="New code"
              busy={busy === 'code'}
              onPress={() => run('code', () => api('POST', `/rooms/${roomId}/invite/reset`), 'New invite code made. The old one no longer works.')}
            />
          </Row>
        </Card>
      )}

      <H2>Roommates</H2>
      {room.members.map((m) =>
        editM?.id === m.id ? (
          <Card key={m.id} style={{ borderColor: t.accent }}>
            <Field label="Name" value={editM.name} onChangeText={(name) => setEditM({ ...editM, name })} />
            <Field label="Moved in" value={editM.joinedOn} onChangeText={(joinedOn) => setEditM({ ...editM, joinedOn })} hint="Rent and common charges start from the first full month." />
            <Field
              label="Moved out (leave empty if still here)"
              value={editM.leftOn ?? ''}
              onChangeText={(v) => setEditM({ ...editM, leftOn: v || null })}
              placeholder="YYYY-MM-DD"
            />
            <Toggle
              label="Odd man"
              value={editM.oddMan}
              onChange={(oddMan) => setEditM({ ...editM, oddMan })}
              hint="Pays common total ÷ regular members. The extra goes to the room fund."
            />
            <Row>
              <Button
                small
                title="Save"
                busy={busy === 'm-save'}
                onPress={() =>
                  run('m-save', async () => {
                    await api('PATCH', `/rooms/${roomId}/members/${m.id}`, {
                      name: editM.name,
                      joinedOn: editM.joinedOn,
                      leftOn: editM.leftOn,
                      oddMan: editM.oddMan,
                    });
                    setEditM(null);
                  })
                }
              />
              <Button small kind="ghost" title="Cancel" onPress={() => setEditM(null)} />
              {m.id !== room.myMemberId && (
                <Button
                  small
                  kind="danger"
                  title="Remove"
                  busy={busy === 'm-del'}
                  onPress={() => run('m-del', async () => (await api('DELETE', `/rooms/${roomId}/members/${m.id}`), setEditM(null)))}
                />
              )}
            </Row>
          </Card>
        ) : (
          <Card key={m.id}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>
                  {m.name}
                  {m.oddMan ? <Text style={{ color: t.accent, fontSize: 13 }}>  Odd man</Text> : null}
                </Text>
                <Body sub>
                  Moved in {m.joinedOn}
                  {m.leftOn ? ` · moved out ${m.leftOn}` : ''}
                  {m.hasAccount ? '' : ' · no app account yet'}
                  {room.room.fundKeeperId === m.id ? ' · holds room fund' : ''}
                </Body>
              </View>
              {admin && <Button small kind="ghost" title="Edit" onPress={() => setEditM(m)} />}
            </Row>
          </Card>
        ),
      )}

      {admin && (
        <Card>
          <Label>Add a roommate</Label>
          <Field label="Name" value={mName} onChangeText={setMName} />
          <Field label="Moved in" value={mJoined} onChangeText={setMJoined} placeholder="YYYY-MM-DD" hint="They can link this name to their own account when they join with the code." />
          <Button
            title="Add roommate"
            disabled={!mName.trim()}
            busy={busy === 'm-add'}
            onPress={() =>
              run('m-add', async () => {
                await api('POST', `/rooms/${roomId}/members`, { name: mName, joinedOn: mJoined });
                setMName('');
              }, `${mName} added.`)
            }
          />
        </Card>
      )}

      {admin && (
        <>
          <Label>Room fund held by</Label>
          <Chips
            options={room.members.filter((m) => !m.leftOn).map((m) => m.id)}
            selected={room.room.fundKeeperId ? [room.room.fundKeeperId] : []}
            onToggle={(id) => run('keeper', () => api('PATCH', `/rooms/${roomId}`, { fundKeeperId: id }))}
            render={nameOf}
          />
        </>
      )}

      <H2>Common monthly charges</H2>
      <Body sub style={{ marginBottom: 10 }}>Added automatically on the 1st of each month and split with the common rule.</Body>
      {room.charges.length === 0 && <Body sub>No monthly charges yet.</Body>}
      {room.charges.map((c) => {
        const amt = currentAmount(c, thisMonth);
        const ended = c.endMonth && c.endMonth < thisMonth;
        return (
          <Card key={c.id} style={ended ? { opacity: 0.6 } : undefined}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{c.name}</Text>
                <Body sub>
                  {c.varies ? 'Amount varies each month' : amt !== null ? `${inr(amt)} a month` : `Starts ${monthLabel(c.startMonth)}`} · paid by {nameOf(c.paidBy)}
                  {c.endMonth ? ` · until ${monthLabel(c.endMonth)}` : ''}
                </Body>
                {c.amounts.length > 1 && (
                  <Body sub>History: {c.amounts.map((a) => `${inr(a.amount)} from ${monthLabel(a.fromMonth)}`).join(', ')}</Body>
                )}
              </View>
              {admin && !c.varies && (
                <Button
                  small
                  kind="ghost"
                  title="Change"
                  onPress={() => {
                    setEditC(c);
                    setNewAmount(amt !== null ? rupeesText(amt) : '');
                    setFromMonth(thisMonth);
                  }}
                />
              )}
            </Row>
            {admin && editC?.id === c.id && (
              <View style={{ marginTop: 12 }}>
                <Field label="New amount (₹ a month)" value={newAmount} onChangeText={setNewAmount} keyboardType="decimal-pad" />
                <Field label="From which month?" value={fromMonth} onChangeText={setFromMonth} placeholder="YYYY-MM" hint="Earlier months keep the old amount." />
                <Row>
                  <Button
                    small
                    title="Save"
                    busy={busy === 'c-amt'}
                    onPress={() => {
                      const p = parseRupees(newAmount);
                      if (p === null) return setError('Enter the new amount in rupees.');
                      run('c-amt', async () => {
                        await api('POST', `/rooms/${roomId}/charges/${c.id}/amounts`, { fromMonth, amount: p });
                        setEditC(null);
                      }, `${c.name} is now ${inr(p)} from ${monthLabel(fromMonth)}.`);
                    }}
                  />
                  <Button small kind="ghost" title="Cancel" onPress={() => setEditC(null)} />
                  <Button
                    small
                    kind="danger"
                    title={c.endMonth ? 'Restart' : 'Stop after last month'}
                    onPress={() => {
                      const [y, m] = thisMonth.split('-').map(Number);
                      const last = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
                      run('c-end', async () => {
                        await api('PATCH', `/rooms/${roomId}/charges/${c.id}`, { endMonth: c.endMonth ? null : last });
                        setEditC(null);
                      });
                    }}
                  />
                </Row>
              </View>
            )}
          </Card>
        );
      })}

      {admin && (
        <Card>
          <Label>Add a monthly charge</Label>
          <Field label="Name" value={cName} onChangeText={setCName} placeholder="Rent, Wi-Fi, Maid, Electricity..." />
          <Chips options={['Rent', 'Utilities', 'Room things', 'Other']} selected={[cCat]} onToggle={setCCat} />
          <Toggle label="Amount varies each month" value={cVaries} onChange={setCVaries} hint="For bills like electricity. The app asks for the amount each month." />
          {!cVaries && <Field label="Amount (₹ a month)" value={cAmount} onChangeText={setCAmount} keyboardType="decimal-pad" />}
          <Label>Paid by</Label>
          <Chips options={room.members.filter((m) => !m.leftOn).map((m) => m.id)} selected={cPaidBy ? [cPaidBy] : []} onToggle={setCPaidBy} render={nameOf} />
          <Field label="Applies from" value={cStart} onChangeText={setCStart} placeholder="YYYY-MM" />
          <Button
            title="Add charge"
            busy={busy === 'c-add'}
            disabled={!cName.trim() || !cPaidBy}
            onPress={() => {
              const p = cVaries ? null : parseRupees(cAmount);
              if (!cVaries && p === null) return setError('Enter the monthly amount in rupees.');
              run('c-add', async () => {
                await api('POST', `/rooms/${roomId}/charges`, { name: cName, category: cCat, amount: p ?? undefined, varies: cVaries, paidBy: cPaidBy, startMonth: cStart });
                setCName('');
                setCAmount('');
              }, `${cName} added.`);
            }}
          />
        </Card>
      )}

      <H2>Account</H2>
      <Body sub>Signed in as {user?.name} ({user?.email})</Body>
      <View style={{ gap: 10, marginTop: 12 }}>
        <Button kind="ghost" title={rooms.length > 1 ? 'Switch room' : 'Join or create another room'} onPress={() => selectRoom(null)} />
        <Button kind="danger" title="Sign out" onPress={signOut} />
      </View>
    </Screen>
  );
}
