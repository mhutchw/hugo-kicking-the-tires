# LLM Memory Chat

A tiny ChatGPT/Claude-like chat app built to **learn how conversational memory works**.

The whole point: an LLM has no built-in memory. What feels like "remembering"
earlier messages is just the app **resending the full conversation history** on
every request. This project makes that mechanism visible and easy to poke at.

## Features

- **Chat tabs across the top** (not a sidebar), **max 3 at a time**.
- **Per-chat memory** — each tab is its own conversation. Every reply sees all
  earlier messages *in that tab*, and nothing from the other tabs.
- **Editable system prompt** (⚙ Settings) that is injected into **every** request
  in **every** chat — use it to control the style/tone/persona of replies.
- State is saved to `localStorage`, so a refresh keeps your chats and settings.

## How memory works here (the learning bit)

1. The browser keeps a `messages` array per tab: `[{role, content}, ...]`.
2. When you send a message, the browser POSTs that tab's **entire** array to the
   local server (`/api/chat`), which forwards it to Claude.
3. The reply is appended to the same array, so the **next** message includes it too.
4. Open a new tab → a fresh empty array → the model starts with no memory.

Open your browser's **dev tools → Network**, send a few messages, and inspect the
`/api/chat` request payload — you'll literally see the whole history being resent.
That resend *is* the memory.

The API key lives only in the server's `.env` and is never sent to the browser.

## Run it

Requires Node.js (v18+).

```bash
cd app
npm install
cp .env.example .env      # then edit .env and paste your real Anthropic API key
npm start
```

Open <http://localhost:3000>.

## Tuning knobs (in `server.js`)

- `MODEL` — pinned to `claude-haiku-4-5`, the cheapest currently-active Claude
  model. Swap it for a bigger model any time.
- `MAX_TOKENS` — caps reply length (and therefore cost); currently `1024`.

## Things to try (to *see* memory working)

- Say "My name is Sam", then "What's my name?" in the **same** tab → it remembers.
- Ask "What's my name?" in a **second** tab → it doesn't know (separate memory).
- Set a system prompt like *"Always reply in one short rhyming couplet"* → the
  style applies everywhere, including new tabs.
