import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const light = {
  bg: '#FBF7F0',
  card: '#FFFFFF',
  ink: '#1D1B16',
  sub: '#6B655A',
  line: '#E8E1D4',
  accent: '#C2410C', // terracotta: the room's walls and floor tiles
  accentSoft: '#FDE7DA',
  good: '#15803D',
  goodSoft: '#DCFCE7',
  bad: '#B91C1C',
  badSoft: '#FEE2E2',
  chip: '#F1EBE0',
};
const dark: typeof light = {
  bg: '#14120F',
  card: '#1F1C18',
  ink: '#F5F0E8',
  sub: '#A9A194',
  line: '#34302A',
  accent: '#FB8B5B',
  accentSoft: '#3A2418',
  good: '#4ADE80',
  goodSoft: '#16301F',
  bad: '#F87171',
  badSoft: '#3A1A1A',
  chip: '#2A2621',
};

export type Theme = typeof light;
export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const t = useTheme();
  const inner = <View style={s.inner}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={[s.title, { color: t.ink }]}>{children}</Text>
      {sub ? <Text style={{ color: t.sub, fontSize: 15, marginTop: 4 }}>{sub}</Text> : null}
    </View>
  );
}

export function H2({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={s.h2row}>
      <Text style={[s.h2, { color: t.ink }]}>{children}</Text>
      {right}
    </View>
  );
}

export function Body({ children, sub, style }: { children: ReactNode; sub?: boolean; style?: object }) {
  const t = useTheme();
  return <Text style={[{ color: sub ? t.sub : t.ink, fontSize: 15, lineHeight: 21 }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : 'transparent';
  const fg = kind === 'primary' ? '#FFFFFF' : kind === 'danger' ? t.bad : t.accent;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: bg, borderColor: kind === 'primary' ? t.accent : t.line, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[s.label, { color: t.sub }]}>{label}</Text>
      <TextInput
        placeholderTextColor={t.sub}
        {...props}
        style={[s.input, { color: t.ink, backgroundColor: t.card, borderColor: t.line }, props.style]}
      />
      {hint ? <Text style={{ color: t.sub, fontSize: 13, marginTop: 4 }}>{hint}</Text> : null}
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[s.label, { color: t.sub }]}>{children}</Text>;
}

export function Chips<T extends string>({
  options,
  selected,
  onToggle,
  render,
}: {
  options: readonly T[];
  selected: readonly T[];
  onToggle: (v: T) => void;
  render?: (v: T) => string;
}) {
  const t = useTheme();
  return (
    <View style={s.chips}>
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <Pressable
            key={o}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(o)}
            style={[s.chip, { backgroundColor: on ? t.accent : t.chip, borderColor: on ? t.accent : t.line }]}>
            <Text style={{ color: on ? '#FFFFFF' : t.ink, fontSize: 15, fontWeight: on ? '600' : '400' }}>
              {render ? render(o) : o}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const t = useTheme();
  return (
    <View style={[s.toggle, { borderColor: t.line }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{label}</Text>
        {hint ? <Text style={{ color: t.sub, fontSize: 13, marginTop: 2 }}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.line }} thumbColor="#FFFFFF" />
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>;
}

export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' | 'good' }) {
  const t = useTheme();
  const bg = kind === 'error' ? t.badSoft : kind === 'good' ? t.goodSoft : t.accentSoft;
  const fg = kind === 'error' ? t.bad : kind === 'good' ? t.good : t.ink;
  return (
    <View style={[s.notice, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={t.accent} />
    </View>
  );
}

const s = StyleSheet.create({
  scroll: { flexGrow: 1, paddingBottom: 110 },
  inner: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 16, flex: 1 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  h2row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  h2: { fontSize: 19, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  btn: { minHeight: 48, borderRadius: 12, borderWidth: 1, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  btnSmall: { minHeight: 38, paddingHorizontal: 12, borderRadius: 10 },
  btnText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, justifyContent: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 12, marginBottom: 14 },
  notice: { borderRadius: 12, padding: 12, marginBottom: 12 },
});
