import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { config } from '../config.js';
import { logActivity } from '../services/activityService.js';
import { getWorkspaceOwner, verifyMcpCredential } from '../services/authService.js';
import { createScopeDeskMcpServer } from '../mcp/server.js';

interface McpSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  lastUsedAt: number;
}

const sessions = new Map<string, McpSession>();
const SESSION_IDLE_MS = 2 * 60 * 60 * 1000;

const cleanupTimer = setInterval(() => {
  const cutoff = Date.now() - SESSION_IDLE_MS;
  for (const [sessionId, session] of sessions.entries()) {
    if (session.lastUsedAt < cutoff) {
      sessions.delete(sessionId);
      void session.transport.close().catch(() => {});
      void session.server.close().catch(() => {});
    }
  }
}, 15 * 60 * 1000);
cleanupTimer.unref();

function isStatelessMode(): boolean {
  return process.env.VERCEL === '1' || process.env.MCP_STATELESS === 'true';
}

function resolveBaseUrl(req: Request): string {
  const forwardedHost = req.header('x-forwarded-host')?.trim();
  const forwardedProto = req.header('x-forwarded-proto')?.trim() || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  if (config.isProduction && config.appBaseUrl) {
    return config.appBaseUrl;
  }
  const host = req.get('host');
  if (host) {
    return `${req.protocol}://${host}`;
  }
  return config.appBaseUrl;
}

function sendJsonRpcError(res: Response, status: number, code: number, message: string): void {
  if (res.headersSent) return;
  res.status(status).json({
    jsonrpc: '2.0',
    error: { code, message },
    id: null,
  });
}

export const mcpRouter = Router();

mcpRouter.use((req, res, next) => {
  if (!verifyMcpCredential(req)) {
    sendJsonRpcError(
      res,
      401,
      -32001,
      'Unauthorized: provide a valid MCP token via Authorization: Bearer <token>, X-ScopeDesk-Token, or ?token=<token>.'
    );
    return;
  }
  next();
});

const MCP_ROUTE_PATHS = ['/', '/t/:token'];

mcpRouter.post(MCP_ROUTE_PATHS, async (req, res) => {
  try {
    if (isStatelessMode()) {
      const baseUrl = resolveBaseUrl(req);
      const server = createScopeDeskMcpServer(baseUrl);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      res.on('close', () => {
        void transport.close().catch(() => {});
        void server.close().catch(() => {});
      });

      if (isInitializeRequest(req.body)) {
        try {
          await getWorkspaceOwner();
          await logActivity({
            eventType: 'mcp_connected',
            summary: 'External MCP client initialized a session with ScopeDesk',
          });
        } catch {
          // Do not fail MCP handshake if activity logging fails
        }
      }

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    const sessionId = req.header('mcp-session-id')?.trim();

    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        sendJsonRpcError(res, 404, -32001, 'MCP session not found or expired.');
        return;
      }
      existing.lastUsedAt = Date.now();
      await existing.transport.handleRequest(req, res, req.body);
      return;
    }

    if (!isInitializeRequest(req.body)) {
      sendJsonRpcError(
        res,
        400,
        -32000,
        'Bad Request: Missing mcp-session-id header for non-initialization request.'
      );
      return;
    }

    const baseUrl = resolveBaseUrl(req);
    const server = createScopeDeskMcpServer(baseUrl);
    let transport: StreamableHTTPServerTransport;

    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(),
      onsessioninitialized: async (newSessionId) => {
        sessions.set(newSessionId, {
          server,
          transport,
          lastUsedAt: Date.now(),
        });
        try {
          await getWorkspaceOwner();
          await logActivity({
            eventType: 'mcp_connected',
            summary: 'External MCP client initialized a session with ScopeDesk',
          });
        } catch {
          // Do not fail MCP handshake if activity logging fails
        }
      },
      onsessionclosed: (closedSessionId) => {
        sessions.delete(closedSessionId);
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[ScopeDesk MCP] POST /mcp error:', err);
    sendJsonRpcError(res, 500, -32603, 'Internal MCP server error');
  }
});

mcpRouter.get(MCP_ROUTE_PATHS, async (req, res) => {
  try {
    if (isStatelessMode()) {
      res.setHeader('Allow', 'POST');
      sendJsonRpcError(res, 405, -32000, 'Method not allowed in stateless MCP mode.');
      return;
    }
    const sessionId = req.header('mcp-session-id')?.trim();
    if (!sessionId) {
      sendJsonRpcError(res, 400, -32000, 'Bad Request: Missing mcp-session-id header.');
      return;
    }
    const existing = sessions.get(sessionId);
    if (!existing) {
      sendJsonRpcError(res, 404, -32001, 'MCP session not found or expired.');
      return;
    }
    existing.lastUsedAt = Date.now();
    await existing.transport.handleRequest(req, res);
  } catch (err) {
    console.error('[ScopeDesk MCP] GET /mcp error:', err);
    sendJsonRpcError(res, 500, -32603, 'Internal MCP stream error');
  }
});

mcpRouter.delete(MCP_ROUTE_PATHS, async (req, res) => {
  try {
    if (isStatelessMode()) {
      res.status(200).json({ ok: true });
      return;
    }
    const sessionId = req.header('mcp-session-id')?.trim();
    if (!sessionId) {
      sendJsonRpcError(res, 400, -32000, 'Bad Request: Missing mcp-session-id header.');
      return;
    }
    const existing = sessions.get(sessionId);
    if (!existing) {
      sendJsonRpcError(res, 404, -32001, 'MCP session not found or expired.');
      return;
    }
    await existing.transport.handleRequest(req, res);
    sessions.delete(sessionId);
    await existing.server.close().catch(() => {});
  } catch (err) {
    console.error('[ScopeDesk MCP] DELETE /mcp error:', err);
    sendJsonRpcError(res, 500, -32603, 'Internal MCP close error');
  }
});
