# Paper Reader

Read arXiv papers and have any passage explained in place, by the coding agent you already use.

[Русская версия](README.ru.md)

[![Paper Reader: a paper with an explanation open over it](docs/preview.jpg)](docs/demo.mp4)

**[Watch the demo](docs/demo.mp4)**. Everything in it is the real app; waiting for answers is sped up.

- **Explains what you select.** A plain definition, a comparison to something you know, an example and a near-miss, often with a drawing. The agent has the whole paper, so the answer fits this paper and not the term in general.
- **Keeps the conversation at the passage.** Ask follow-ups, come back later, or ask what to read next and add it with one tap.
- **Built for reading.** Highlights, notes, an ordered reading list, focus mode, text size, dark mode. Made for a tablet, works on a phone and a computer.
- **Yours.** Runs on your computer and keeps your library in one local file.

## Set it up with your agent

Give Claude Code, Codex or another coding agent this message:

> Set up https://github.com/lukivan8/paper-reader for me. Follow AGENTS.md.

It installs the app, connects itself as the one who explains, asks you a couple of questions, and gives you a link.

## Set it up yourself

You need macOS or Linux, [Node.js](https://nodejs.org) 22.18 or newer, and a coding agent you are signed in to.

```sh
git clone https://github.com/lukivan8/paper-reader.git
cd paper-reader
npm ci
npm run build
npm start
```

Open http://localhost:8377. The first screen checks your agent and asks what you already know, so explanations can build on it. If something does not work, `npm run doctor` says what is missing.

## How to use it

1. **Add a paper.** Paste an arXiv link or ID. On Android, the installed app also appears in the share menu.
2. **Select what you don't follow**, a word or a whole paragraph, and tap ✨. Send it empty for an explanation, or type a question.
3. **Go further.** Type a follow-up, or tap the compass for what to read next. **+** beside a paper adds it to your library.
4. **Highlight** with the marker. Yellow is a highlight, green has a conversation; tap either to open it.
5. **Take notes** with the notebook button. The questions there are starters; your own go in `data/note-questions.md`, one per line. The check marks the paper finished.
6. **Order your reading.** In the library, swipe a paper left to put it on the reading list, or right to delete it. In the list, drag to reorder and swipe left when done.

The gear in the library opens setup again.

## Which agents work

| Agent | How | State |
| --- | --- | --- |
| Claude Code | Claude Agent SDK | Tested |
| Codex | [ACP](https://agentclientprotocol.com) | Tested |
| Gemini CLI, OpenCode, GitHub Copilot CLI, Cursor CLI, Goose, Qwen Code, Kimi CLI | ACP | Should work, not tested yet |
| Any other ACP agent | `AGENT_COMMAND` in `.env` | Depends on the agent |

Paper Reader uses the sign-in the agent already has, so questions count toward that account's usage. Each new passage sends the text of the paper. If you try one of the untested agents, please [say how it went](https://github.com/lukivan8/paper-reader/issues).

With Claude you can also save explanations to Notion, through the Notion connector of your Claude account. Setup creates the two databases it needs. Creating them is new and has not been tested yet.

## On your phone or tablet

Paper Reader has **no login** and listens only on your computer. Do not put it on the open internet: whoever can open it can read your library and use your agent. A private network such as [Tailscale](https://tailscale.com) works well:

```sh
tailscale serve --bg --https=8377 http://127.0.0.1:8377
```

Open the address it prints on your device and add it to the home screen.

## Good to know

- Only papers with an HTML version on arXiv or ar5iv open. Most recent ones have it; some older ones and PDF-only submissions do not.
- Explanations come from a language model and can be wrong. The paper is right there: check it.
- A paper is text from a stranger, and it goes to your agent. Agents therefore run in an empty folder, in read-only mode where they have one, and requests for permission are refused except for looking things up. An agent may still read files on your computer or use tools you connected to it, depending on its own settings.
- Your library is in `data/`. Back up that folder; `git pull` does not touch it.

## Contributing

[AGENTS.md](AGENTS.md) has the map of the code and the checks to run, for people as well as agents.

MIT licence. The paper stylesheet comes from [ar5iv-css](https://github.com/dginev/ar5iv-css); see [third-party notices](THIRD_PARTY_NOTICES.md). Not affiliated with arXiv.
