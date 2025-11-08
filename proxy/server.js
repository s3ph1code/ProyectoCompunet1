const express = require('express');
const cors = require('cors');
const net = require('net');

const TCP_HOST = process.env.TCP_HOST || '127.0.0.1';
const TCP_PORT = Number(process.env.TCP_PORT || 12345);
const HTTP_PORT = Number(process.env.PORT || 8080);

class TcpClientProxy {
  constructor(username) {
    this.username = username;
    this.socket = null;
    this.buffer = '';
    this.pending = [];
    this.connected = false;
  }

  async connect() {
    if (this.connected) {
      return;
    }

    this.socket = new net.Socket();

    await new Promise((resolve, reject) => {
      const onError = (err) => {
        this.socket?.destroy();
        reject(err);
      };

      this.socket.once('error', onError);
      this.socket.connect(TCP_PORT, TCP_HOST, () => {
        this.connected = true;
        this.socket?.removeListener('error', onError);
        resolve(null);
      });
    });

    this.socket.setEncoding('utf8');
    this.socket.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        let payload;
        try {
          payload = JSON.parse(line);
        } catch (err) {
          console.error('Proxy received invalid JSON from backend:', line);
          continue;
        }
          // Mensaje de bienvenida que envía el backend al conectar.
          if (payload.type === 'connected') {
            console.log(`[${this.username}] handshake:`, payload);
            continue;
          }
        const pending = this.pending.shift();
        if (pending) {
          pending.resolve(payload);
        } else {
          console.log(`[${this.username}] unsolicited message`, payload);
        }
      }
    });

    this.socket.on('close', () => {
      this.connected = false;
      this.pending.forEach((pending) => pending.reject(new Error('Connection closed')));
      this.pending = [];
    });
  }

  async sendRequest(message) {
    if (!this.connected) {
      await this.connect();
    }

    const payload = JSON.stringify(message) + '\n';

    const responsePromise = new Promise((resolve, reject) => {
      this.pending.push({ resolve, reject });
      this.socket.write(payload, (err) => {
        if (err) {
          const pending = this.pending.pop();
          if (pending) pending.reject(err);
        }
      });
    });

    return responsePromise;
  }

  close() {
    if (this.socket) {
      this.socket.destroy();
    }
    this.connected = false;
    this.pending.forEach((pending) => pending.reject(new Error('Connection closed')));
    this.pending = [];
  }
}

const clients = new Map();

function getClient(username) {
  const client = clients.get(username);
  if (!client) {
    throw new Error(`User ${username} is not registered`);
  }
  return client;
}

const app = express();
app.use(cors());
app.use(express.json());

app.post('/api/register', async (req, res) => {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ error: 'username is required' });
  }
  if (clients.has(username)) {
    return res.status(409).json({ error: 'username already registered in proxy' });
  }

  const proxy = new TcpClientProxy(username);
  try {
    await proxy.connect();
    const response = await proxy.sendRequest({ type: 'register', username });
    console.log(`[proxy] register response for ${username}:`, response);
    if (response.type === 'registered') {
      clients.set(username, proxy);
      return res.json(response);
    }
    proxy.close();
    return res.status(400).json({ error: 'registration failed', details: response });
  } catch (err) {
    proxy.close();
    console.error('register error', err);
    return res.status(500).json({ error: 'register failed', details: err.message });
  }
});

app.delete('/api/register/:username', async (req, res) => {
  const { username } = req.params;
  const client = clients.get(username);
  if (!client) {
    return res.status(404).json({ error: 'username not registered' });
  }
  try {
    const response = await client.sendRequest({ type: 'unregister', username });
    client.close();
    clients.delete(username);
    return res.json(response);
  } catch (err) {
    client.close();
    clients.delete(username);
    return res.status(500).json({ error: 'unregister failed', details: err.message });
  }
});

app.post('/api/groups', async (req, res) => {
  const { username, groupId, members } = req.body;
  if (!username || !groupId || !Array.isArray(members)) {
    return res.status(400).json({ error: 'username, groupId and members array are required' });
  }
  try {
    const client = getClient(username);
    const response = await client.sendRequest({
      type: 'create_group',
      group_id: groupId,
      members: members.join(',')
    });
    return res.json(response);
  } catch (err) {
    console.error('create group error', err);
    return res.status(500).json({ error: 'create group failed', details: err.message });
  }
});

app.post('/api/messages', async (req, res) => {
  const { username, toType, to, message } = req.body;
  if (!username || !toType || !to || !message) {
    return res.status(400).json({ error: 'username, toType, to and message are required' });
  }
  try {
    const client = getClient(username);
    const response = await client.sendRequest({
      type: 'send_text',
      to_type: toType,
      to,
      message
    });
    return res.json(response);
  } catch (err) {
    console.error('send message error', err);
    return res.status(500).json({ error: 'send message failed', details: err.message });
  }
});

app.get('/api/history', async (req, res) => {
  const { username } = req.query;
  const limit = Number(req.query.limit || 20);
  if (!username) {
    return res.status(400).json({ error: 'username is required' });
  }
  try {
    const client = getClient(username);
    const response = await client.sendRequest({ type: 'history', limit });
    return res.json(response);
  } catch (err) {
    console.error('history error', err);
    return res.status(500).json({ error: 'history failed', details: err.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'not found' });
});

const server = app.listen(HTTP_PORT, () => {
  console.log(`HTTP proxy listening on port ${HTTP_PORT}`);
});

process.on('SIGINT', () => {
  console.log('Shutting down proxy...');
  server.close(() => process.exit(0));
  clients.forEach((client) => client.close());
});
