'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createResolveSocket, type ResolveSocket } from '@/lib/socket';
import type { ConnectionState } from '@/components/ConnectionPill';

function subscribeToSocket(
  socket: ResolveSocket | null,
  onStoreChange: () => void,
): () => void {
  if (!socket) {
    return () => undefined;
  }

  const notify = () => onStoreChange();
  socket.on('connect', notify);
  socket.on('disconnect', notify);
  socket.on('connect_error', notify);
  socket.io.on('reconnect_attempt', notify);
  return () => {
    socket.off('connect', notify);
    socket.off('disconnect', notify);
    socket.off('connect_error', notify);
    socket.io.off('reconnect_attempt', notify);
  };
}

function readConnection(socket: ResolveSocket | null): ConnectionState {
  if (!socket) {
    return 'offline';
  }
  if (socket.connected) {
    return 'live';
  }
  return socket.active ? 'reconnecting' : 'connecting';
}

export function useResolveSocket(token: string | null): {
  socket: ResolveSocket | null;
  connection: ConnectionState;
} {
  const socket = useMemo(
    () => (token ? createResolveSocket({ token, autoConnect: false }) : null),
    [token],
  );

  useEffect(() => {
    if (!socket) {
      return;
    }
    socket.connect();
    return () => {
      socket.disconnect();
    };
  }, [socket]);

  const connection = useSyncExternalStore(
    (onStoreChange) => subscribeToSocket(socket, onStoreChange),
    () => readConnection(socket),
    (): ConnectionState => 'offline',
  );

  return { socket, connection };
}
