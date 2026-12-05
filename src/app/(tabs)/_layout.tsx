import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/ui/kit';

function TabButton({ label, isFocused, ref: _ref, ...props }: TabTriggerSlotProps & { label: string }) {
  const t = useTheme();
  return (
    <Pressable {...props} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: isFocused }}>
      <View style={[s.pill, isFocused && { backgroundColor: t.accentSoft }]}>
        <Text style={{ color: isFocused ? t.accent : t.sub, fontSize: 14, fontWeight: isFocused ? '700' : '500' }}>{label}</Text>
      </View>
    </Pressable>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList style={[s.bar, { backgroundColor: t.card, borderTopColor: t.line, paddingBottom: Math.max(insets.bottom, 8) }]}>
        <TabTrigger name="index" href="/" asChild>
          <TabButton label="Month" />
        </TabTrigger>
        <TabTrigger name="add" href="/add" asChild>
          <TabButton label="Add" />
        </TabTrigger>
        <TabTrigger name="expenses" href="/expenses" asChild>
          <TabButton label="Expenses" />
        </TabTrigger>
        <TabTrigger name="room" href="/room" asChild>
          <TabButton label="Room" />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8, paddingHorizontal: 6, justifyContent: 'center' },
  tab: { flex: 1, maxWidth: 180, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
});
