import type { Server as HttpServer } from 'node:http';
import type { Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyAccessToken } from './middleware/auth.js';

export interface RealtimeMessageEvent {
  type: 'message_created' | 'resource_created' | 'member_joined';
  communityId: string;
  payload: unknown;
}

class CommunityRealtimeHub {
  private wsSubscriptions = new Map<string, Set<WebSocket>>();
  private sseClients = new Map<string, Set<Response>>();

  attachWebSocketServer(server: HttpServer): WebSocketServer {
    const wss = new WebSocketServer({ server, path: '/ws' });

    wss.on('connection', (ws, req) => {
      try {
        const url = new URL(req.url || '/ws', 'http://localhost');
        const communityId = url.searchParams.get('communityId');
        const token = url.searchParams.get('token');

        if (!communityId || !token) {
          ws.close(4001, 'Missing communityId or token');
          return;
        }

        verifyAccessToken(token);

        let set = this.wsSubscriptions.get(communityId);
        if (!set) {
          set = new Set();
          this.wsSubscriptions.set(communityId, set);
        }
        set.add(ws);

        ws.send(JSON.stringify({ type: 'connected', communityId }));

        ws.on('close', () => {
          set?.delete(ws);
          if (set && set.size === 0) {
            this.wsSubscriptions.delete(communityId);
          }
        });
      } catch {
        ws.close(4003, 'Invalid authentication token');
      }
    });

    return wss;
  }

  registerSseClient(communityId: string, res: Response): () => void {
    let set = this.sseClients.get(communityId);
    if (!set) {
      set = new Set();
      this.sseClients.set(communityId, set);
    }
    set.add(res);

    return () => {
      set?.delete(res);
      if (set && set.size === 0) {
        this.sseClients.delete(communityId);
      }
    };
  }

  broadcast(event: RealtimeMessageEvent): void {
    const data = JSON.stringify(event);

    const wsSet = this.wsSubscriptions.get(event.communityId);
    if (wsSet) {
      for (const client of wsSet) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(data);
        }
      }
    }

    const sseSet = this.sseClients.get(event.communityId);
    if (sseSet) {
      for (const res of sseSet) {
        res.write(`event: ${event.type}\ndata: ${data}\n\n`);
      }
    }
  }
}

export const realtimeHub = new CommunityRealtimeHub();
