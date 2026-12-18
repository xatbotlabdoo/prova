const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");
const chatMessages = document.querySelector("#chat-messages");
const reasoningToggle = document.querySelector("#reasoning-toggle");
const sendButton = chatForm.querySelector(".send-btn");
const clearButton = document.querySelector("#clear-chat");
const newChatButton = document.querySelector("#new-chat");
const conversationList = document.querySelector("#conversation-list");
const conversationSearch = document.querySelector("#conversation-search");
const exportButton = document.querySelector("#export-chat");
const messageSearchToggle = document.querySelector("#message-search-toggle");
const messageSearch = document.querySelector("#message-search");
const messageSearchInput = document.querySelector("#message-search-input");
const messageSearchCount = document.querySelector("#message-search-count");
const messageSearchPrev = document.querySelector("#message-search-prev");
const messageSearchNext = document.querySelector("#message-search-next");
const WORKER_URL = "https://labdoo.prova-labdoo.workers.dev";
const STORAGE_KEY = "labdoo-chat-conversations-v1";
const welcomeText = "Escriu un missatge per començar.";
const defaultTitle = "Nova conversa";

let conversations = loadConversations();
let activeConversationId = conversations[0]?.id || null;
let roomReady = null;
let isSending = false;
let messageSearchMatches = [];
let currentSearchMatch = -1;

const welcomeQuestions = [
  "Què és Labdoo?", "Com puc donar un ordinador?", "Com puc col·laborar?",
  "On puc portar un ordinador?", "Qui pot rebre un ordinador?", "Com funciona una donació?",
  "Puc ajudar com a voluntari?", "Com puc fer arribar un ordinador a una escola?",
  "Què passa amb els ordinadors donats?", "Com puc organitzar una recollida?",
  "Quins projectes educatius hi ha?", "Com puc difondre Labdoo?",
];

const followUpQuestions = [
  "M'ho pots explicar amb més detall?", "Quins passos he de seguir?", "Com puc començar?",
  "On puc trobar més informació?", "Què necessito per fer-ho?", "Amb qui puc contactar?",
  "Hi ha alguna altra manera de col·laborar?", "Em pots donar un exemple?",
  "Quant de temps es triga?", "Què hauria de fer primer?", "Hi ha algun requisit?",
  "Pots recomanar-me el següent pas?",
];

const allowedTags = new Set([
  "a", "b", "blockquote", "br", "code", "div", "em", "h1", "h2", "h3", "h4", "h5", "h6",
  "hr", "i", "input", "label", "li", "ol", "p", "pre", "s", "small", "span", "strong", "sub",
  "sup", "table", "tbody", "td", "th", "thead", "tr", "u", "ul", "button", "time", "svg", "rect", "path",
]);
const allowedClasses = new Set([
  "ans", "msg", "message-error", "message-time", "suggestion-list", "suggestion-btn", "retry-btn",
  "typing-dots", "labdoo-card", "labdoo-title", "labdoo-text", "labdoo-list", "labdoo-subcard",
  "labdoo-subcard-title", "message-actions", "copy-response-btn",
  "answer-choice-group", "answer-choice", "answer-input-group", "answer-input", "answer-submit",
]);
const dangerousTags = new Set(["script", "style", "iframe", "object", "embed", "form"]);

function loadConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((item) => item && typeof item.id === "string").map((item) => ({
      id: item.id,
      title: typeof item.title === "string" ? item.title : defaultTitle,
      room: typeof item.room === "string" ? item.room : null,
      token: typeof item.token === "string" ? item.token : null,
      messagesHTML: typeof item.messagesHTML === "string" ? item.messagesHTML : "",
      reasoningEnabled: typeof item.reasoningEnabled === "boolean" ? item.reasoningEnabled : true,
      updatedAt: Number(item.updatedAt) || Date.now(),
    }));
  } catch {
    return [];
  }
}

function getActiveConversation() {
  return conversations.find((item) => item.id === activeConversationId) || null;
}

function saveConversations() {
  const active = getActiveConversation();
  if (active) {
    active.messagesHTML = chatMessages.innerHTML;
    active.updatedAt = Date.now();
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    // Keep the chat usable if browser storage is unavailable or full.
  }
}

function pickRandomQuestions(questions, count = 3) {
  const shuffled = [...questions];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

function isNearLatest() {
  return chatMessages.scrollHeight - chatMessages.scrollTop - chatMessages.clientHeight < 90;
}

function scrollToLatest() {
  chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: "smooth" });
}

function addTimestamp(bubble) {
  const timestamp = document.createElement("time");
  timestamp.className = "message-time";
  timestamp.dateTime = new Date().toISOString();
  timestamp.textContent = new Intl.DateTimeFormat("ca-ES", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  bubble.append(timestamp);
}

function createBubble(className) {
  const followLatest = isNearLatest();
  const bubble = document.createElement("div");
  bubble.className = className;
  chatMessages.append(bubble);
  if (followLatest) scrollToLatest();
  return bubble;
}

function addMessage(text, className = "msg") {
  const bubble = createBubble(className);
  bubble.append(document.createTextNode(text));
  addTimestamp(bubble);
  return bubble;
}

function addCopyButton(bubble) {
  const actions = document.createElement("div");
  actions.className = "message-actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-response-btn";
  button.setAttribute("aria-label", "Copia la resposta");
  button.title = "Copia la resposta";
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><rect x="8" y="8" width="12" height="13" rx="1.5"></rect><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v11A1.5 1.5 0 0 0 5.5 18H8"></path></svg>';
  actions.append(button);
  bubble.append(actions);
}

function addQuestionSuggestions(after, questions) {
  if (!after) return;
  const suggestions = document.createElement("div");
  suggestions.className = "suggestion-list";
  suggestions.setAttribute("role", "group");
  suggestions.setAttribute("aria-label", "Preguntes suggerides");
  questions.forEach((question) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "suggestion-btn";
    button.dataset.question = question;
    button.textContent = question;
    suggestions.append(button);
  });
  after.after(suggestions);
}

function removeQuestionSuggestions() {
  chatMessages.querySelectorAll(".suggestion-list").forEach((suggestions) => suggestions.remove());
}

function addTypingIndicator(bubble) {
  bubble.setAttribute("role", "status");
  bubble.setAttribute("aria-label", "Escrivint");
  const dots = document.createElement("span");
  dots.className = "typing-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.innerHTML = "<span></span><span></span><span></span>";
  bubble.append(dots);
}

function addTypingMessage() {
  const bubble = createBubble("ans");
  addTypingIndicator(bubble);
  return bubble;
}

function resizeInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = `${chatInput.scrollHeight}px`;
}

function updateMessageSearch() {
  chatMessages.querySelectorAll(".search-match").forEach((bubble) => {
    bubble.classList.remove("search-match", "is-current-match");
  });
  const query = messageSearchInput.value.trim().toLocaleLowerCase("ca");
  messageSearchMatches = query
    ? [...chatMessages.querySelectorAll(".msg, .ans")].filter((bubble) => {
      const copy = bubble.cloneNode(true);
      copy.querySelectorAll(".message-time, .message-actions, .suggestion-list, .retry-btn, .typing-dots").forEach((item) => item.remove());
      return (copy.innerText || copy.textContent || "").toLocaleLowerCase("ca").includes(query);
    })
    : [];
  currentSearchMatch = messageSearchMatches.length ? 0 : -1;
  messageSearchMatches.forEach((bubble) => bubble.classList.add("search-match"));
  messageSearchCount.textContent = messageSearchMatches.length
    ? `1 de ${messageSearchMatches.length}`
    : query ? "0 resultats" : "0 resultats";
  messageSearchPrev.disabled = messageSearchMatches.length < 2;
  messageSearchNext.disabled = messageSearchMatches.length < 2;
  if (currentSearchMatch >= 0) setCurrentSearchMatch(false);
}

function setCurrentSearchMatch(scroll = true) {
  messageSearchMatches.forEach((bubble, index) => {
    bubble.classList.toggle("is-current-match", index === currentSearchMatch);
  });
  messageSearchCount.textContent = messageSearchMatches.length
    ? `${currentSearchMatch + 1} de ${messageSearchMatches.length}`
    : messageSearchInput.value.trim() ? "0 resultats" : "0 resultats";
  if (scroll && messageSearchMatches[currentSearchMatch]) {
    messageSearchMatches[currentSearchMatch].scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function moveSearchMatch(direction) {
  if (!messageSearchMatches.length) return;
  currentSearchMatch = (currentSearchMatch + direction + messageSearchMatches.length) % messageSearchMatches.length;
  setCurrentSearchMatch();
}

function safeReplyFragment(html) {
  const parsed = new DOMParser().parseFromString(String(html), "text/html");
  const fragment = document.createDocumentFragment();

  function copySafeNode(source, destination) {
    if (source.nodeType === Node.TEXT_NODE) {
      destination.append(document.createTextNode(source.textContent));
      return;
    }
    if (source.nodeType !== Node.ELEMENT_NODE) return;
    const tag = source.tagName.toLowerCase();
    if (dangerousTags.has(tag)) return;
    if (!allowedTags.has(tag)) {
      [...source.childNodes].forEach((child) => copySafeNode(child, destination));
      return;
    }

    const clean = source.namespaceURI === "http://www.w3.org/2000/svg"
      ? document.createElementNS(source.namespaceURI, tag)
      : document.createElement(tag);
    for (const attribute of source.attributes) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;
      if (name === "class") {
        const classes = value.split(/\s+/).filter((className) => allowedClasses.has(className));
        if (classes.length) clean.className = classes.join(" ");
      } else if (["title", "role", "aria-label", "aria-hidden", "datetime", "data-question", "data-answer", "placeholder", "viewbox", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "x", "y", "width", "height", "rx", "d"].includes(name)) {
        clean.setAttribute(name === "viewbox" ? "viewBox" : name, value);
      } else if (tag === "button" && name === "type" && value === "button") {
        clean.type = "button";
      } else if (tag === "input" && name === "type" && value.toLowerCase() === "checkbox") {
        clean.type = "checkbox";
      } else if (tag === "input" && name === "type" && value.toLowerCase() === "text") {
        clean.type = "text";
      } else if (tag === "input" && ["checked", "disabled"].includes(name)) {
        clean.setAttribute(name, "");
      } else if (tag === "a" && name === "href") {
        try {
          const url = new URL(value, window.location.href);
          if (["http:", "https:", "mailto:"].includes(url.protocol)) clean.href = url.href;
        } catch {
          // Ignore invalid links.
        }
      }
    }
    if (tag === "a" && clean.href) {
      clean.target = "_blank";
      clean.rel = "noopener noreferrer";
    }
    destination.append(clean);
    if (tag !== "br" && tag !== "hr" && tag !== "input") {
      [...source.childNodes].forEach((child) => copySafeNode(child, clean));
    }
  }

  [...parsed.body.childNodes].forEach((node) => copySafeNode(node, fragment));
  return fragment;
}

function showReply(bubble, html) {
  const followLatest = isNearLatest();
  bubble.removeAttribute("role");
  bubble.removeAttribute("aria-label");
  bubble.classList.remove("message-error");
  bubble.replaceChildren(safeReplyFragment(html));
  addTimestamp(bubble);
  addCopyButton(bubble);
  updateMessageSearch();
  if (followLatest) scrollToLatest();
}

function showError(bubble, message, error) {
  bubble.removeAttribute("role");
  bubble.removeAttribute("aria-label");
  bubble.setAttribute("role", "alert");
  bubble.classList.add("message-error");
  let detail = "Hi ha hagut un problema temporal. Torna-ho a provar.";
  if (error?.status === 429) {
    detail = "S’han fet massa peticions seguides. Espera un moment i torna-ho a provar.";
  } else if (error?.status >= 500) {
    detail = "El servei no està disponible ara mateix. Torna-ho a provar d’aquí a una estona.";
  } else if (error?.status === 401 || error?.status === 403) {
    detail = "No s’ha pogut validar la sessió de la conversa. Prova de crear-ne una de nova.";
  } else if (error instanceof TypeError) {
    detail = "No s’ha pogut connectar amb el servei. Comprova la connexió a internet i torna-ho a provar.";
  }
  bubble.replaceChildren(document.createTextNode("No s’ha pogut obtenir una resposta. "));
  const explanation = document.createElement("p");
  explanation.textContent = detail;
  bubble.append(explanation);
  addTimestamp(bubble);
  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.className = "retry-btn";
  retryButton.dataset.question = message;
  retryButton.textContent = "Torna-ho a provar";
  bubble.append(retryButton);
  updateMessageSearch();
}

async function post(path, data) {
  const res = await fetch(`${WORKER_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  let json;
  try {
    json = await res.json();
  } catch {
    const error = new Error("El servei ha retornat una resposta invàlida.");
    error.status = res.status;
    throw error;
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    const error = new Error("El servei ha retornat una resposta invàlida.");
    error.status = res.status;
    throw error;
  }
  if (!res.ok) {
    const error = new Error(json.error || "Request failed");
    error.status = res.status;
    throw error;
  }
  return json;
}

async function streamAnswer(data, bubble) {
  const res = await fetch(`${WORKER_URL}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    let message = "El servei no ha pogut generar la resposta.";
    try {
      const json = await res.json();
      if (typeof json.error === "string") message = json.error;
    } catch {}
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }
  if (!res.body) throw new Error("El servei no suporta la resposta en temps real.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer = "";
  let done = false;
  let renderTimer = null;

  const renderPartialAnswer = () => {
    renderTimer = null;
    bubble.replaceChildren(safeReplyFragment(answer));
    if (isNearLatest()) chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  const schedulePartialAnswer = () => {
    if (renderTimer === null) {
      renderTimer = window.setTimeout(renderPartialAnswer, 50);
    }
  };

  const consumeFrame = (frame) => {
    for (const line of frame.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") {
        done = true;
        return;
      }
      const event = JSON.parse(payload);
      if (typeof event.error === "string") throw new Error(event.error);
      if (typeof event.delta === "string") {
        const isFirstDelta = !answer;
        answer += event.delta;
        if (isFirstDelta) {
          bubble.removeAttribute("role");
          bubble.removeAttribute("aria-label");
          bubble.replaceChildren(safeReplyFragment(answer));
          if (isNearLatest()) chatMessages.scrollTop = chatMessages.scrollHeight;
        } else {
          schedulePartialAnswer();
        }
      }
    }
  };

  while (!done) {
    const { value, done: streamDone } = await reader.read();
    if (streamDone) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || "";
    frames.forEach(consumeFrame);
  }
  if (!answer.trim()) throw new Error("El servei no ha retornat cap resposta.");

  if (renderTimer !== null) {
    window.clearTimeout(renderTimer);
  }
  bubble.removeAttribute("role");
  bubble.removeAttribute("aria-label");
  bubble.replaceChildren(safeReplyFragment(answer));
  addTimestamp(bubble);
  addCopyButton(bubble);
  updateMessageSearch();
  if (isNearLatest()) scrollToLatest();
  return answer;
}

function ensureRoom() {
  const conversation = getActiveConversation();
  if (conversation?.room && conversation.token) return Promise.resolve();
  if (!roomReady) {
    roomReady = post("/create", {}).then((result) => {
      if (typeof result.room !== "string" || !result.room
        || typeof result.token !== "string" || !result.token) {
        throw new Error("El servei no ha pogut crear la conversa.");
      }
      conversation.room = result.room;
      conversation.token = result.token;
      saveConversations();
    }).catch((error) => {
      roomReady = null;
      throw error;
    });
  }
  return roomReady;
}

function renderConversationList() {
  conversationList.replaceChildren();
  const query = conversationSearch.value.trim().toLocaleLowerCase("ca");
  const visibleConversations = conversations.filter((conversation) =>
    conversation.title.toLocaleLowerCase("ca").includes(query));

  visibleConversations.forEach((conversation) => {
    const row = document.createElement("div");
    row.className = "conversation-row";
    if (conversation.id === activeConversationId) row.classList.add("is-active");

    const select = document.createElement("button");
    select.type = "button";
    select.className = "conversation-select";
    select.textContent = conversation.title;
    select.title = conversation.title;
    select.setAttribute("aria-current", conversation.id === activeConversationId ? "page" : "false");
    select.disabled = isSending;
    select.addEventListener("click", () => switchConversation(conversation.id));

    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "rename-conversation";
    rename.textContent = "✎";
    rename.setAttribute("aria-label", `Canvia el nom de la conversa: ${conversation.title}`);
    rename.title = "Canvia el nom";
    rename.disabled = isSending;
    rename.addEventListener("click", () => renameConversation(conversation.id));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete-conversation";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Esborra la conversa: ${conversation.title}`);
    remove.title = "Esborra aquesta conversa";
    remove.disabled = isSending;
    remove.addEventListener("click", () => deleteConversation(conversation.id));

    row.append(select, rename, remove);
    conversationList.append(row);
  });

  if (!visibleConversations.length) {
    const empty = document.createElement("p");
    empty.className = "conversation-empty";
    empty.textContent = conversations.length ? "No s’han trobat converses" : "Cap conversa";
    conversationList.append(empty);
  }
}

function updateConversationTitle() {
  renderConversationList();
}

function sanitizeSavedMessages(markup) {
  const fragment = safeReplyFragment(markup);
  chatMessages.replaceChildren(fragment);
}

function startConversationView(conversation) {
  roomReady = null;
  updateReasoningToggle();
  chatMessages.replaceChildren();
  if (conversation.messagesHTML) {
    sanitizeSavedMessages(conversation.messagesHTML);
  } else {
    const welcome = createBubble("ans");
    welcome.textContent = welcomeText;
    addQuestionSuggestions(welcome, pickRandomQuestions(welcomeQuestions));
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
  updateConversationTitle();
  updateMessageSearch();
  saveConversations();
}

function createConversation() {
  const conversation = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    title: defaultTitle,
    room: null,
    token: null,
    messagesHTML: "",
    reasoningEnabled: true,
    updatedAt: Date.now(),
  };
  conversations.unshift(conversation);
  activeConversationId = conversation.id;
  startConversationView(conversation);
  chatInput.value = "";
  resizeInput();
  chatInput.focus();
}

function updateReasoningToggle() {
  if (!reasoningToggle) return;
  const conversation = getActiveConversation();
  if (!conversation) return;
  const enabled = conversation.reasoningEnabled;
  reasoningToggle.textContent = `Raonament: ${enabled ? "activat" : "desactivat"}`;
  reasoningToggle.setAttribute("aria-pressed", String(enabled));
  reasoningToggle.title = `${enabled ? "Desactiva" : "Activa"} el raonament`;
}

function switchConversation(id) {
  if (isSending || id === activeConversationId) return;
  saveConversations();
  activeConversationId = id;
  const conversation = getActiveConversation();
  if (conversation) startConversationView(conversation);
}

function renameConversation(id) {
  if (isSending) return;
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation) return;
  const title = window.prompt("Escriu el nom de la conversa:", conversation.title);
  if (title === null) return;
  const cleanTitle = title.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!cleanTitle) return;
  conversation.title = cleanTitle;
  renderConversationList();
  saveConversations();
}

function deleteRemoteRoom(conversation) {
  if (!conversation.room || !conversation.token) return;
  fetch(`${WORKER_URL}/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: conversation.room, roomtoken: conversation.token }),
  }).catch(() => {});
}

function deleteConversation(id) {
  if (isSending) return;
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation || !window.confirm(`Vols esborrar la conversa «${conversation.title}»?`)) return;
  deleteRemoteRoom(conversation);
  conversations = conversations.filter((item) => item.id !== id);
  if (activeConversationId === id) {
    if (!conversations.length) {
      createConversation();
      return;
    }
    activeConversationId = conversations[0].id;
    startConversationView(getActiveConversation());
  } else {
    renderConversationList();
    saveConversations();
  }
}

function clearCurrentConversation() {
  if (isSending) return;
  const conversation = getActiveConversation();
  if (!conversation || !window.confirm("Vols esborrar els missatges d’aquesta conversa?")) return;
  deleteRemoteRoom(conversation);
  conversation.room = null;
  conversation.token = null;
  conversation.title = defaultTitle;
  conversation.messagesHTML = "";
  roomReady = null;
  startConversationView(conversation);
  chatInput.value = "";
  resizeInput();
  chatInput.focus();
}

function setBusy(busy) {
  isSending = busy;
  sendButton.disabled = busy;
  clearButton.disabled = busy;
  newChatButton.disabled = busy;
  chatInput.disabled = busy;
  if (reasoningToggle) reasoningToggle.disabled = busy;
  exportButton.disabled = busy;
  renderConversationList();
  chatMessages.querySelectorAll(".suggestion-btn, .retry-btn, .answer-choice, .answer-input, .answer-submit").forEach((button) => {
    button.disabled = busy;
  });
}

function sendAssistantAnswer(answer, controls) {
  const message = answer.trim();
  if (!message || isSending) return;
  controls?.remove();
  removeQuestionSuggestions();
  void sendMessage(message);
}

async function sendMessage(message, reply = null) {
  if (isSending) return;
  setBusy(true);
  const conversation = getActiveConversation();
  const title = message.replace(/\s+/g, " ").trim();
  if (conversation.title === defaultTitle) {
    conversation.title = title.length > 34 ? `${title.slice(0, 34).trimEnd()}…` : title;
    updateConversationTitle();
  }
  if (!reply) addMessage(message, "msg");
  const replyBubble = reply || addTypingMessage();
  if (reply) {
    reply.classList.remove("message-error");
    reply.replaceChildren();
    addTypingIndicator(reply);
  }
  renderConversationList();
  saveConversations();

  try {
    await ensureRoom();
    await streamAnswer({
      question: message,
      room: conversation.room,
      roomtoken: conversation.token,
      reasoningEnabled: conversation.reasoningEnabled,
    }, replyBubble);
    addQuestionSuggestions(replyBubble, pickRandomQuestions(followUpQuestions));
  } catch (error) {
    showError(replyBubble, message, error);
  } finally {
    setBusy(false);
    saveConversations();
    chatInput.focus();
  }
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Try the compatibility fallback when clipboard access is blocked.
    }
  }

  const temporary = document.createElement("textarea");
  temporary.value = text;
  temporary.setAttribute("readonly", "");
  temporary.style.position = "fixed";
  temporary.style.opacity = "0";
  document.body.append(temporary);
  temporary.select();
  temporary.setSelectionRange(0, temporary.value.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } finally {
    temporary.remove();
  }
  if (!copied) throw new Error("No s’ha pogut copiar");
}

async function copyReply(button) {
  const bubble = button.closest(".ans");
  const copy = bubble.cloneNode(true);
  copy.querySelectorAll(".message-time, .message-actions, .suggestion-list, .retry-btn").forEach((item) => item.remove());
  const text = copy.innerText || copy.textContent || "";
  try {
    await copyText(text.trim());
    button.classList.add("is-copied");
    button.setAttribute("aria-label", "Resposta copiada");
    button.title = "Copiada!";
    window.setTimeout(() => {
      button.classList.remove("is-copied");
      button.setAttribute("aria-label", "Copia la resposta");
      button.title = "Copia la resposta";
    }, 1400);
  } catch {
    button.title = "No s’ha pogut copiar";
  }
}

function exportConversation() {
  const conversation = getActiveConversation();
  if (!conversation) return;
  const lines = [`${conversation.title}`, "" ];
  chatMessages.querySelectorAll(".msg, .ans").forEach((bubble) => {
    const copy = bubble.cloneNode(true);
    copy.querySelectorAll(".message-time, .message-actions, .suggestion-list, .retry-btn, .typing-dots").forEach((item) => item.remove());
    const text = (copy.innerText || copy.textContent || "").trim();
    if (text && !bubble.hasAttribute("role")) lines.push(`${bubble.classList.contains("msg") ? "Tu" : "Labdoo"}: ${text}`, "");
  });
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const filename = conversation.title.toLocaleLowerCase("ca").replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "conversa-labdoo";
  link.download = `${filename}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function initialize() {
  if (!conversations.length) {
    const first = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      title: defaultTitle,
      room: null,
      token: null,
      messagesHTML: "",
      reasoningEnabled: true,
      updatedAt: Date.now(),
    };
    conversations.push(first);
    activeConversationId = first.id;
  }
  startConversationView(getActiveConversation());
}

conversationSearch.addEventListener("input", renderConversationList);
messageSearchToggle.addEventListener("click", () => {
  const isOpening = messageSearch.hidden;
  messageSearch.hidden = !isOpening;
  messageSearchToggle.setAttribute("aria-expanded", String(isOpening));
  messageSearchToggle.setAttribute("aria-label", isOpening ? "Tanca la cerca dins la conversa" : "Obre la cerca dins la conversa");
  if (isOpening) {
    messageSearchInput.focus();
  } else {
    messageSearchInput.value = "";
    updateMessageSearch();
    messageSearchToggle.focus();
  }
});
messageSearchInput.addEventListener("input", updateMessageSearch);
messageSearch.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    moveSearchMatch(event.shiftKey ? -1 : 1);
  }
});
messageSearchPrev.addEventListener("click", () => moveSearchMatch(-1));
messageSearchNext.addEventListener("click", () => moveSearchMatch(1));
chatMessages.addEventListener("click", (event) => {
  const copyButton = event.target.closest(".copy-response-btn");
  if (copyButton) {
    void copyReply(copyButton);
    return;
  }
  const retryButton = event.target.closest(".retry-btn");
  if (retryButton) {
    void sendMessage(retryButton.dataset.question, retryButton.closest(".ans"));
    return;
  }
  const answerChoice = event.target.closest(".answer-choice");
  if (answerChoice && !isSending) {
    sendAssistantAnswer(answerChoice.dataset.answer || answerChoice.textContent, answerChoice.closest(".answer-choice-group"));
    return;
  }
  const answerSubmit = event.target.closest(".answer-submit");
  if (answerSubmit && !isSending) {
    const group = answerSubmit.closest(".answer-input-group");
    const input = group?.querySelector(".answer-input");
    if (input) sendAssistantAnswer(input.value, group);
    return;
  }
  const suggestion = event.target.closest(".suggestion-btn");
  if (!suggestion || isSending) return;
  chatInput.value = suggestion.dataset.question;
  chatForm.requestSubmit();
});
chatMessages.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing || !event.target.matches(".answer-input")) return;
  event.preventDefault();
  const group = event.target.closest(".answer-input-group");
  const submit = group?.querySelector(".answer-submit");
  if (submit && !isSending) submit.click();
});

newChatButton.addEventListener("click", createConversation);
clearButton.addEventListener("click", clearCurrentConversation);
exportButton.addEventListener("click", exportConversation);
if (reasoningToggle) {
  reasoningToggle.addEventListener("click", () => {
    const conversation = getActiveConversation();
    if (!conversation || isSending) return;
    conversation.reasoningEnabled = !conversation.reasoningEnabled;
    updateReasoningToggle();
    saveConversations();
  });
}
chatInput.addEventListener("input", resizeInput);
chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

document.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
  if (event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (!isSending) createConversation();
  } else if (event.shiftKey && event.key.toLowerCase() === "e") {
    event.preventDefault();
    exportConversation();
  }
  if (event.key === "Escape" && document.activeElement === conversationSearch) {
    conversationSearch.value = "";
    renderConversationList();
    conversationSearch.blur();
  } else if (event.key === "Escape" && !messageSearch.hidden) {
    messageSearch.hidden = true;
    messageSearchInput.value = "";
    updateMessageSearch();
    messageSearchToggle.setAttribute("aria-expanded", "false");
    messageSearchToggle.setAttribute("aria-label", "Obre la cerca dins la conversa");
    messageSearchToggle.focus();
  }
});

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message || isSending) return;
  removeQuestionSuggestions();
  chatInput.value = "";
  resizeInput();
  void sendMessage(message);
});

initialize();
