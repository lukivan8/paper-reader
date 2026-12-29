# Instructions for coding agents

If your user gave you this repository to **set it up**, follow the next section from start to finish. If they asked you to change the code, skip to "Working on the code".

## Set it up for someone

Someone gave you a link and expects a working reading app at the end. Take them there yourself: install, check, ask what only they can know, connect what they want, suggest what to read. **Talk to them in their language.** Do not hand them commands to run.

You are done when `npm run doctor` exits 0, their answers are saved, the papers they picked are in the library, and they have the link.

### 1. Install, without asking anything

If your commands run in a sandbox, run everything here outside it: cloning, npm, the server and every `curl` to `localhost` need the network. No answer from `localhost` usually means the sandbox, not a broken server or a taken port.

1. Clone into a folder that will stay (not a temp folder). macOS or Linux, Node.js 22.18+. If Node is missing or old, use the version manager they already have, and ask before installing one.
2. `npm ci && npm run build`
3. Start it so that it keeps running after your session ends. A background task of your own usually dies with you, so detach it:

   ```sh
   mkdir -p data && (nohup npm start > data/server.log 2>&1 < /dev/null &)
   ```

   It listens on `http://localhost:8377`. If the port is taken, put `PORT=…` in `.env`.
4. Connect yourself as the one who explains. `curl -s localhost:8377/api/setup` lists the agents found on this computer:

   ```sh
   curl -s -X PUT localhost:8377/api/setup -H 'content-type: application/json' -d '{"agent":"antigravity"}'
   curl -s -X POST localhost:8377/api/setup/agent      # one tiny real request; "ok":true means it answers
   ```

   Ids: `claude`, `codex`, `antigravity` (the `agy` command), `gemini`, `opencode`, `copilot`, `cursor`, `goose`, `qwen`, `kimi`. If a model is unavailable, set one from the returned `models` with `{"model":"<id>"}` and check again. If you are not listed but speak ACP, put the command that starts you in ACP mode in `.env` as `AGENT_COMMAND=…`, restart, and choose `custom`.

### 2. Ask, in one message

Fill in what you already know from this conversation or your own memory of the user, and let them correct it. Do not search their files for it.

1. **What do you already know well, and what do you want to read about?** The first becomes the profile that explanations build on; the second is for your suggestions.
2. **Are papers in English fine?** Nearly everything on arXiv is in English and the app does not translate papers. Explanations, answers and drawings come in the user's language. If English is a problem, say this plainly and let them decide.
3. **Save conversations to Notion?** Optional, works with any agent.
4. **Where will you read?** On this computer in a browser; on a phone or tablet at home over Wi-Fi; or anywhere, through a private network. See "Other devices".
5. **Should it start by itself after a restart?** See "Start automatically".

### 3. Apply the answers

```sh
curl -s -X PUT localhost:8377/api/setup -H 'content-type: application/json' \
  -d '{"language":"ru","profile":"<their words, not a rewrite>"}'
```

`language` is a code such as `en`, `ru` or `de`.

**Notion.** First `GET /api/setup`: `"notion":true` means it already works. If not, and they want it:

1. `curl -s -X POST localhost:8377/api/setup/notion` returns `{"url":"…"}`. Give the user that link and ask them to open it **on this computer** and press Allow. This is the one thing you cannot do for them. Never ask for a Notion token or password.
2. Wait until `GET /api/setup` shows `"notion":true`. The app creates two private databases, Papers and Lookups, by itself.
3. If it shows `"notionConnected":true` but not `"notion":true`, send the same POST again.

If they do not want it now, move on: it is also in the app's setup screen.

### 4. Suggest papers

Suggest 2 to 4 arXiv papers that fit what they want to read about and what they already know, from easier to harder, with one line each on why. Check that every link is real. When they choose, add them:

```sh
curl -s -X POST localhost:8377/api/papers -H 'content-type: application/json' -d '{"input":"https://arxiv.org/abs/2305.18290"}'
```

`no-html` means the paper has no version the app can show: suggest another one.

### 5. Finish

1. `curl -s -X PUT localhost:8377/api/setup -H 'content-type: application/json' -d '{"onboarded":true}'`
2. `npm run doctor -- --json` must report `"ok": true`. Each failed check carries a `fix`.
3. Give them the link and three lines: select what you don't follow and tap the sparkle; ask follow-ups in the same place; the cloud button saves the conversation to Notion (if connected). In Chrome or Edge the install icon in the address bar turns it into an app.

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

The app has **no login**: whoever can open it can read the library and spend the user's agent usage. By default it listens only on this computer. Never expose it to the internet.

- **Home Wi-Fi.** If they trust everyone on that network, put `HOST=0.0.0.0` in `.env` and restart; the log prints the address, such as `http://192.168.1.5:8377`. Say in one line that anyone on the Wi-Fi can open it. Put the address in `.env` as `PUBLIC_URL` so links saved to Notion work on the phone too. On an iPhone or iPad: Safari, Share, "Add to Home Screen". On Android, plain `http` gives only a shortcut, not an installed app.
- **Anywhere, and as an installed app on Android.** With Tailscale on both devices: `tailscale serve --bg --https=8377 http://127.0.0.1:8377` (never `tailscale funnel`). Put the address it prints in `.env` as `PUBLIC_URL`, restart, and tell the user to open it on the device and install it from the browser menu.

## Update an existing copy

`git pull && npm ci && npm run build`, then restart. The library lives in `data/`; never delete it.

## Working on the code

- `npm run dev` serves the client with reload and forwards `/api` to a running `npm start`. For experiments, use a separate library: `DATA_DIR=/tmp/pr PORT=8399 npm start`.
- Before finishing: `npm run check && npm test && npm run build`.
- The server runs TypeScript directly in Node, so only erasable syntax works (no enums, no constructor parameter properties).

| Where | What |
| --- | --- |
| `server/arxiv.ts` | downloads a paper's HTML and cleans it |
| `server/agent.ts` | the prompts, one running answer per highlight, Claude |
| `server/notion.ts` | signing in to Notion and saving conversations there |
| `server/acp.ts` | every other agent, over the Agent Client Protocol |
| `server/visual-fence.ts` | lifts drawings out of an ACP agent's text |
| `server/settings.ts` | setup choices, kept in `data/` |
| `client/src/i18n.ts` | interface text in Russian, keyed by the English |
| `client/src/Reader.tsx`, `anchor.ts` | the paper, selections, and finding highlights again |
| `client/src/Thread.tsx`, `Visual.tsx` | the conversation sheet and its sandboxed drawings |

Papers are untrusted text. Keep it that way in code: agents run in an empty folder, in their read-only mode where they have one, and permission requests are refused except for lookups (`server/acp.ts`); the command to run can only come from the environment, never from the web API; and only the app itself writes to Notion, never the agent.
