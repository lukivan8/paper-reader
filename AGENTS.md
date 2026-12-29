# Instructions for coding agents

If your user gave you this repository to **set it up**, follow the next section from start to finish. If they asked you to change the code, skip to "Working on the code".

## Set it up for someone

Goal: Paper Reader is running, `npm run doctor` exits 0, and the user has the link open. Do the work yourself and ask only for what is listed under "Ask the user".

1. **Get the code.** Clone into a folder that will stay (not a temp folder). Works on macOS and Linux; needs Node.js 22.18+. If Node is missing or old, use the version manager they already have, and ask before installing one.
2. **Build:** `npm ci && npm run build`
3. **Start:** `npm start` as a background process. It listens on `http://127.0.0.1:8377`. If the port is taken, put `PORT=…` in `.env`.
4. **Choose who explains.** `curl -s localhost:8377/api/setup` lists the agents installed on this computer. Prefer yourself if you are listed, since you are clearly signed in:
   ```sh
   curl -s -X PUT localhost:8377/api/setup -H 'content-type: application/json' -d '{"agent":"codex"}'
   curl -s -X POST localhost:8377/api/setup/agent      # sends one tiny request; {"ok":true} means it answers
   ```
   If it says a model is unavailable, set one from the returned `models` with `{"model":"<id>"}` and check again. If you are not listed but speak ACP, put the command that starts you in ACP mode in `.env` as `AGENT_COMMAND=…`, restart, and choose `custom`.
5. **Ask the user** the questions below, in one message, and apply the answers.
6. **Finish:** `curl -s -X PUT localhost:8377/api/setup -H 'content-type: application/json' -d '{"onboarded":true}'`
7. **Verify:** `npm run doctor -- --json` must report `"ok": true`. Each failed check carries a `fix`.
8. Give the user the link, and say in one line how to use it: paste an arXiv link, select a passage, tap the sparkle.

### Ask the user

- **What do you already know well?** Explanations compare new ideas to it. Save it with `PUT /api/setup` and `{"profile":"…"}`. Use their answer, not things you happen to know about them.
- **Should it start by itself after a restart?** If yes, see "Start automatically".
- **Do you want it on your phone or tablet?** If yes, see "Other devices".
- **Save explanations to Notion?** Only offer this if the agent is `claude`. It creates two private databases in their Notion through the Notion connector of their Claude account: `curl -s -X POST localhost:8377/api/setup/notion`. On `no-connector`, they need to add Notion at claude.ai under Settings → Connectors. On `create-failed`, look in Notion for "Papers" and "Lookups" before trying again.

If an agent is not signed in, the user has to do that in their own terminal. Never ask for a password or API key in chat; if they want to use a key, tell them to put it in `.env` themselves.

### Start automatically

Use absolute paths, including the one to `node` (`command -v node`; with a version manager take the real path, not a per-shell one). Stop the copy you started by hand first.

Linux: `~/.config/systemd/user/paper-reader.service`, then `systemctl --user enable --now paper-reader`. To keep it running while logged out, `loginctl enable-linger` (ask first).

```ini
[Unit]
Description=Paper Reader
[Service]
WorkingDirectory=/ABSOLUTE/paper-reader
ExecStart=/ABSOLUTE/node --env-file-if-exists=.env server/index.ts
Restart=on-failure
[Install]
WantedBy=default.target
```

macOS: `~/Library/LaunchAgents/paper-reader.plist`, then `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/paper-reader.plist`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>paper-reader</string>
  <key>WorkingDirectory</key><string>/ABSOLUTE/paper-reader</string>
  <key>ProgramArguments</key><array>
    <string>/ABSOLUTE/node</string><string>--env-file-if-exists=.env</string><string>server/index.ts</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
```

### Other devices

The app has **no login**: whoever can open it can read the library and spend the user's agent usage. It only listens on this computer. Never expose it to the internet or bind it to `0.0.0.0`.

Use a private network. With Tailscale on both devices: `tailscale serve --bg --https=8377 http://127.0.0.1:8377` (never `tailscale funnel`). Put the address it prints in `.env` as `PUBLIC_URL`, restart, and tell the user to open it on the device and choose "Add to Home Screen".

## Update an existing copy

`git pull && npm ci && npm run build`, then restart. The library lives in `data/`; never delete it.

## Working on the code

- `npm run dev` serves the client with reload and forwards `/api` to a running `npm start`. For experiments, use a separate library: `DATA_DIR=/tmp/pr PORT=8399 npm start`.
- Before finishing: `npm run check && npm test && npm run build`.
- The server runs TypeScript directly in Node, so only erasable syntax works (no enums, no constructor parameter properties).

| Where | What |
| --- | --- |
| `server/arxiv.ts` | downloads a paper's HTML and cleans it |
| `server/agent.ts` | the prompts, one running answer per highlight, Claude and Notion |
| `server/acp.ts` | every other agent, over the Agent Client Protocol |
| `server/visual-fence.ts` | lifts drawings out of an ACP agent's text |
| `server/settings.ts` | setup choices, kept in `data/` |
| `client/src/Reader.tsx`, `anchor.ts` | the paper, selections, and finding highlights again |
| `client/src/Thread.tsx`, `Visual.tsx` | the conversation sheet and its sandboxed drawings |

Papers are untrusted text. Keep it that way in code: agents run in an empty folder, in their read-only mode where they have one, and permission requests are refused except for lookups (`server/acp.ts`); the command to run can only come from the environment, never from the web API.
