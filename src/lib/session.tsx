import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api, setToken, setUnauthorizedHandler } from './api';
import { todayIST } from './format';
import type { RoomDetail } from './types';

type User = { id: string; name: string; email: string };
type RoomSummary = { id: string; name: string; isAdmin: boolean; memberId: string };

type Session = {
  ready: boolean;
  user: User | null;
  rooms: RoomSummary[];
  roomId: string | null;
  room: RoomDetail | null;
  month: string;
  revision: number;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  selectRoom: (id: string | null) => Promise<void>;
  setMonth: (m: string) => void;
  /** Call after any change so every screen reloads its data. */
  refresh: () => void;
  reloadMe: () => Promise<RoomSummary[]>;
};

const Ctx = createContext<Session | null>(null);
const TOKEN_KEY = 'room-expense.token';
const ROOM_KEY = 'room-expense.room';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const [revision, setRevision] = useState(0);

  const signOut = useCallback(async () => {
    setToken(null);
    setUser(null);
    setRooms([]);
    setRoomId(null);
    setRoom(null);
    await AsyncStorage.multiRemove([TOKEN_KEY, ROOM_KEY]);
  }, []);

  const reloadMe = useCallback(async () => {
    const me = await api<{ user: User; rooms: RoomSummary[] }>('GET', '/me');
    setUser(me.user);
    setRooms(me.rooms);
    return me.rooms;
  }, []);

  const selectRoom = useCallback(async (id: string | null) => {
    setRoomId(id);
    setRoom(null);
    if (id) await AsyncStorage.setItem(ROOM_KEY, id);
    else await AsyncStorage.removeItem(ROOM_KEY);
  }, []);

  const signIn = useCallback(
    async (token: string) => {
      setToken(token);
      await AsyncStorage.setItem(TOKEN_KEY, token);
      const list = await reloadMe();
      const saved = await AsyncStorage.getItem(ROOM_KEY);
      const pick = list.find((r) => r.id === saved) ?? (list.length === 1 ? list[0] : null);
      await selectRoom(pick?.id ?? null);
    },
    [reloadMe, selectRoom],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (token) await signIn(token);
      } catch {
        // Saved sign-in no longer works; show the sign-in screen.
      } finally {
        setReady(true);
      }
    })();
  }, [signIn, signOut]);

  // Room details (members, charges) reload whenever the room or revision changes.
  useEffect(() => {
    if (!roomId) return;
    let live = true;
    api<RoomDetail>('GET', `/rooms/${roomId}`)
      .then((r) => live && setRoom(r))
      .catch(() => live && setRoom(null));
    return () => {
      live = false;
    };
  }, [roomId, revision]);

  const value = useMemo<Session>(
    () => ({
      ready,
      user,
      rooms,
      roomId,
      room,
      month,
      revision,
      signIn,
      signOut,
      selectRoom,
      setMonth,
      refresh: () => setRevision((r) => r + 1),
      reloadMe,
    }),
    [ready, user, rooms, roomId, room, month, revision, signIn, signOut, selectRoom, reloadMe],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
