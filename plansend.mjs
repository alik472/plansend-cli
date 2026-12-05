#!/usr/bin/env node
/**
 * PlanSend CLI — zero-dependency Node 20+ CLI for AI agents and developers.
 *
 * Docs:   https://plansend.io/developers
 * Skill:  https://plansend.io/SKILL.md
 * MCP:    https://plansend.io/mcp
 *
 * Env:
 *   PLANSEND_API_KEY   Workspace API key (ps_...) from Developers -> API keys
 *   PLANSEND_URL       Optional base URL (default: https://plansend.io)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION = '0.1.1';
export const DEFAULT_URL = 'https://plansend.io';

export class CliError extends Error {
  constructor(message, { code = 'cli_error', status = null, exitCode = 1, details = null } = {}) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.status = status;
    this.exitCode = exitCode;
    this.details = details;
  }
}

const BOOLEAN_FLAGS = new Set([
  'json',
  'help',
  'h',
  'version',
  'v',
  'tiktok-consent',
  'tiktokConsent',
]);

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  let stopFlags = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    if (stopFlags) {
      positionals.push(arg);
      continue;
    }
    if (arg === '--') {
      stopFlags = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        const key = arg.slice(2, eq);
        const val = arg.slice(eq + 1);
        flags[key] = val;
      } else {
        const key = arg.slice(2);
        if (BOOLEAN_FLAGS.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next === undefined || (String(next).startsWith('-') && !/^-\d/.test(String(next)))) {
            throw new CliError(`Flag --${key} requires a value.`, { code: 'usage_error', exitCode: 2 });
          }
          flags[key] = String(next);
          i += 1;
        }
      }
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1 && !/^-\d/.test(arg)) {
      const key = arg.slice(1);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
      } else {
        const next = argv[i + 1];
        if (next === undefined) {
          throw new CliError(`Flag -${key} requires a value.`, { code: 'usage_error', exitCode: 2 });
        }
        flags[key] = String(next);
        i += 1;
      }
      continue;
    }
    positionals.push(arg);
  }

  return { positionals, flags };
}

function flagOf(flags, ...names) {
  for (const name of names) {
    if (flags[name] !== undefined) return flags[name];
  }
  return undefined;
}

function parseIntList(value, flagName) {
  if (value === undefined || value === null || value === '') return undefined;
  const parts = String(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const nums = parts.map((p) => Number(p));
  if (!nums.length || nums.some((n) => !Number.isSafeInteger(n) || n <= 0)) {
    throw new CliError(`--${flagName} must be a comma-separated list of positive integer IDs.`, {
      code: 'usage_error',
      exitCode: 2,
    });
  }
  return nums;
}

function parsePositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new CliError(`${label} must be a positive integer.`, { code: 'usage_error', exitCode: 2 });
  }
  return num;
}

function buildQuery(params) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export function createClient({ apiKey = '', baseUrl = DEFAULT_URL, fetchImpl = globalThis.fetch } = {}) {
  const origin = String(baseUrl || DEFAULT_URL).replace(/\/+$/, '');
  if (typeof fetchImpl !== 'function') {
    throw new CliError('Node 20+ with native fetch is required.', { code: 'runtime_error', exitCode: 1 });
  }

  async function request(method, reqPath, { body, auth = true } = {}) {
    if (auth && !apiKey) {
      throw new CliError(
        'PLANSEND_API_KEY is not set. Create a workspace key in PlanSend (Developers -> API keys) and export PLANSEND_API_KEY="ps_...".',
        { code: 'missing_api_key', exitCode: 2 },
      );
    }

    const headers = {
      Accept: 'application/json',
      'User-Agent': `plansend-cli/${VERSION}`,
    };
    if (auth) headers.Authorization = `Bearer ${apiKey}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const url = `${origin}${reqPath}`;
    let res;
    try {
      res = await fetchImpl(url, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      throw new CliError(`Request failed (${method} ${url}): ${error.message}`, {
        code: 'network_error',
        exitCode: 1,
      });
    }

    const text = await res.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { raw: text };
      }
    }

    if (!res.ok) {
      const apiErr = payload && typeof payload === 'object' && payload.error ? payload.error : null;
      const code = apiErr?.code || `http_${res.status}`;
      const message = apiErr?.message || (typeof payload?.raw === 'string' && payload.raw.slice(0, 200)) || `HTTP ${res.status}`;
      throw new CliError(message, { code, status: res.status, exitCode: 1, details: apiErr || payload });
    }

    return payload;
  }

  return { origin, request };
}

export const HELP_TEXT = `PlanSend CLI v${VERSION} — Social publishing for AI agents, with human approval gates.

Usage:
  plansend <command> [subcommand] [options]

Global Options:
  --json                 Output machine-readable JSON (recommended for AI agents)
  --url <base-url>       Override API base URL (or set PLANSEND_URL, default: ${DEFAULT_URL})
  --api-key <key>        Override API key (or set PLANSEND_API_KEY)
  -h, --help             Show help
  -v, --version          Show version

Commands:
  health                                         Check API health (no auth required)
  whoami                                         Show workspace & connection details for this API key
  workspaces [list]                              List the brand workspace for this key
  workspaces create --name <n> [--timezone <tz>] Create a brand workspace (admin key)
  channels [list]                                List connected social channels and IDs
  channels audience [--channel-id <id>]          Show latest follower/audience counts
  media [list] [--limit <n>]                     List ready media library items
  media upload --url <https> [--alt <text>]      Upload an image or video by public HTTPS URL
  media delete <id>                              Delete an unused media item
  posts [list] [--status <s>] [--channel-id <id>] [--network <net>] [--from <d>] [--to <d>]
                                                 List posts in the workspace
  posts get <id>                                 Get full post bundle (revision, variants, jobs)
  draft create --title <t> --body <b> --channels <id1,id2> [--media <id1,id2>] [--body-file <p>]
                                                 Create a new draft (revision 1; never publishes)
  draft update <id> --revision <rev> [--title <t>] [--body <b>] [--channels <ids>] [--media <ids>]
                                                 Update draft (bumps revision, clears approval)
  request-approval <post-id> [--email <addr>] [--passcode <code>]
                                                 Generate a no-login human review link (7-day expiry)
  approve <post-id> --revision <rev> [--note <t>]
                                                 Approve a specific revision
  schedule <post-id> --revision <rev> --at <YYYY-MM-DDTHH:mm> [--timezone <IANA>] [--tiktok-consent]
                                                 Schedule an approved revision (defaults to workspace TZ)
  publish-now <post-id> --revision <rev> [--tiktok-consent]
                                                 Queue an approved revision for immediate publishing
  cancel <post-id>                               Cancel a scheduled post before publishing starts
  jobs [list] [--status <s>] [--post-id <id>]    Inspect publishing jobs, receipts and errors
  jobs retry <job-id>                            Retry a confirmed failed job
  jobs comments <job-id> [--limit <n>] [--cursor <c>]
                                                 List live comments for a published job
  metrics [list] [--since <iso>] [--network <n>] [--channel-id <id>] [--limit <n>]
                                                 List latest post metrics across the workspace
  metrics post <post-id>                         Get metrics and snapshot history for one post
  metrics refresh <post-id>                      Refresh metrics live from networks (6/min limit)
  comments list (--job-id <id> | --channel-id <id> --post-id <extId>) [--limit <n>] [--cursor <c>]
  comments reply --channel-id <id> --comment-id <cid> --message <text>
  comments add --channel-id <id> --post-id <extId> --message <text>
  comments private-reply --channel-id <id> --comment-id <cid> --message <text>
  ai credits                                     Show monthly AI Assist credit allowance
  ai assist --kind <caption|headline|hashtags|rewrite|shorten> [--brief <t>] [--text <t>] [--network <n>] [--tone <t>] [--count <n>]
  help                                           Show this help

Human-in-the-loop workflow:
  1. plansend channels --json
  2. plansend draft create --title "Launch" --body "Hello!" --channels 12,15 --json
  3. plansend request-approval 481 --email client@example.com --json
  4. Wait for human approval via review_url (or run plansend approve 481 --revision 1)
  5. plansend schedule 481 --revision 1 --at 2026-12-10T09:30 --json

Docs: https://plansend.io/developers · Skill: https://plansend.io/SKILL.md · MCP: https://plansend.io/mcp
`;

function formatHuman(command, result) {
  if (command === 'health') {
    return `OK (${result.service || 'plansend-web'})`;
  }
  if (command === 'whoami') {
    const ws = result.workspace;
    if (!ws) return `Connected to ${result.url}, no workspace found.`;
    return [
      `Workspace: ${ws.name} (id: ${ws.id})`,
      `Timezone:  ${ws.timezone}`,
      `Approval:  ${ws.require_approval ? 'required before scheduling' : 'optional'}`,
      `API URL:   ${result.url}`,
    ].join('\n');
  }
  if (command === 'workspaces') {
    const rows = Array.isArray(result) ? result : [result];
    if (!rows.length) return 'No workspaces found.';
    return rows.map((w) => `#${w.id}  ${w.name}  (tz: ${w.timezone}, approval: ${w.require_approval ? 'required' : 'optional'})`).join('\n');
  }
  if (command === 'channels') {
    if (!Array.isArray(result) || !result.length) return 'No channels connected.';
    return result
      .map((c) => `#${c.id}  [${c.network}]  ${c.name}  (${c.status}${c.is_demo ? ', demo' : ''})`)
      .join('\n');
  }
  if (command === 'channels-audience') {
    if (!Array.isArray(result) || !result.length) return 'No live channels found.';
    return result
      .map((c) => `#${c.channel_id} [${c.network}] ${c.name}: followers=${c.followers ?? '-'} posts=${c.posts ?? '-'} views=${c.views ?? '-'}`)
      .join('\n');
  }
  if (command === 'media-list') {
    if (!Array.isArray(result) || !result.length) return 'No media items in library.';
    return result.map((m) => `#${m.id}  [${m.type || m.contentType || 'file'}]  ${m.filename || ''}  ${m.url || ''}`).join('\n');
  }
  if (command === 'media-upload') {
    return `Uploaded media #${result.id} (${result.type || result.contentType || 'file'}) ${result.filename || ''}`.trim();
  }
  if (command === 'posts-list') {
    if (!Array.isArray(result) || !result.length) return 'No posts found.';
    return result
      .map((p) => `#${p.id}  [${p.status}]  rev ${p.revision}${p.approved_revision ? ` (approved ${p.approved_revision})` : ''}  ${p.title}${p.local_datetime ? `  @ ${p.local_datetime} ${p.timezone || ''}` : ''}`)
      .join('\n');
  }
  if (command === 'posts-get') {
    const post = result.post || result;
    const lines = [
      `Post #${post.id}: ${post.title}`,
      `Status:   ${post.status} (revision ${post.revision}${post.approved_revision ? `, approved ${post.approved_revision}` : ''})`,
    ];
    if (post.local_datetime) lines.push(`Schedule: ${post.local_datetime} ${post.timezone || ''} (${post.scheduled_at || ''} UTC)`);
    if (post.body) lines.push(`Body:     ${post.body}`);
    const variants = result.variants || post.variants || [];
    if (variants.length) {
      lines.push(`Channels: ${variants.map((v) => `#${v.channel_id} ${v.channel_name || v.network} (${v.status})`).join(', ')}`);
    }
    return lines.join('\n');
  }
  if (command === 'draft') {
    return `Draft #${result.id} "${result.title}" (status: ${result.status}, revision: ${result.revision})`;
  }
  if (command === 'request-approval') {
    return [
      `Review URL: ${result.review_url}`,
      `Expires:    ${result.expires_at}`,
      `Emailed:    ${result.emailed ? 'yes' : 'no'}`,
    ].join('\n');
  }
  if (command === 'approve') {
    return `Approved post #${result.id} at revision ${result.approved_revision ?? result.revision} (status: ${result.status})`;
  }
  if (command === 'schedule' || command === 'publish-now') {
    return `Scheduled post #${result.id} for ${result.local_datetime || result.scheduled_at} ${result.timezone || ''} (status: ${result.status})`.trim();
  }
  if (command === 'cancel') {
    return `Cancelled post #${result.id} (status: ${result.status})`;
  }
  if (command === 'jobs') {
    if (!Array.isArray(result) || !result.length) return 'No publishing jobs found.';
    return result
      .map((j) => `#${j.id}  post #${j.post_id}  rev ${j.revision}  [${j.status}]  run_at=${j.run_at || '-'}${j.external_url ? `  ${j.external_url}` : ''}${j.last_error ? `  err: ${j.last_error}` : ''}`)
      .join('\n');
  }
  if (command === 'metrics-list') {
    if (!Array.isArray(result) || !result.length) return 'No published post metrics yet.';
    return result
      .map((r) => `post #${r.post_id} [${r.network}] ${r.post_title || ''}: status=${r.status} views=${r.metrics?.views ?? '-'} likes=${r.metrics?.likes ?? '-'} comments=${r.metrics?.comments ?? '-'}`)
      .join('\n');
  }
  return JSON.stringify(result, null, 2);
}

export async function run(argv, {
  env = process.env,
  fetchImpl = globalThis.fetch,
  stdout = process.stdout,
  stderr = process.stderr,
  readFile = (p) => fs.readFileSync(p, 'utf8'),
} = {}) {
  let jsonMode = argv.includes('--json');

  try {
    const { positionals, flags } = parseArgs(argv);
    jsonMode = Boolean(flags.json);

    if (flags.version || flags.v || positionals[0] === 'version') {
      if (jsonMode) stdout.write(`${JSON.stringify({ name: 'plansend', version: VERSION })}\n`);
      else stdout.write(`plansend ${VERSION}\n`);
      return 0;
    }

    if (!positionals.length || flags.help || flags.h || positionals[0] === 'help') {
      if (jsonMode) {
        stdout.write(`${JSON.stringify({ name: 'plansend', version: VERSION, docs: `${DEFAULT_URL}/developers`, skill: `${DEFAULT_URL}/SKILL.md`, mcp: `${DEFAULT_URL}/mcp` })}\n`);
      } else {
        stdout.write(HELP_TEXT);
      }
      return 0;
    }

    const [cmd, sub, third] = positionals;
    const isMediaUpload = cmd === 'media' && sub === 'upload';
    const apiKey = flagOf(flags, 'api-key', 'apiKey') ?? env.PLANSEND_API_KEY ?? '';
    const baseUrl = flagOf(flags, 'base-url', 'baseUrl', 'api-url') ?? (!isMediaUpload ? flagOf(flags, 'url') : undefined) ?? env.PLANSEND_URL ?? DEFAULT_URL;
    const client = createClient({ apiKey, baseUrl, fetchImpl });

    let outputKey = cmd;
    let data;

    switch (cmd) {
      case 'health': {
        data = await client.request('GET', '/healthz', { auth: false });
        break;
      }

      case 'whoami': {
        const res = await client.request('GET', '/api/v1/workspaces');
        const workspace = Array.isArray(res?.data) ? res.data[0] || null : null;
        data = { url: client.origin, workspace };
        break;
      }

      case 'workspaces': {
        if (!sub || sub === 'list') {
          const res = await client.request('GET', '/api/v1/workspaces');
          data = res.data;
        } else if (sub === 'create') {
          const name = flagOf(flags, 'name');
          if (!name) throw new CliError('workspaces create requires --name <name>.', { code: 'usage_error', exitCode: 2 });
          const timezone = flagOf(flags, 'timezone', 'tz');
          const res = await client.request('POST', '/api/v1/workspaces', {
            body: { name, ...(timezone ? { timezone } : {}) },
          });
          data = res.data;
        } else {
          throw new CliError(`Unknown workspaces subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'channels': {
        if (!sub || sub === 'list') {
          const res = await client.request('GET', '/api/v1/channels');
          data = res.data;
        } else if (sub === 'audience') {
          const channelId = flagOf(flags, 'channel-id', 'channelId');
          const qs = buildQuery({ channel_id: channelId });
          const res = await client.request('GET', `/api/v1/channels/audience${qs}`);
          data = res.data;
          outputKey = 'channels-audience';
        } else {
          throw new CliError(`Unknown channels subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'media': {
        if (!sub || sub === 'list') {
          const qs = buildQuery({ limit: flagOf(flags, 'limit') });
          const res = await client.request('GET', `/api/v1/media${qs}`);
          data = res.data;
          outputKey = 'media-list';
        } else if (sub === 'upload') {
          const targetUrl = flagOf(flags, 'url', 'media-url', 'source-url', 'src', 'file-url') || third;
          if (!targetUrl) {
            throw new CliError('media upload requires --url <https-url> (or positional URL): plansend media upload --url https://example.com/photo.jpg', {
              code: 'usage_error',
              exitCode: 2,
            });
          }
          const alt = flagOf(flags, 'alt');
          const res = await client.request('POST', '/api/v1/media', {
            body: { url: targetUrl, ...(alt !== undefined ? { alt } : {}) },
          });
          data = res.data;
          outputKey = 'media-upload';
        } else if (sub === 'delete') {
          const mediaId = parsePositiveInt(third, 'media id');
          const res = await client.request('DELETE', `/api/v1/media/${mediaId}`);
          data = res.data;
        } else {
          throw new CliError(`Unknown media subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'posts': {
        if (!sub || sub === 'list') {
          const qs = buildQuery({
            status: flagOf(flags, 'status'),
            channel_id: flagOf(flags, 'channel-id', 'channelId'),
            network: flagOf(flags, 'network'),
            from: flagOf(flags, 'from'),
            to: flagOf(flags, 'to'),
          });
          const res = await client.request('GET', `/api/v1/posts${qs}`);
          data = res.data;
          outputKey = 'posts-list';
        } else if (sub === 'get') {
          const postId = parsePositiveInt(third, 'post id');
          const res = await client.request('GET', `/api/v1/posts/${postId}`);
          data = res.data;
          outputKey = 'posts-get';
        } else if (/^\d+$/.test(sub)) {
          const postId = parsePositiveInt(sub, 'post id');
          const res = await client.request('GET', `/api/v1/posts/${postId}`);
          data = res.data;
          outputKey = 'posts-get';
        } else {
          throw new CliError(`Unknown posts subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'draft': {
        const action = !sub || sub === 'create' ? 'create' : sub;
        const bodyFile = flagOf(flags, 'body-file', 'bodyFile');
        const bodyText = bodyFile ? readFile(bodyFile) : flagOf(flags, 'body');

        if (action === 'create') {
          const title = flagOf(flags, 'title');
          const channelIds = parseIntList(flagOf(flags, 'channels', 'channel-ids', 'channelIds'), 'channels');
          const mediaIds = parseIntList(flagOf(flags, 'media', 'media-ids', 'mediaIds'), 'media');
          if (!title) throw new CliError('draft create requires --title <title>.', { code: 'usage_error', exitCode: 2 });
          if (!bodyText) throw new CliError('draft create requires --body <text> or --body-file <path>.', { code: 'usage_error', exitCode: 2 });
          if (!channelIds?.length) throw new CliError('draft create requires --channels <id1,id2>.', { code: 'usage_error', exitCode: 2 });
          const payload = { title, body: bodyText, channel_ids: channelIds };
          if (mediaIds?.length) payload.media_ids = mediaIds;
          const res = await client.request('POST', '/api/v1/posts', { body: payload });
          data = res.data;
        } else if (action === 'update') {
          const postId = parsePositiveInt(third, 'post id');
          const revision = parsePositiveInt(flagOf(flags, 'revision', 'rev'), '--revision');
          const title = flagOf(flags, 'title');
          const channelIds = parseIntList(flagOf(flags, 'channels', 'channel-ids', 'channelIds'), 'channels');
          const mediaIds = parseIntList(flagOf(flags, 'media', 'media-ids', 'mediaIds'), 'media');
          const payload = { revision };
          if (title !== undefined) payload.title = title;
          if (bodyText !== undefined) payload.body = bodyText;
          if (channelIds !== undefined) payload.channel_ids = channelIds;
          if (mediaIds !== undefined) payload.media_ids = mediaIds;
          const res = await client.request('PATCH', `/api/v1/posts/${postId}`, { body: payload });
          data = res.data;
        } else {
          throw new CliError(`Unknown draft subcommand: ${action}. Use "draft create" or "draft update <id>".`, {
            code: 'usage_error',
            exitCode: 2,
          });
        }
        outputKey = 'draft';
        break;
      }

      case 'request-approval': {
        const postId = parsePositiveInt(sub, 'post id');
        const reviewerEmail = flagOf(flags, 'email', 'reviewer-email', 'reviewerEmail');
        const passcode = flagOf(flags, 'passcode');
        const payload = {};
        if (reviewerEmail) payload.reviewer_email = reviewerEmail;
        if (passcode) payload.passcode = passcode;
        const res = await client.request('POST', `/api/v1/posts/${postId}/request-approval`, { body: payload });
        data = res.data;
        break;
      }

      case 'approve': {
        const postId = parsePositiveInt(sub, 'post id');
        const revision = parsePositiveInt(flagOf(flags, 'revision', 'rev'), '--revision');
        const note = flagOf(flags, 'note');
        const payload = { revision, ...(note !== undefined ? { note } : {}) };
        const res = await client.request('POST', `/api/v1/posts/${postId}/approve`, { body: payload });
        data = res.data;
        break;
      }

      case 'schedule': {
        const postId = parsePositiveInt(sub, 'post id');
        const revision = parsePositiveInt(flagOf(flags, 'revision', 'rev'), '--revision');
        const localDatetime = flagOf(flags, 'at', 'local-datetime', 'localDatetime');
        if (!localDatetime || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localDatetime)) {
          throw new CliError('schedule requires --at YYYY-MM-DDTHH:mm (for example --at 2026-12-10T09:30).', {
            code: 'usage_error',
            exitCode: 2,
          });
        }
        let timezone = flagOf(flags, 'timezone', 'tz');
        if (!timezone) {
          const wsRes = await client.request('GET', '/api/v1/workspaces');
          timezone = wsRes?.data?.[0]?.timezone || 'UTC';
        }
        const tiktokConsent = Boolean(flagOf(flags, 'tiktok-consent', 'tiktokConsent'));
        const payload = {
          revision,
          local_datetime: localDatetime,
          timezone,
          ...(tiktokConsent ? { tiktok_consent: true } : {}),
        };
        const res = await client.request('POST', `/api/v1/posts/${postId}/schedule`, { body: payload });
        data = res.data;
        break;
      }

      case 'publish-now': {
        const postId = parsePositiveInt(sub, 'post id');
        const revision = parsePositiveInt(flagOf(flags, 'revision', 'rev'), '--revision');
        const tiktokConsent = Boolean(flagOf(flags, 'tiktok-consent', 'tiktokConsent'));
        const payload = {
          revision,
          ...(tiktokConsent ? { tiktok_consent: true } : {}),
        };
        const res = await client.request('POST', `/api/v1/posts/${postId}/publish-now`, { body: payload });
        data = res.data;
        break;
      }

      case 'cancel': {
        const postId = parsePositiveInt(sub, 'post id');
        const res = await client.request('POST', `/api/v1/posts/${postId}/cancel`, { body: {} });
        data = res.data;
        break;
      }

      case 'jobs': {
        if (!sub || sub === 'list') {
          const res = await client.request('GET', '/api/v1/jobs');
          let rows = Array.isArray(res.data) ? res.data : [];
          const statusFilter = flagOf(flags, 'status');
          const postFilter = flagOf(flags, 'post-id', 'postId');
          if (statusFilter) rows = rows.filter((j) => j.status === statusFilter);
          if (postFilter) rows = rows.filter((j) => Number(j.post_id) === Number(postFilter));
          data = rows;
          outputKey = 'jobs';
        } else if (sub === 'retry') {
          const jobId = parsePositiveInt(third, 'job id');
          const res = await client.request('POST', `/api/v1/jobs/${jobId}/retry`, { body: {} });
          data = res.data;
          outputKey = 'raw';
        } else if (sub === 'comments') {
          const jobId = parsePositiveInt(third, 'job id');
          const qs = buildQuery({ limit: flagOf(flags, 'limit'), cursor: flagOf(flags, 'cursor') });
          data = await client.request('GET', `/api/v1/jobs/${jobId}/comments${qs}`);
          outputKey = 'raw';
        } else {
          throw new CliError(`Unknown jobs subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'metrics': {
        if (!sub || sub === 'list') {
          const qs = buildQuery({
            since: flagOf(flags, 'since'),
            network: flagOf(flags, 'network'),
            channel_id: flagOf(flags, 'channel-id', 'channelId'),
            limit: flagOf(flags, 'limit'),
          });
          const res = await client.request('GET', `/api/v1/metrics${qs}`);
          data = res.data;
          outputKey = 'metrics-list';
        } else if (sub === 'post') {
          const postId = parsePositiveInt(third, 'post id');
          const res = await client.request('GET', `/api/v1/posts/${postId}/metrics`);
          data = res.data;
          outputKey = 'raw';
        } else if (sub === 'refresh') {
          const postId = parsePositiveInt(third, 'post id');
          const res = await client.request('POST', `/api/v1/posts/${postId}/metrics/refresh`, { body: {} });
          data = res.data;
          outputKey = 'raw';
        } else {
          throw new CliError(`Unknown metrics subcommand: ${sub}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'comments': {
        if (sub === 'list') {
          const jobId = flagOf(flags, 'job-id', 'jobId');
          const channelId = flagOf(flags, 'channel-id', 'channelId');
          const externalPostId = flagOf(flags, 'post-id', 'postId', 'external-id', 'externalId');
          const qs = buildQuery({ limit: flagOf(flags, 'limit'), cursor: flagOf(flags, 'cursor') });
          if (jobId) {
            data = await client.request('GET', `/api/v1/jobs/${parsePositiveInt(jobId, '--job-id')}/comments${qs}`);
          } else if (channelId && externalPostId) {
            data = await client.request('GET', `/api/v1/channels/${parsePositiveInt(channelId, '--channel-id')}/posts/${encodeURIComponent(externalPostId)}/comments${qs}`);
          } else {
            throw new CliError('comments list requires --job-id <id>, or --channel-id <id> with --post-id <externalId>.', {
              code: 'usage_error',
              exitCode: 2,
            });
          }
          outputKey = 'raw';
        } else if (sub === 'reply') {
          const channelId = parsePositiveInt(flagOf(flags, 'channel-id', 'channelId'), '--channel-id');
          const commentId = flagOf(flags, 'comment-id', 'commentId');
          const message = flagOf(flags, 'message');
          if (!commentId || !message) throw new CliError('comments reply requires --channel-id, --comment-id and --message.', { code: 'usage_error', exitCode: 2 });
          const res = await client.request('POST', `/api/v1/channels/${channelId}/comments/${encodeURIComponent(commentId)}/replies`, { body: { message } });
          data = res.data;
          outputKey = 'raw';
        } else if (sub === 'add') {
          const channelId = parsePositiveInt(flagOf(flags, 'channel-id', 'channelId'), '--channel-id');
          const externalPostId = flagOf(flags, 'post-id', 'postId', 'external-id', 'externalId');
          const message = flagOf(flags, 'message');
          if (!externalPostId || !message) throw new CliError('comments add requires --channel-id, --post-id and --message.', { code: 'usage_error', exitCode: 2 });
          const res = await client.request('POST', `/api/v1/channels/${channelId}/posts/${encodeURIComponent(externalPostId)}/comments`, { body: { message } });
          data = res.data;
          outputKey = 'raw';
        } else if (sub === 'private-reply') {
          const channelId = parsePositiveInt(flagOf(flags, 'channel-id', 'channelId'), '--channel-id');
          const commentId = flagOf(flags, 'comment-id', 'commentId');
          const message = flagOf(flags, 'message');
          if (!commentId || !message) throw new CliError('comments private-reply requires --channel-id, --comment-id and --message.', { code: 'usage_error', exitCode: 2 });
          const res = await client.request('POST', `/api/v1/channels/${channelId}/comments/${encodeURIComponent(commentId)}/private-reply`, { body: { message } });
          data = res.data;
          outputKey = 'raw';
        } else {
          throw new CliError(`Unknown comments subcommand: ${sub || '(missing)'}`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      case 'ai': {
        if (sub === 'credits') {
          const res = await client.request('GET', '/api/v1/ai/credits');
          data = res.data;
          outputKey = 'raw';
        } else if (sub === 'assist') {
          const kind = flagOf(flags, 'kind');
          if (!kind) throw new CliError('ai assist requires --kind <caption|headline|hashtags|rewrite|shorten>.', { code: 'usage_error', exitCode: 2 });
          const body = {
            kind,
            ...(flagOf(flags, 'brief') ? { brief: flagOf(flags, 'brief') } : {}),
            ...(flagOf(flags, 'text') ? { text: flagOf(flags, 'text') } : {}),
            ...(flagOf(flags, 'network') ? { network: flagOf(flags, 'network') } : {}),
            ...(flagOf(flags, 'tone') ? { tone: flagOf(flags, 'tone') } : {}),
            ...(flagOf(flags, 'count') ? { count: Number(flagOf(flags, 'count')) } : {}),
          };
          const res = await client.request('POST', '/api/v1/ai/assist', { body });
          data = res.data;
          outputKey = 'raw';
        } else {
          throw new CliError(`Unknown ai subcommand: ${sub || '(missing)'}. Use "ai credits" or "ai assist".`, { code: 'usage_error', exitCode: 2 });
        }
        break;
      }

      default:
        throw new CliError(`Unknown command "${cmd}". Run "plansend help" to list commands.`, {
          code: 'usage_error',
          exitCode: 2,
        });
    }

    if (jsonMode) {
      stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    } else {
      stdout.write(`${formatHuman(outputKey, data)}\n`);
    }
    return 0;
  } catch (error) {
    const cliErr = error instanceof CliError
      ? error
      : new CliError(error?.message || 'Unexpected error', { code: 'unexpected_error', exitCode: 1 });

    if (jsonMode) {
      stderr.write(`${JSON.stringify({
        error: {
          code: cliErr.code,
          message: cliErr.message,
          ...(cliErr.status ? { status: cliErr.status } : {}),
        },
      })}\n`);
    } else {
      stderr.write(`Error [${cliErr.code}${cliErr.status ? ` ${cliErr.status}` : ''}]: ${cliErr.message}\n`);
    }
    return cliErr.exitCode || 1;
  }
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    try {
      return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
    } catch {
      return false;
    }
  }
}

if (isDirectRun()) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
