#!/usr/bin/env node
/**
 * Standalone MCP (Model Context Protocol, stdio JSON-RPC 2.0) wrapper
 * for the local POS Droid HTTP API (127.0.0.1:47210).
 * Zero external dependencies — runs with any Node.js >= 18.
 *
 * Auto-reads %APPDATA%\POSDroid\config.json, or uses POS_DROID_URL / POS_DROID_TOKEN.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

function readConfig() {
  const envUrl = process.env.POS_DROID_URL?.trim();
  const envToken = process.env.POS_DROID_TOKEN?.trim();
  if (envUrl && envToken) {
    return { baseUrl: envUrl.replace(/\/+$/, ''), token: envToken };
  }
  const appData =
    process.env.APPDATA ||
    (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : path.join(os.homedir(), '.config'));
  const cfgPath = path.join(appData, 'POSDroid', 'config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const port = Number(raw.api_port || raw.apiPort || 47210);
  const token = String(envToken || raw.api_token || raw.apiToken || '');
  const baseUrl = envUrl ? envUrl.replace(/\/+$/, '') : `http://127.0.0.1:${port}`;
  return { baseUrl, token };
}

async function callApi(method, route, body) {
  const { baseUrl, token } = readConfig();
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return json.data;
}

const TOOLS = [
  {
    name: 'droid_status',
    description: 'POS Droid status, SDK/WHPX environment, running devices and saved AVDs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'droid_avd_start',
    description: 'Start a saved Android Virtual Device (AVD).',
    inputSchema: {
      type: 'object',
      properties: {
        avd: { type: 'string' },
        ram_mb: { type: 'number' },
        headless: { type: 'boolean' },
      },
      required: ['avd'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_avd_stop',
    description: 'Stop a running emulator by serial.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' } },
      required: ['serial'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_install',
    description: 'Install or update an APK on a running device/emulator.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' }, apk_path: { type: 'string' } },
      required: ['apk_path'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_launch',
    description: 'Launch an installed Android package.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' }, package: { type: 'string' } },
      required: ['package'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_ui',
    description: 'Get compact UI hierarchy elements with center coordinates.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'droid_tap_text',
    description: 'Tap a UI element matching visible text, content-desc, or resource_id.',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string' },
        text: { type: 'string' },
        resource_id: { type: 'string' },
        index: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'droid_tap',
    description: 'Tap screen coordinates (x, y).',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } },
      required: ['x', 'y'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_type',
    description: 'Type text into the focused input field.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' }, text: { type: 'string' } },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_key',
    description: 'Send a system key event (back, home, recents, enter, power, vol_up, vol_down).',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' }, key: { type: 'string' } },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'droid_logs',
    description: 'Read recent logcat entries (optionally filtered by package).',
    inputSchema: {
      type: 'object',
      properties: {
        serial: { type: 'string' },
        lines: { type: 'number' },
        package: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'droid_logs_clear',
    description: 'Clear the logcat buffer before a fresh app run.',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'droid_screenshot',
    description: 'Capture a PNG screenshot of the device screen (returns base64 PNG).',
    inputSchema: {
      type: 'object',
      properties: { serial: { type: 'string' } },
      additionalProperties: false,
    },
  },
];

async function runTool(name, args = {}) {
  const q = (params) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    }
    const s = sp.toString();
    return s ? `?${s}` : '';
  };
  switch (name) {
    case 'droid_status':
      return callApi('GET', '/api/status');
    case 'droid_avd_start':
      return callApi('POST', '/api/avd/start', args);
    case 'droid_avd_stop':
      return callApi('POST', '/api/avd/stop', args);
    case 'droid_install':
      return callApi('POST', '/api/install', args);
    case 'droid_launch':
      return callApi('POST', '/api/launch', args);
    case 'droid_ui':
      return callApi('GET', `/api/ui${q({ serial: args.serial, compact: '1' })}`);
    case 'droid_tap_text':
      return callApi('POST', '/api/tap-text', args);
    case 'droid_tap':
      return callApi('POST', '/api/tap', args);
    case 'droid_type':
      return callApi('POST', '/api/type', args);
    case 'droid_key':
      return callApi('POST', '/api/key', args);
    case 'droid_logs':
      return callApi('GET', `/api/logs${q({ serial: args.serial, lines: args.lines, package: args.package })}`);
    case 'droid_logs_clear':
      return callApi('POST', '/api/logs/clear', { serial: args.serial });
    case 'droid_screenshot':
      return callApi('GET', `/api/screenshot${q({ serial: args.serial })}`);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (method === 'notifications/initialized') return;
  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'pos-droid-mcp', version: '0.1.8' },
        },
      });
      return;
    }
    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }
    if (method === 'tools/call') {
      const data = await runTool(params?.name, params?.arguments);
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        },
      });
      return;
    }
    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        },
      });
    }
  }
});
