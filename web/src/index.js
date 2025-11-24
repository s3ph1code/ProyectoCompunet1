// Import the browser build of Ice directly
// This sets window.Ice
import "ice/lib/Ice";

// Setup for slice2js generated code in browser environment
// We need to provide a way for the generated code to 'require' the Ice runtime
window.Ice._require = (moduleName) => {
    // Chat.js does: const Ice = require("ice").Ice;
    // So we return an object that has an Ice property which is the Ice runtime
    if (moduleName === "ice") return { Ice: window.Ice };
    return { Ice: window.Ice };
};

// Require the generated code. 
// Since we removed the process polyfill, Chat.js should detect it's in a browser
// and use window.Ice._require.
require("../generated/Chat");
const ChatApp = window.ChatApp;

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
const recordButton = document.createElement('button'); // Add record button
recordButton.textContent = "🎤";
recordButton.type = "button";
messageComposer.appendChild(recordButton);

const state = {
  users: new Set(),
  chats: new Map(),
  manualChats: new Map(),
  history: [],
  currentUser: null,
  activeChatKey: null
};

// Ice globals
let communicator;
let service;
let clientAdapter;
let myProxy;

class ChatClientI extends ChatApp.ChatClient {
    receiveMessage(msg, current) {
        console.log("Received message:", msg);
        // Convert Ice struct to app format if needed, or just use it.
        // msg has: sender, toType, to, content, type, timestamp, audio
        
        // Handle audio bytes if present
        let audioPath = null;
        if (msg.type === 'voice') {
            if (msg.audio && msg.audio.length > 0) {
                const blob = new Blob([new Uint8Array(msg.audio)], { type: 'audio/wav' });
                audioPath = URL.createObjectURL(blob);
            } else if (msg.audioId) {
                audioPath = "ice:" + msg.audioId;
            }
        }

        const appMsg = {
            sender: msg.sender,
            to_user: msg.toType === 'user' ? (msg.sender === state.currentUser ? msg.to : msg.sender) : undefined,
            to_group: msg.toType === 'group' ? msg.to : undefined,
            content: msg.content,
            type: msg.type,
            timestamp: msg.timestamp && msg.timestamp.toNumber ? msg.timestamp.toNumber() : msg.timestamp,
            audio_path: audioPath
        };

        // Fix to_user logic:
        // If I am sender, to_user is the recipient.
        // If I am receiver, to_user is me (but in history logic we use 'to_user' to identify the other party in 1-on-1?)
        // Let's look at rebuildChatsFromHistory logic.
        // It expects msg.to_user and msg.sender.
        // If msg.toType is 'user':
        //   msg.to is the target username.
        //   msg.sender is the source.
        appMsg.to_user = msg.to;

        state.history.push(appMsg);
        rebuildChatsFromHistory();
        renderActiveChat();
    }
}

async function initIce() {
    try {
        // Use window.Ice since we imported the browser build
        try {
        // Enable Ice tracing
        const initData = new window.Ice.InitializationData();
        initData.properties = window.Ice.createProperties();
        initData.properties.setProperty("Ice.Trace.Network", "3");
        initData.properties.setProperty("Ice.Trace.Protocol", "1");
        // Set a property to avoid "object adapter requires configuration" error
        initData.properties.setProperty("ClientAdapter.AdapterId", "ClientAdapter");
        
        communicator = window.Ice.initialize(initData);
    } catch (ex) {
        console.error("Ice initialization failed:", ex);
        alert("Ice initialization failed: " + ex);
        return;
    }
        // Use the correct proxy string for WebSocket connection
        // Ensure the protocol is 'ws' and the host/port matches the server config
        const proxy = communicator.stringToProxy("ChatService:ws -h localhost -p 10000");
        
        // Wait for the proxy to be ready and cast it
        // We use uncheckedCast first to avoid a remote call during initialization if possible, 
        // but checkedCast is safer to verify connection.
        // If checkedCast fails, it means we can't reach the server.
        service = await ChatApp.ChatServicePrx.checkedCast(proxy);
        
        if (!service) {
            throw new Error("Invalid proxy or server not reachable");
        }

        // Create the adapter. We use createObjectAdapter because createObjectAdapterWithEndpoints
        // with empty endpoints might trigger initialization errors if no other config is present.
        // We set ClientAdapter.AdapterId above to satisfy the "requires configuration" check.
        clientAdapter = await communicator.createObjectAdapter("ClientAdapter");
        const clientServant = new ChatClientI();
        myProxy = await clientAdapter.addWithUUID(clientServant);
        await clientAdapter.activate();
        
        setStatus("Conectado al servidor Ice", "success");

        // Restore session if exists
        const savedUser = localStorage.getItem('chat_currentUser');
        if (savedUser) {
            // We need to re-register to get callbacks working
            try {
                await service.register(savedUser, ChatApp.ChatClientPrx.uncheckedCast(myProxy));
                setActiveUser(savedUser);
            } catch (e) {
                console.warn("Failed to restore session:", e);
                localStorage.removeItem('chat_currentUser');
            }
        }

        // Fetch all users
        await refreshUserList();

    } catch (e) {
        console.error(e);
        setStatus("Error conectando a Ice: " + e.message, "error");
    }
}

async function refreshUserList() {
    try {
        const users = await service.getUsers();
        users.forEach(u => ensureUserOption(u));
    } catch (e) {
        console.error("Error fetching users:", e);
    }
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

    const groupOption = document.createElement('option');
    groupOption.value = username;
    groupOption.textContent = username;
    groupMembersInput.appendChild(groupOption);
  }
}

function removeUserOption(username) {
  if (!username) return;
  state.users.delete(username);
  [...userSelect.options].forEach((option) => {
    if (option.value === username) {
      option.remove();
    }
  });
  [...groupMembersInput.options].forEach((option) => {
    if (option.value === username) {
      option.remove();
    }
  });
  if (userSelect.value === username) {
      userSelect.value = '';
  }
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
  recordButton.disabled = !canChat;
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
    if (msg.to_user) { // It's a user message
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
  messageList.innerHTML = '';
  if (!messages.length) {
    messageList.classList.add('empty-state');
    messageList.innerHTML = '<p>Aún no hay mensajes en esta conversación.</p>';
  } else {
    messageList.classList.remove('empty-state');
    messages.forEach((msg) => {
        const item = document.createElement('article');
        const outgoing = msg.sender === state.currentUser;
        item.className = `message ${outgoing ? 'outgoing' : 'incoming'}`;
    
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
    
        if (msg.type === 'voice' && msg.audio_path) {
          if (msg.audio_path.startsWith("ice:")) {
              const btn = document.createElement('button');
              btn.textContent = "▶ Play Audio";
              btn.className = "play-audio-btn";
              btn.onclick = async () => {
                  try {
                      btn.textContent = "Loading...";
                      const audioId = msg.audio_path.substring(4);
                      const bytes = await service.getAudio(audioId);
                      if (bytes && bytes.length > 0) {
                          const blob = new Blob([new Uint8Array(bytes)], { type: 'audio/wav' });
                          const url = URL.createObjectURL(blob);
                          const audio = document.createElement('audio');
                          audio.controls = true;
                          audio.src = url;
                          audio.autoplay = true;
                          bubble.innerHTML = '';
                          bubble.appendChild(audio);
                      } else {
                          alert("Audio not found or empty");
                          btn.textContent = "Error";
                      }
                  } catch (e) {
                      console.error(e);
                      alert("Error fetching audio");
                      btn.textContent = "Error";
                  }
              };
              bubble.appendChild(btn);
          } else {
              const audio = document.createElement('audio');
              audio.controls = true;
              audio.src = msg.audio_path;
              bubble.appendChild(audio);
          }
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
  }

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
  if (!state.currentUser) return;

  try {
    const history = await service.getHistory(state.currentUser);
    // Convert history to app format
    state.history = history.map(msg => {
        let audioPath = null;
        if (msg.type === 'voice') {
             if (msg.audioId) {
                audioPath = "ice:" + msg.audioId;
             }
        }
        return {
            sender: msg.sender,
            to_user: msg.toType === 'user' ? msg.to : undefined,
            to_group: msg.toType === 'group' ? msg.to : undefined,
            content: msg.content,
            type: msg.type,
            timestamp: msg.timestamp && msg.timestamp.toNumber ? msg.timestamp.toNumber() : msg.timestamp,
            audio_path: audioPath
        };
    });
    
    rebuildChatsFromHistory();
    renderActiveChat();
    if (showToast) {
      setStatus('Historial actualizado', 'success');
    }
  } catch (err) {
    setStatus("Error fetching history: " + err.message, 'error');
  }
}

function setActiveUser(username) {
  if (!username) {
    state.currentUser = null;
    localStorage.removeItem('chat_currentUser');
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
  localStorage.setItem('chat_currentUser', username);
  ensureUserOption(username);
  userSelect.value = username;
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
    // Register with Ice
    // We pass our proxy for callbacks
    await service.register(username, ChatApp.ChatClientPrx.uncheckedCast(myProxy));
    
    ensureUserOption(username);
    setActiveUser(username);
    registerForm.reset();
  } catch (err) {
    setStatus("Error registering: " + err.message, 'error');
  }
});

userSelect.addEventListener('change', (event) => {
  const username = event.target.value || null;
  setActiveUser(username);
});

unregisterButton.addEventListener('click', async () => {
  if (!state.currentUser) return;
  try {
    await service.unregister(state.currentUser);
    setStatus(`Usuario ${state.currentUser} borrado`, 'success');
    removeUserOption(state.currentUser);
    setActiveUser(null);
  } catch (err) {
    setStatus("Error unregistering: " + err.message, 'error');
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
  const members = Array.from(groupMembersInput.selectedOptions).map(opt => opt.value);

  if (!groupId || members.length === 0) {
    setStatus('Debes indicar nombre de grupo y seleccionar miembros', 'error');
    return;
  }

  try {
    await service.createGroup(groupId, members);
    ensureChatEntry('group', groupId, { members, lastActivity: Date.now() / 1000, manual: true });
    groupForm.reset();
    const key = chatKey('group', groupId);
    setActiveChat(key);
    setStatus(`Grupo ${groupId} listo para chatear`, 'success');
  } catch (err) {
    setStatus("Error creating group: " + err.message, 'error');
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
  if (!state.currentUser || !state.activeChatKey) return;

  const message = messageInput.value.trim();
  if (!message) {
    pruneComposerOnInput();
    return;
  }

  const chat = state.chats.get(state.activeChatKey);
  if (!chat) return;

  try {
    await service.sendMessage(state.currentUser, chat.type, chat.id, message);
    messageInput.value = '';
    pruneComposerOnInput();
    setStatus('Mensaje enviado', 'success');
    // We don't need to fetch history, we should receive it via callback or optimistically add it?
    // The server broadcasts it, so we will receive it via callback.
  } catch (err) {
    setStatus("Error sending message: " + err.message, 'error');
  }
});

messageInput.addEventListener('input', pruneComposerOnInput);

// Audio Recording Logic
let mediaRecorder;
let audioChunks = [];

recordButton.addEventListener('mousedown', async () => {
    if (!state.currentUser || !state.activeChatKey) return;
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];
        mediaRecorder.ondataavailable = event => {
            audioChunks.push(event.data);
        };
        mediaRecorder.start();
        setStatus("Grabando...", "info");
        recordButton.style.backgroundColor = "red";
    } catch (e) {
        setStatus("Error accediendo al micrófono", "error");
    }
});

recordButton.addEventListener('mouseup', () => {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: 'audio/wav' }); // or webm
            const arrayBuffer = await audioBlob.arrayBuffer();
            const uint8Array = new Uint8Array(arrayBuffer);
            
            const chat = state.chats.get(state.activeChatKey);
            if (chat) {
                try {
                    // Send as bytes
                    // Ice expects sequence<byte> which maps to Uint8Array in JS
                    await service.sendVoiceNote(state.currentUser, chat.type, chat.id, uint8Array);
                    setStatus("Nota de voz enviada", "success");
                } catch (err) {
                    setStatus("Error enviando nota de voz: " + err.message, 'error');
                }
            }
            recordButton.style.backgroundColor = "";
        };
    }
});


initIce();
resetChatArea();
updateComposerState();
setStatus('Conectando al servidor...');
