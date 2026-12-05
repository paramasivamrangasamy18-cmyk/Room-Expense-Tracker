import { Pressable, StyleSheet, Text } from 'react-native';

import { monthLabel } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Row, useTheme } from '@/ui/kit';

export function MonthNav() {
  const t = useTheme();
  const { month, setMonth } = useSession();
  const step = (d: number) => {
    const [y, m] = month.split('-').map(Number);
    const n = new Date(Date.UTC(y, m - 1 + d, 1));
    setMonth(n.toISOString().slice(0, 7));
  };
  const arrow = (label: string, d: number) => (
    <Pressable accessibilityLabel={d < 0 ? 'Previous month' : 'Next month'} onPress={() => step(d)} style={[s.arrow, { borderColor: t.line }]}>
      <Text style={{ color: t.ink, fontSize: 18 }}>{label}</Text>
    </Pressable>
  );
  return (
    <Row style={{ marginBottom: 14 }}>
      {arrow('‹', -1)}
      <Text style={{ flex: 1, textAlign: 'center', color: t.ink, fontSize: 20, fontWeight: '700' }}>{monthLabel(month)}</Text>
      {arrow('›', 1)}
    </Row>
  );
}

const s = StyleSheet.create({
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
