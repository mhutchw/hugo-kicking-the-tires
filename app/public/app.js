// app.js — all the client logic for the memory chat.
//
// THE BIG IDEA (this is the whole learning project):
//   The model has no built-in memory. What looks like "remembering" earlier
//   messages is just us resending the ENTIRE conversation history on every
//   request. Each tab keeps its own `messages` array; when you send a message
//   we POST that whole array to the server, which forwards it to Claude.
//
//   - Same tab  -> full history is resent   -> the model "remembers".
//   - New tab   -> fresh empty history      -> the model starts clean.
//   - Settings  -> a shared system prompt sent with every request everywhere.

const MAX_CHATS = 3;
const STORAGE_KEY = "llm-memory-chat/state";

// ---- State ----------------------------------------------------------------
// chats: up to MAX_CHATS independent conversations.
//   each = { id, title, messages: [ { role: 'user'|'assistant', content } ] }
// systemPrompt: shared across all chats, injected into every request.
let state = {
  chats: [],
  activeChatId: null,
  systemPrompt: "",
};

let sending = false; // guards against double-sends while awaiting a reply

// ---- Persistence ----------------------------------------------------------
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.chats)) state = parsed;
    }
  } catch (_) {
    /* ignore corrupt storage */
  }
  // Always have at least one chat to type into.
  if (state.chats.length === 0) newChat();
  if (!state.chats.some((c) => c.id === state.activeChatId)) {
    state.activeChatId = state.chats[0].id;
  }
}

// ---- Chat helpers ---------------------------------------------------------
function newChat() {
  if (state.chats.length >= MAX_CHATS) return;
  const id = "chat_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  const chat = { id, title: "Chat " + (state.chats.length + 1), messages: [] };
  state.chats.push(chat);
  state.activeChatId = id;
  save();
  render();
}

function closeChat(id) {
  state.chats = state.chats.filter((c) => c.id !== id);
  if (state.chats.length === 0) {
    newChat(); // never leave zero tabs
    return;
  }
  if (state.activeChatId === id) {
    state.activeChatId = state.chats[0].id;
  }
  save();
  render();
}

function activeChat() {
  return state.chats.find((c) => c.id === state.activeChatId);
}

// ---- Rendering ------------------------------------------------------------
const tabsEl = document.getElementById("tabs");
const newTabBtn = document.getElementById("new-tab");
const messagesEl = document.getElementById("messages");
const inputEl = document.getElementById("input");
const sendBtn = document.getElementById("send");

function renderTabs() {
  tabsEl.innerHTML = "";
  for (const chat of state.chats) {
    const tab = document.createElement("div");
    tab.className = "tab" + (chat.id === state.activeChatId ? " active" : "");
    tab.onclick = () => {
      state.activeChatId = chat.id;
      save();
      render();
    };

    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = chat.title;
    tab.appendChild(title);

    const close = document.createElement("button");
    close.className = "close";
    close.textContent = "×"; // ×
    close.title = "Close chat";
    close.onclick = (e) => {
      e.stopPropagation();
      closeChat(chat.id);
    };
    tab.appendChild(close);

    tabsEl.appendChild(tab);
  }
  // Enforce the 3-chat limit in the UI.
  newTabBtn.disabled = state.chats.length >= MAX_CHATS;
}

function renderMessages() {
  messagesEl.innerHTML = "";
  const chat = activeChat();

  if (!chat.messages.length) {
    const hint = document.createElement("div");
    hint.className = "empty-hint";
    hint.textContent =
      "New chat. Everything you say here builds this tab's memory — " +
      "each reply sees all earlier messages in this tab, but nothing from the others.";
    messagesEl.appendChild(hint);
    return;
  }

  for (const m of chat.messages) {
    const el = document.createElement("div");
    if (m._error) {
      el.className = "msg error";
    } else {
      el.className = "msg " + (m.role === "user" ? "user" : "assistant");
    }
    el.textContent = m.content;
    messagesEl.appendChild(el);
  }

  if (sending) {
    const el = document.createElement("div");
    el.className = "msg thinking";
    el.textContent = "thinking…";
    messagesEl.appendChild(el);
  }

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function render() {
  renderTabs();
  renderMessages();
  sendBtn.disabled = sending;
}

// ---- Sending a message (where memory happens) -----------------------------
async function send() {
  if (sending) return;
  const text = inputEl.value.trim();
  if (!text) return;

  const chat = activeChat();

  // 1. Append the user's message to THIS tab's history.
  chat.messages.push({ role: "user", content: text });

  // Give the tab a title from its first user message.
  if (chat.messages.filter((m) => m.role === "user").length === 1) {
    chat.title = text.slice(0, 24) + (text.length > 24 ? "…" : "");
  }

  inputEl.value = "";
  autoGrow();
  sending = true;
  save();
  render();

  try {
    // 2. Send the ENTIRE history of this tab + the shared system prompt.
    //    Resending the whole `messages` array is what gives "memory".
    //    We strip any past error bubbles (and our internal `_error` flag) so
    //    they aren't sent to the model as real conversation turns.
    const history = chat.messages
      .filter((m) => !m._error)
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: history,
        system: state.systemPrompt,
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");

    // 3. Append the assistant's reply to the same tab's history so the NEXT
    //    message will include it too.
    chat.messages.push({ role: "assistant", content: data.text });
  } catch (err) {
    // Render the failure as an error bubble. Note: this bubble is NOT added to
    // the history we resend, so a transient error won't poison later requests.
    chat.messages.push({
      role: "assistant",
      content: "Error: " + (err.message || "something went wrong"),
      _error: true,
    });
  } finally {
    sending = false;
    save();
    render();
  }
}

// ---- Composer behavior ----------------------------------------------------
function autoGrow() {
  inputEl.style.height = "auto";
  inputEl.style.height = Math.min(inputEl.scrollHeight, 160) + "px";
}

inputEl.addEventListener("input", autoGrow);
inputEl.addEventListener("keydown", (e) => {
  // Enter sends; Shift+Enter makes a newline.
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    send();
  }
});
sendBtn.addEventListener("click", send);
newTabBtn.addEventListener("click", newChat);

// ---- Settings modal -------------------------------------------------------
const settingsOverlay = document.getElementById("settings-overlay");
const settingsBtn = document.getElementById("settings-btn");
const systemPromptInput = document.getElementById("system-prompt");
const settingsSave = document.getElementById("settings-save");
const settingsCancel = document.getElementById("settings-cancel");

settingsBtn.addEventListener("click", () => {
  systemPromptInput.value = state.systemPrompt;
  settingsOverlay.hidden = false;
});
settingsCancel.addEventListener("click", () => {
  settingsOverlay.hidden = true;
});
settingsSave.addEventListener("click", () => {
  state.systemPrompt = systemPromptInput.value;
  save();
  settingsOverlay.hidden = true;
});
settingsOverlay.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) settingsOverlay.hidden = true;
});

// ---- Boot -----------------------------------------------------------------
load();
render();
