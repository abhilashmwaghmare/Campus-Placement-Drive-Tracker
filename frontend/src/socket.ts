import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { AuditEvent, PlacementDrive, StudentApplication } from './types';

export interface SocketHandlers {
  onDriveCreated: (drive: PlacementDrive) => void;
  onDriveUpdated: (drive: PlacementDrive) => void;
  onApplicationCreated: (driveId: string, application: StudentApplication) => void;
  onApplicationUpdated: (driveId: string, application: StudentApplication) => void;
  onWorkerEvent: (event: AuditEvent) => void;
}

export function usePlacementSocket(handlers: SocketHandlers): {
  connected: boolean;
  replicaId: string | null;
} {
  const [connected, setConnected] = useState(false);
  const [replicaId, setReplicaId] = useState<string | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const wsBase = import.meta.env.VITE_WS_URL ?? undefined;
    const socket: Socket = io(wsBase, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('system:welcome', (payload: { replicaId: string }) => {
      setReplicaId(payload.replicaId);
    });

    socket.on('drive:created', (payload: { drive: PlacementDrive }) => {
      handlersRef.current.onDriveCreated(payload.drive);
    });

    socket.on('drive:updated', (payload: { drive: PlacementDrive }) => {
      handlersRef.current.onDriveUpdated(payload.drive);
    });

    socket.on(
      'application:created',
      (payload: { driveId: string; application: StudentApplication }) => {
        handlersRef.current.onApplicationCreated(payload.driveId, payload.application);
      },
    );

    socket.on(
      'application:updated',
      (payload: { driveId: string; application: StudentApplication }) => {
        handlersRef.current.onApplicationUpdated(payload.driveId, payload.application);
      },
    );

    socket.on('worker:event', (payload: { auditEvent: AuditEvent }) => {
      handlersRef.current.onWorkerEvent(payload.auditEvent);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return { connected, replicaId };
}
