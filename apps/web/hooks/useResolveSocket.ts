'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createResolveSocket, type ResolveSocket } from '@/lib/socket';
import type { ConnectionState } from '@/components/ConnectionPill';
import { API_WAKE_TIMEOUT_MS, noteApiUnreachable } from '@/lib/api-connection';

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

function readConnection(
  socket: ResolveSocket | null,
  timedOut: boolean,
): ConnectionState {
  if (!socket) {
    return 'offline';
  }
  if (socket.connected) {
    return 'live';
  }
  if (timedOut) {
    return 'timed_out';
  }
  return socket.active ? 'reconnecting' : 'connecting';
}

export function useResolveSocket(token: string | null): {
  socket: ResolveSocket | null;
  connection: ConnectionState;
  retry: () => void;
} {
  const socket = useMemo(
    () => (token ? createResolveSocket({ token, autoConnect: false }) : null),
    [token],
  );
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!socket) {
      return;
    }

    let timer: number | undefined;
    const armWakeTimer = () => {
      if (timer !== undefined) {
        return;
      }
      timer = window.setTimeout(() => {
        setTimedOut(true);
        timer = undefined;
      }, API_WAKE_TIMEOUT_MS);
    };
    const clearWakeTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const onConnect = () => {
      setTimedOut(false);
      clearWakeTimer();
    };
    const onDisconnect = () => {
      noteApiUnreachable();
      armWakeTimer();
    };
    const onError = () => {
      noteApiUnreachable();
      armWakeTimer();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onError);
    armWakeTimer();
    socket.connect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
      clearWakeTimer();
      socket.disconnect();
    };
  }, [socket]);

  const connection = useSyncExternalStore(
    (onStoreChange) => subscribeToSocket(socket, onStoreChange),
    () => readConnection(socket, timedOut),
    (): ConnectionState => 'offline',
  );

  const retry = useCallback(() => {
    if (!socket) {
      return;
    }
    setTimedOut(false);
    socket.connect();
  }, [socket]);

  return { socket, connection, retry };
}
