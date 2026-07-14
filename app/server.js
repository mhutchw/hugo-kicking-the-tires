// server.js — a thin backend proxy between the browser and the Anthropic API.
//
// Why a backend at all? The Anthropic API key must stay secret. If the browser
// called Anthropic directly, anyone could open dev tools and steal the key.
// So the browser talks only to THIS server, and this server (holding the key
// from .env) is the only thing that talks to Anthropic.
//
// This server is intentionally "dumb": it keeps NO conversation state. The
// browser owns all the memory and sends the full history on every request.
// That's the whole point of the learning project — "memory" is just resending
// the previous turns each time.

require("dotenv").config();

const path = require("path");
const express = require("express");
const Anthropic = require("@anthropic-ai/sdk");

// The single cheapest currently-active Claude model. Change this string to try
// a bigger model; max_tokens caps reply length (and therefore cost).
const MODEL = "claude-haiku-4-5";
const MAX_TOKENS = 1024;

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey || apiKey === "sk-ant-your-key-here") {
  console.error(
    "\n[!] No ANTHROPIC_API_KEY found.\n" +
      "    Copy .env.example to .env and paste your real key, then run again:\n" +
      "        cp .env.example .env\n" +
      "        # edit .env, then:\n" +
      "        npm start\n"
  );
  process.exit(1);
}

const client = new Anthropic({ apiKey });

const app = express();
app.use(express.json({ limit: "1mb" }));

// Serve the static frontend (index.html, app.js, styles.css).
app.use(express.static(path.join(__dirname, "public")));

// The one API endpoint. The browser sends:
//   { messages: [ {role, content}, ... ],   <- the FULL history of one chat tab
//     system:   "optional system prompt" }  <- shared user settings / style
// We forward it to Anthropic and return the assistant's text reply.
app.post("/api/chat", async (req, res) => {
  const { messages, system } = req.body || {};

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages must be a non-empty array" });
  }

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      // `system` is where the shared, user-editable style prompt goes. Sending
      // undefined (rather than "") when it's blank keeps the request clean.
      system: system && system.trim() ? system : undefined,
      // `messages` is the entire conversation history for this tab. Resending
      // it every time is what gives the model "memory" of earlier turns.
      messages,
    });

    // Pull the plain text out of the response content blocks.
    const text = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");

    res.json({ text });
  } catch (err) {
    console.error("Anthropic API error:", err?.message || err);
    // Surface a clean message to the UI; hide internals.
    res.status(502).json({
      error: err?.message || "Something went wrong talking to the model.",
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n  LLM memory chat running at http://localhost:${PORT}`);
  console.log(`  Model: ${MODEL} (max_tokens: ${MAX_TOKENS})\n`);
});
