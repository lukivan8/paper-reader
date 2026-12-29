# Paper Reader

Read arXiv papers and have any passage explained in place, by the coding agent you already use.

[Русская версия](README.ru.md)

[![Paper Reader: a paper with an explanation open over it](docs/preview.jpg)](docs/demo.mp4)

**[Watch the demo](docs/demo.mp4)**. Everything in it is the real app; waiting for answers is sped up.

- **Explains what you select.** A plain definition, a comparison to something you know, an example and a near-miss, often with a drawing. The agent has the whole paper, so the answer fits this paper and not the term in general.
- **Keeps the conversation at the passage.** Ask follow-ups, come back later, or ask what to read next and add it with one tap.
- **Built for reading.** Highlights, notes, an ordered reading list, focus mode, text size, dark mode. Made for a tablet, works on a phone and a computer.
- **Saves to Notion.** One tap files the whole conversation next to its paper, with a short summary. Works with any agent.
- **In your language.** Explanations and drawings come in the language you choose; the papers stay in English. The app itself speaks English and Russian.
- **Browser or app.** Open it in a browser, or install it (it is a PWA) on a computer, tablet or phone, at home over Wi-Fi or through a private network.
- **Yours.** Runs on your computer and keeps your library in one local file.

## Set it up with your agent

Give Claude Code, Codex, Antigravity or another coding agent this message:

> Set up https://github.com/lukivan8/paper-reader for me. Follow AGENTS.md.

It does the rest:

1. installs and starts the app, and connects itself as the one who explains;
2. asks what you know, what you want to read about and whether English papers suit you;
3. connects Notion if you want it: you press Allow once, it checks the rest;
4. suggests a few papers for you and puts the ones you choose in your library.

## Set it up yourself

You need macOS or Linux, [Node.js](https://nodejs.org) 22.18 or newer, and a coding agent you are signed in to.

```sh
git clone https://github.com/lukivan8/paper-reader.git
cd paper-reader
npm ci
npm run build
npm start
```

Open http://localhost:8377. The first screen checks your agent, asks for your language and what you already know, and can connect Notion. If something does not work, `npm run doctor` says what is missing.

## How to use it

1. **Add a paper.** Paste an arXiv link or ID. On Android, the installed app also appears in the share menu.
2. **Select what you don't follow**, a word or a whole paragraph, and tap ✨. Send it empty for an explanation, or type a question.
3. **Go further.** Type a follow-up, or tap the compass for what to read next. **+** beside a paper adds it to your library.
4. **Highlight** with the marker. Yellow is a highlight, green has a conversation; tap either to open it.
5. **Take notes** with the notebook button. The questions there are starters; your own go in `data/note-questions.md`, one per line. The check marks the paper finished.
6. **Save to Notion** with the cloud button in a conversation. Tap it again later to open the page.
7. **Order your reading.** In the library, swipe a paper left to put it on the reading list, or right to delete it. In the list, drag to reorder and swipe left when done.

The gear in the library opens setup again.

## Which agents work

| Agent | How | State |
| --- | --- | --- |
| Claude Code | Claude Agent SDK | Tested |
| Codex | [ACP](https://agentclientprotocol.com) | Tested |
| Antigravity CLI (`agy`), with Gemini and its other models | ACP | Tested |
| Gemini CLI, OpenCode, GitHub Copilot CLI, Cursor CLI, Goose, Qwen Code, Kimi CLI | ACP | Should work, not tested yet |
| Any other ACP agent | `AGENT_COMMAND` in `.env` | Depends on the agent |

Paper Reader uses the sign-in the agent already has, so questions count toward that account's usage. Each new passage sends the text of the paper. If you try one of the untested agents, please [say how it went](https://github.com/lukivan8/paper-reader/issues).

## Notion

Setup has a **Connect Notion** button. Notion asks for your permission, then the app creates two private databases: Papers and Lookups. When you save a conversation, your agent writes the summary and the app files it; the agent itself never gets access to your Notion. The sign-in is kept in `data/`. Drawings stay in Paper Reader, and each page links back to them.

## In a browser, as an app, on other devices

On the computer where it runs, open http://localhost:8377 in any browser. In Chrome or Edge, the install icon in the address bar makes it an app with its own window.

For other devices, remember that Paper Reader has **no login**: whoever can open it can read your library and use your agent. It listens only on your computer until you change that. Never put it on the open internet.

**Home Wi-Fi.** Put `HOST=0.0.0.0` in `.env` and restart. The terminal prints an address such as `http://192.168.1.5:8377`. Everyone on that Wi-Fi can open it, so do this only on a network you trust. On an iPhone or iPad, open it in Safari and choose Share → Add to Home Screen. Android gives you a shortcut; installing there needs `https`, as below.

**Anywhere.** A private network such as [Tailscale](https://tailscale.com) reaches only your own devices and gives you `https`, so the app installs on Android too and appears in its share menu:

```sh
tailscale serve --bg --https=8377 http://127.0.0.1:8377
```

The computer has to be on while you read.

## Good to know

- Only papers with an HTML version on arXiv or ar5iv open. Most recent ones have it; some older ones and PDF-only submissions do not.
- Explanations come from a language model and can be wrong. The paper is right there: check it.
- A paper is text from a stranger, and it goes to your agent. Agents therefore run in an empty folder, in read-only mode where they have one, and requests for permission are refused except for looking things up. An agent may still read files on your computer or use tools you connected to it, depending on its own settings.
- Your library is in `data/`. Back up that folder; `git pull` does not touch it.

## Contributing

[AGENTS.md](AGENTS.md) has the map of the code and the checks to run, for people as well as agents.

MIT licence. The paper stylesheet comes from [ar5iv-css](https://github.com/dginev/ar5iv-css); see [third-party notices](THIRD_PARTY_NOTICES.md). Not affiliated with arXiv.
