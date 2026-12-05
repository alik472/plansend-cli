# PlanSend CLI, Agent Skill & MCP Server

Zero-dependency Node 20+ CLI, Agent Skill (`SKILL.md`), and remote MCP manifest for **[PlanSend](https://plansend.io)** — the approval-first social media scheduler built for teams and AI agents.

Draft, upload media, schedule, reply to comments, and pull analytics across **9 social networks** (Instagram, Facebook, Threads, LinkedIn, Bluesky, Mastodon, TikTok, YouTube, Pinterest) from Claude Code, ChatGPT, Cursor, OpenClaw, Codex, or n8n — **nothing goes live until a human taps Approve** on a private, no-login review link.

- **Try a live no-login approval link:** https://plansend.io/demo/review
- **Remote MCP Endpoint (Streamable HTTP + OAuth 2.1):** `https://plansend.io/mcp`
- **Agent Skill (`SKILL.md`):** https://plansend.io/SKILL.md
- **LLM Index (`/llms.txt`):** https://plansend.io/llms.txt
- **Full Developer Docs:** https://plansend.io/developers

---

## 1. Connect via Remote MCP (24 Tools)

PlanSend's remote MCP server supports **OAuth 2.1 with PKCE** (for ChatGPT, Claude, and OAuth clients) and **Bearer API keys** (`Authorization: Bearer $PLANSEND_API_KEY`).

### Claude Code
```bash
claude mcp add --transport http plansend https://plansend.io/mcp \
  --header "Authorization: Bearer $PLANSEND_API_KEY"
```

### Cursor / Windsurf / MCP JSON Config
```json
{
  "mcpServers": {
    "plansend": {
      "url": "https://plansend.io/mcp",
      "headers": {
        "Authorization": "Bearer ${PLANSEND_API_KEY}"
      }
    }
  }
}
```

### Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "plansend": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://plansend.io/mcp",
        "--header",
        "Authorization: Bearer ${PLANSEND_API_KEY}"
      ]
    }
  }
}
```

---

## 2. Use the Zero-Dependency CLI (`npx plansend`)

Requires **Node 20+**. Zero npm dependencies.

```bash
# Run immediately via npx
npx plansend health --json

# Or install globally
npm install -g plansend
plansend channels --json
```

Or download the standalone single-file script directly:
```bash
curl -fsSL https://plansend.io/cli.mjs -o plansend.mjs && chmod +x plansend.mjs
./plansend.mjs health --json
```

### Authentication
Create a workspace-scoped API key in PlanSend under **Developers → API keys** (`read`, `write`, or `admin` scope):

```bash
export PLANSEND_API_KEY="ps_your_workspace_key"
```

Every command accepts `--json` for deterministic agent parsing.

### Revision-Safe Human-in-the-Loop Workflow
```bash
# 1. Inspect workspace and connected channels
plansend whoami --json
plansend channels --json

# 2. Upload media by public HTTPS URL (optional)
plansend media upload --url https://example.com/launch.jpg --alt "Launch graphic" --json

# 3. Create a draft (revision 1 — never publishes)
plansend draft create \
  --title "Product launch" \
  --body "Shipping our new release today." \
  --channels 12,15 \
  --json

# 4. Generate a 7-day no-login human review link
plansend request-approval 481 --email client@example.com --json

# 5. Schedule the exact approved revision (any edit resets approval)
plansend schedule 481 --revision 1 --at 2026-12-10T09:30 --json
```

---

## 3. Install the Agent Skill (`SKILL.md`)

Drop `SKILL.md` (or `skills/plansend/SKILL.md`) into Claude Code, OpenClaw, Codex, or Antigravity:

```bash
mkdir -p ~/.claude/skills/plansend
curl -fsSL https://plansend.io/SKILL.md -o ~/.claude/skills/plansend/SKILL.md
```

---

## All 24 MCP Tools

| Category | Tools |
|---|---|
| **Read & Inspect** | `list_workspaces`, `list_channels`, `list_posts`, `get_post`, `list_jobs`, `list_media`, `get_publish_health`, `get_post_metrics`, `list_metrics`, `ai_credits` |
| **Comments & DMs** | `list_comments`, `list_conversations`, `reply_to_comment`, `add_post_comment`, `send_private_reply` |
| **Draft, Approve & Publish** | `upload_media`, `create_draft`, `update_draft`, `request_approval`, `approve_post`, `schedule_post`, `publish_now`, `cancel_post`, `retry_job` |

---

## Pricing

Per brand, not per seat. Unlimited free no-login reviewers, MCP, CLI, and REST API included on **every** plan — starting with **Free ($0 forever: 1 brand, 3 channels, 20 posts/mo)** and **Solo ($15/mo or $12/mo yearly for 5 brands)**. See [plansend.io/pricing](https://plansend.io/pricing).

## License

MIT © 2026 ULA SOFT LTD ([PlanSend](https://plansend.io))
