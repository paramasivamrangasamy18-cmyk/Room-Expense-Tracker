import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text } from 'react-native';

import { api } from '@/lib/api';
import { addDays, inr, parseRupees, rupeesText, todayIST } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { EntryInfo } from '@/lib/types';
import { Body, Button, Card, Chips, Field, Label, Notice, Row, Screen, Title, Toggle, useTheme } from '@/ui/kit';

const FUND = '__fund__';

export default function AddExpense() {
  const t = useTheme();
  const params = useLocalSearchParams<{ id?: string; month?: string; chargeId?: string; preset?: string }>();
  const { room, roomId, refresh, setMonth } = useSession();
  const editingId = params.id;

  const activeMembers = useMemo(() => (room?.members ?? []).filter((m) => !m.leftOn || m.leftOn >= todayIST()), [room]);
  const categories = room?.categories ?? [];

  const [spentOn, setSpentOn] = useState(todayIST());
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Grocery');
  const [amountText, setAmountText] = useState('');
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [isCommon, setIsCommon] = useState(true);
  const [people, setPeople] = useState<string[]>([]);
  const [chargeId, setChargeId] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  function reset() {
    setSpentOn(todayIST());
    setDescription('');
    setCategory('Grocery');
    setAmountText('');
    setPaidBy(room?.myMemberId ?? null);
    setIsCommon(true);
    setPeople(activeMembers.map((m) => m.id));
    setChargeId(null);
    setSkipped(false);
  }

  // Defaults once the room is loaded.
  useEffect(() => {
    if (!room || editingId) return;
    setPaidBy((p) => p ?? room.myMemberId);
    setPeople((p) => (p.length ? p : activeMembers.map((m) => m.id)));
  }, [room, editingId, activeMembers]);

  // Daily food shortcut and monthly charges with a varying amount.
  useEffect(() => {
    if (!room) return;
    if (params.preset === 'food') {
      setCategory('Daily food');
      setDescription('Food');
      setIsCommon(false);
    }
    if (params.chargeId) {
      const c = room.charges.find((x) => x.id === params.chargeId);
      if (c) {
        setChargeId(c.id);
        setDescription(c.name);
        setCategory(c.category);
        setPaidBy(c.paidBy);
        setIsCommon(true);
      }
    }
  }, [params.preset, params.chargeId, room]);

  // Load an entry to edit.
  useEffect(() => {
    if (!editingId || !params.month || !roomId) return;
    api<{ entries: EntryInfo[] }>('GET', `/rooms/${roomId}/months/${params.month}`).then((d) => {
      const e = d.entries.find((x) => x.id === editingId);
      if (!e) return setError('This entry no longer exists.');
      setSpentOn(e.spentOn);
      setDescription(e.description);
      setCategory(e.category);
      setAmountText(rupeesText(e.amount));
      setPaidBy(e.paidByFund ? FUND : e.paidBy);
      setIsCommon(e.isCommon);
      setPeople(e.people);
      setChargeId(e.chargeId);
      setSkipped(e.skipped);
    });
  }, [editingId, params.month, roomId]);

  const amount = parseRupees(amountText);
  const preview = (() => {
    if (!amount) return null;
    if (paidBy === FUND) return `Paid from the room fund. No one is charged.`;
    if (isCommon) return `Shared by the whole room with the monthly common split.`;
    if (!people.length) return 'Tick who it was for.';
    return `${inr(Math.floor(amount / people.length), { decimals: false })} each for ${people.length} ${people.length === 1 ? 'person' : 'persons'}.`;
  })();

  async function save() {
    setError(null);
    setSaved(null);
    if (!description.trim()) return setError('Say what it was for.');
    if (!amount) return setError('Enter the amount in rupees.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) return setError('Date must look like 2026-12-05.');
    if (!paidBy) return setError('Choose who paid.');
    if (!isCommon && !people.length) return setError('Tick at least one person.');
    const body = {
      spentOn,
      description,
      category,
      amount,
      isCommon,
      people: isCommon ? [] : people,
      paidBy: paidBy === FUND ? undefined : paidBy,
      paidByFund: paidBy === FUND,
      chargeId: chargeId ?? undefined,
      skipped,
    };
    setBusy(true);
    try {
      if (editingId) await api('PUT', `/rooms/${roomId}/entries/${editingId}`, body);
      else await api('POST', `/rooms/${roomId}/entries`, body);
      refresh();
      setMonth(spentOn.slice(0, 7));
      if (editingId || chargeId) {
        router.replace('/expenses');
      } else {
        setSaved(`Saved ${description} for ${inr(amount)}.`);
        const keep = { paidBy, category, isCommon, people, spentOn };
        reset();
        // Keep the choices people usually repeat for the next entry.
        setPaidBy(keep.paidBy);
        setCategory(keep.category);
        setIsCommon(keep.isCommon);
        setPeople(keep.people);
        setSpentOn(keep.spentOn);
        if (keep.category === 'Daily food') setDescription('Food');
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id: string) => (id === FUND ? 'Room fund' : room?.members.find((m) => m.id === id)?.name ?? '');
  const payers = [...activeMembers.map((m) => m.id), FUND];

  return (
    <Screen>
      <Title sub={editingId ? 'Change and save.' : 'Record something the room bought.'}>{editingId ? 'Edit expense' : 'Add expense'}</Title>
      {!editingId && (
        <Row style={{ marginBottom: 14 }}>
          <Button small kind="ghost" title="Daily food" onPress={() => router.setParams({ preset: 'food' })} />
          <Button small kind="ghost" title="Clear" onPress={() => (router.setParams({ preset: '', chargeId: '' }), reset())} />
        </Row>
      )}
      {saved && <Notice kind="good">{saved}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <Card>
        <Field label="What" value={description} onChangeText={setDescription} placeholder="Rice, vegetables, dinner..." />
        <Field label="Amount (₹)" value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" placeholder="0" />
        <Field label="Date" value={spentOn} onChangeText={setSpentOn} placeholder="YYYY-MM-DD" autoCapitalize="none" />
        <Row style={{ marginTop: -6, marginBottom: 14 }}>
          <Button small kind="ghost" title="Today" onPress={() => setSpentOn(todayIST())} />
          <Button small kind="ghost" title="Yesterday" onPress={() => setSpentOn(addDays(todayIST(), -1))} />
        </Row>

        <Label>Category</Label>
        <Chips options={categories} selected={[category]} onToggle={setCategory} />

        <Label>Paid by</Label>
        <Chips options={payers} selected={paidBy ? [paidBy] : []} onToggle={setPaidBy} render={nameOf} />

        <Toggle
          label="Common"
          value={isCommon}
          onChange={setIsCommon}
          hint={isCommon ? 'Shared by the whole room (Odd man rule applies).' : 'Only the people ticked below share it.'}
        />
        {!isCommon && (
          <>
            <Label>For whom</Label>
            <Chips
              options={activeMembers.map((m) => m.id)}
              selected={people}
              onToggle={(id) => setPeople((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
              render={nameOf}
            />
            <Row style={{ marginTop: -6, marginBottom: 14 }}>
              <Button small kind="ghost" title="Everyone" onPress={() => setPeople(activeMembers.map((m) => m.id))} />
              <Button small kind="ghost" title="No one" onPress={() => setPeople([])} />
            </Row>
          </>
        )}
        {editingId && chargeId && (
          <Toggle label="Skip this month" value={skipped} onChange={setSkipped} hint="Leaves this monthly charge out of this month only." />
        )}
        {preview && (
          <Text style={{ color: t.sub, fontSize: 15, marginBottom: 14 }}>{preview}</Text>
        )}
        <Button title={editingId ? 'Save changes' : 'Save'} onPress={save} busy={busy} />
        {editingId && <Button title="Cancel" kind="ghost" onPress={() => router.replace('/expenses')} />}
      </Card>
      {!activeMembers.length && <Body sub>Add roommates in the Room tab first.</Body>}
    </Screen>
  );
}
