const API_BASE = window.API_BASE || 'http://localhost:8080/api';
console.info('[ChatApp] Usando API base:', API_BASE);

const registerForm = document.getElementById('registerForm');
const registerUsername = document.getElementById('registerUsername');
const unregisterButton = document.getElementById('unregisterButton');
const userSelect = document.getElementById('activeUser');
const statusBar = document.getElementById('statusBar');

const contactForm = document.getElementById('contactForm');
const contactUsername = document.getElementById('contactUsername');

const groupForm = document.getElementById('groupForm');
const groupIdInput = document.getElementById('groupId');
const groupMembersInput = document.getElementById('groupMembers');

const chatList = document.getElementById('chatList');
const refreshChatsButton = document.getElementById('refreshChats');

const chatTitle = document.getElementById('chatTitle');
const chatSubtitle = document.getElementById('chatSubtitle');
const refreshHistoryButton = document.getElementById('refreshHistory');

const messageList = document.getElementById('messageList');
const messageComposer = document.getElementById('messageComposer');
const messageInput = document.getElementById('messageInput');
const sendButton = document.getElementById('sendButton');

const state = {
  users: new Set(),
  chats: new Map(), // key => { type, id, members?, snippet, lastActivity, manual }
  manualChats: new Map(), // key => snapshot para reinyectar chats manuales (sin mensajes)
  history: [],
  currentUser: null,
  activeChatKey: null
};

function apiErrorToMessage(err) {
  return err?.message || 'Ocurrió un error inesperado';
}

async function apiRequest(url, options = {}) {
  const config = {
    mode: 'cors',
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.headers || {})
    }
  };
  const response = await fetch(url, config);
  if (!response.ok) {
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      payload = null;
    }
    const message = payload?.error || payload?.details || `Error HTTP ${response.status}`;
    throw new Error(message);
  }
  return response.json();
}

function setStatus(message, type = 'info') {
  statusBar.textContent = message;
  statusBar.classList.remove('success', 'error');
  if (type === 'success') {
    statusBar.classList.add('success');
  } else if (type === 'error') {
    statusBar.classList.add('error');
  }
}

function chatKey(type, id) {
  return `${type}:${id}`;
}

function ensureUserOption(username) {
  if (!username) return;
  if (!state.users.has(username)) {
    state.users.add(username);
    const option = document.createElement('option');
    option.value = username;
    option.textContent = username;
    userSelect.appendChild(option);
  }
  userSelect.value = username;
}

function removeUserOption(username) {
  if (!username) return;
  state.users.delete(username);
  [...userSelect.options].forEach((option) => {
    if (option.value === username) {
      option.remove();
    }
  });
  userSelect.value = '';
}

function ensureChatEntry(type, id, extra = {}) {
  const key = chatKey(type, id);
  const existing = state.chats.get(key) || { type, id, members: [], snippet: '', lastActivity: 0 };
  if (extra.members && extra.members.length) {
    existing.members = extra.members;
  }
  if (typeof extra.lastActivity === 'number' && extra.lastActivity > (existing.lastActivity || 0)) {
    existing.lastActivity = extra.lastActivity;
  }
  if (extra.snippet) {
    existing.snippet = extra.snippet;
  }
  existing.manual = Boolean(existing.manual || extra.manual);
  state.chats.set(key, existing);
  if (existing.manual) {
    state.manualChats.set(key, {
      type: existing.type,
      id: existing.id,
      members: Array.isArray(existing.members) ? [...existing.members] : [],
      lastActivity: existing.lastActivity,
      snippet: existing.snippet
    });
  } else {
    state.manualChats.delete(key);
  }
  return existing;
}

function resetChatArea() {
  chatTitle.textContent = 'Selecciona un chat';
  chatSubtitle.textContent = 'Elige un usuario o grupo para ver los mensajes.';
  messageList.classList.add('empty-state');
  messageList.innerHTML = '<p>Registra un usuario y selecciona una conversación para comenzar.</p>';
  state.activeChatKey = null;
  updateComposerState();
}

function updateComposerState() {
  const canChat = Boolean(state.currentUser && state.activeChatKey);
  messageInput.disabled = !canChat;
  sendButton.disabled = !canChat || !messageInput.value.trim();
  refreshHistoryButton.disabled = !state.currentUser;
  unregisterButton.disabled = !state.currentUser;
}

function displayName(chat) {
  return chat.type === 'group' ? `Grupo: ${chat.id}` : chat.id;
}

function formatTimestamp(ts) {
  if (!ts) return '';
  const date = new Date(ts * 1000);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function messageSnippet(message) {
  if (!message) return '';
  if (message.type === 'voice') {
    return '[Audio]';
  }
  if (message.content) {
    return message.content.length > 32 ? `${message.content.slice(0, 32)}…` : message.content;
  }
  return '';
}

function rebuildChatsFromHistory() {
  if (!state.currentUser) {
    state.chats.clear();
    state.manualChats.clear();
    renderChatList();
    return;
  }

  const manualEntries = Array.from(state.manualChats.entries());
  state.chats.clear();
  const sortedMessages = [...state.history].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  sortedMessages.forEach((msg) => {
    const ts = msg.timestamp || 0;
    if (msg.to_user) {
      if (msg.sender === state.currentUser) {
        ensureChatEntry('user', msg.to_user, { lastActivity: ts, snippet: messageSnippet(msg) });
      }
      if (msg.to_user === state.currentUser) {
        ensureChatEntry('user', msg.sender, { lastActivity: ts, snippet: messageSnippet(msg) });
      }
    } else if (msg.to_group) {
      ensureChatEntry('group', msg.to_group, { lastActivity: ts, snippet: messageSnippet(msg) });
    }
  });

  manualEntries.forEach(([key, entry]) => {
    ensureChatEntry(entry.type, entry.id, {
      members: entry.members,
      lastActivity: entry.lastActivity,
      snippet: entry.snippet,
      manual: true
    });
  });

  if (state.activeChatKey && !state.chats.has(state.activeChatKey)) {
    state.activeChatKey = null;
  }

  renderChatList();
}

function renderChatList() {
  chatList.innerHTML = '';
  const chats = [...state.chats.values()].sort((a, b) => (b.lastActivity || 0) - (a.lastActivity || 0));

  if (chats.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'chat-item';
    empty.innerHTML = '<span class="meta">No hay conversaciones aún.</span>';
    chatList.appendChild(empty);
    return;
  }

  chats.forEach((chat) => {
    const key = chatKey(chat.type, chat.id);
    const li = document.createElement('li');
    li.className = 'chat-item' + (key === state.activeChatKey ? ' active' : '');
    li.dataset.key = key;

    const title = document.createElement('span');
    title.className = 'name';
    title.textContent = displayName(chat);

    const meta = document.createElement('span');
    const pieces = [];
    pieces.push(chat.type === 'group' ? 'Grupo' : 'Chat directo');
    const time = formatTimestamp(chat.lastActivity);
    if (time) {
      pieces.push(time);
    }
    meta.className = 'meta';
    meta.textContent = pieces.join(' • ');

    li.appendChild(title);
    li.appendChild(meta);

    if (chat.snippet) {
      const snippet = document.createElement('span');
      snippet.className = 'meta';
      snippet.textContent = chat.snippet;
      li.appendChild(snippet);
    }

    li.addEventListener('click', () => setActiveChat(key));
    chatList.appendChild(li);
  });
}

function filterMessagesForActiveChat() {
  if (!state.currentUser || !state.activeChatKey) return [];
  const chat = state.chats.get(state.activeChatKey);
  if (!chat) return [];

  return state.history.filter((msg) => {
    if (chat.type === 'user') {
      const participant = chat.id;
      return (
        (msg.sender === state.currentUser && msg.to_user === participant) ||
        (msg.sender === participant && msg.to_user === state.currentUser)
      );
    }
    if (chat.type === 'group') {
      return msg.to_group === chat.id;
    }
    return false;
  }).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

function renderActiveChat() {
  if (!state.activeChatKey) {
    resetChatArea();
    return;
  }

  const chat = state.chats.get(state.activeChatKey);
  if (!chat) {
    resetChatArea();
    return;
  }

  chatTitle.textContent = displayName(chat);
  if (chat.type === 'group') {
    const membersText = chat.members && chat.members.length ? `Miembros: ${chat.members.join(', ')}` : 'Conversación grupal';
    chatSubtitle.textContent = `${membersText} • Enviado como ${state.currentUser}`;
  } else {
    chatSubtitle.textContent = `Conversación con ${chat.id} • Enviado como ${state.currentUser}`;
  }

  const messages = filterMessagesForActiveChat();
  if (!messages.length) {
    messageList.classList.add('empty-state');
    messageList.innerHTML = '<p>Aún no hay mensajes en esta conversación.</p>';
    updateComposerState();
    return;
  }

  messageList.classList.remove('empty-state');
  messageList.innerHTML = '';

  messages.forEach((msg) => {
    const item = document.createElement('article');
    const outgoing = msg.sender === state.currentUser;
    item.className = `message ${outgoing ? 'outgoing' : 'incoming'}`;

    const bubble = document.createElement('div');
    bubble.className = 'bubble';

    if (msg.type === 'voice' && msg.audio_path) {
      const link = document.createElement('a');
      link.href = msg.audio_path;
      link.textContent = 'Escuchar nota de voz';
      link.target = '_blank';
      bubble.appendChild(link);
    } else {
      bubble.textContent = msg.content || '[Mensaje sin contenido]';
    }

    const meta = document.createElement('div');
    meta.className = 'meta-line';
    const author = document.createElement('span');
    author.textContent = outgoing ? 'Tú' : msg.sender;
    const time = document.createElement('span');
    time.textContent = formatTimestamp(msg.timestamp);
    meta.appendChild(author);
    if (time.textContent) {
      meta.appendChild(time);
    }

    item.appendChild(bubble);
    item.appendChild(meta);
    messageList.appendChild(item);
  });

  messageList.scrollTop = messageList.scrollHeight;
  updateComposerState();
}

function setActiveChat(key) {
  if (!state.currentUser) {
    setStatus('Regístrate para iniciar una conversación', 'error');
    return;
  }
  if (!state.chats.has(key)) {
    return;
  }
  state.activeChatKey = key;
  renderChatList();
  renderActiveChat();
}

async function fetchAndRenderHistory(showToast = false) {
  if (!state.currentUser) {
    resetChatArea();
    return;
  }

  try {
    const payload = await apiRequest(`${API_BASE}/history?username=${encodeURIComponent(state.currentUser)}&limit=200`);
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    state.history = messages.sort((a, b) => (a.id || 0) - (b.id || 0));
    rebuildChatsFromHistory();
    renderActiveChat();
    if (showToast) {
      setStatus('Historial actualizado', 'success');
    }
  } catch (err) {
    setStatus(apiErrorToMessage(err), 'error');
  }
}

function setActiveUser(username) {
  if (!username) {
    state.currentUser = null;
    userSelect.value = '';
    state.history = [];
    state.chats.clear();
    state.manualChats.clear();
    resetChatArea();
    renderChatList();
    updateComposerState();
    return;
  }

  if (state.currentUser && state.currentUser !== username) {
    state.manualChats.clear();
  }
  state.currentUser = username;
  ensureUserOption(username);
  setStatus(`Usuario activo: ${username}`, 'success');
  fetchAndRenderHistory();
  updateComposerState();
}

function pruneComposerOnInput() {
  sendButton.disabled = !messageInput.value.trim() || messageInput.disabled;
}

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = registerUsername.value.trim();
  if (!username) {
    setStatus('Debes ingresar un nombre de usuario', 'error');
    return;
  }

  try {
    const payload = await apiRequest(`${API_BASE}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    });
    ensureUserOption(payload.username);
    setActiveUser(payload.username);
    registerForm.reset();
  } catch (err) {
    setStatus(apiErrorToMessage(err), 'error');
  }
});

userSelect.addEventListener('change', (event) => {
  const username = event.target.value || null;
  setActiveUser(username);
});

unregisterButton.addEventListener('click', async () => {
  if (!state.currentUser) {
    setStatus('No hay usuario activo para borrar', 'error');
    return;
  }
  try {
    await apiRequest(`${API_BASE}/register/${encodeURIComponent(state.currentUser)}`, {
      method: 'DELETE'
    });
  setStatus(`Usuario ${state.currentUser} borrado`, 'success');
    removeUserOption(state.currentUser);
    setActiveUser(null);
  } catch (err) {
    setStatus(apiErrorToMessage(err), 'error');
  }
});

contactForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!state.currentUser) {
    setStatus('Regístrate antes de abrir nuevas conversaciones', 'error');
    return;
  }

  const username = contactUsername.value.trim();
  if (!username) {
    setStatus('Ingresa el nombre del usuario destino', 'error');
    return;
  }

  ensureChatEntry('user', username, { lastActivity: Date.now() / 1000, manual: true });
  contactForm.reset();
  const key = chatKey('user', username);
  setActiveChat(key);
  setStatus(`Chat con ${username} listo`, 'success');
});

groupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.currentUser) {
    setStatus('Regístrate antes de crear grupos', 'error');
    return;
  }

  const groupId = groupIdInput.value.trim();
  const members = groupMembersInput.value
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  if (!groupId || members.length === 0) {
    setStatus('Debes indicar nombre de grupo y miembros', 'error');
    return;
  }

  try {
    const payload = await apiRequest(`${API_BASE}/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: state.currentUser, groupId, members })
    });
    const createdId = payload.group_id || groupId;
  ensureChatEntry('group', createdId, { members, lastActivity: Date.now() / 1000, manual: true });
    groupForm.reset();
    const key = chatKey('group', createdId);
    setActiveChat(key);
    setStatus(`Grupo ${createdId} listo para chatear`, 'success');
  } catch (err) {
    setStatus(apiErrorToMessage(err), 'error');
  }
});

refreshChatsButton.addEventListener('click', () => {
  fetchAndRenderHistory(true);
});

refreshHistoryButton.addEventListener('click', () => {
  fetchAndRenderHistory(true);
});

messageComposer.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.currentUser || !state.activeChatKey) {
    setStatus('Selecciona un chat para enviar mensajes', 'error');
    return;
  }

  const message = messageInput.value.trim();
  if (!message) {
    pruneComposerOnInput();
    return;
  }

  const chat = state.chats.get(state.activeChatKey);
  if (!chat) {
    setStatus('La conversación ya no existe', 'error');
    return;
  }

  try {
    await apiRequest(`${API_BASE}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: state.currentUser,
        toType: chat.type,
        to: chat.id,
        message
      })
    });
    messageInput.value = '';
    pruneComposerOnInput();
    setStatus('Mensaje enviado', 'success');
    await fetchAndRenderHistory();
  } catch (err) {
    setStatus(apiErrorToMessage(err), 'error');
  }
});

messageInput.addEventListener('input', pruneComposerOnInput);

resetChatArea();
updateComposerState();
setStatus('Registra un usuario para comenzar');
