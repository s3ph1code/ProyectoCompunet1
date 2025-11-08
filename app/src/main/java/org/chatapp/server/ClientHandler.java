package org.chatapp.server;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonSyntaxException;

import java.io.*;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;

public class ClientHandler implements Runnable {
    private final Socket socket;
    private final TCPServer server;
    private final Gson gson = new Gson();
    private String username;
    private final BufferedReader reader;
    private final PrintWriter writer;

    public ClientHandler(Socket socket, TCPServer server) throws IOException {
        this.socket = socket;
        this.server = server;
        this.reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), "UTF-8"));
        this.writer = new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), "UTF-8"), true);
    }

    @Override
    public void run() {
        try {
            writer.println("{\"type\":\"connected\",\"msg\":\"Welcome. register with: {\\\"type\\\":\\\"register\\\",\\\"username\\\":\\\"yourname\\\"}\"}");
            String line;
            while ((line = reader.readLine()) != null) {
                try {
                    JsonObject obj = gson.fromJson(line, JsonObject.class);
                    String type = obj.has("type") ? obj.get("type").getAsString() : "";
                    switch (type) {
                        case "register":
                            handleRegister(obj);
                            break;
                        case "create_group":
                            handleCreateGroup(obj);
                            break;
                        case "send_text":
                            handleSendText(obj);
                            break;
                        case "voice_note":
                            handleVoiceNote(obj);
                            break;
                        case "start_call":
                            handleStartCall(obj);
                            break;
                        case "join_call":
                            handleJoinCall(obj);
                            break;
                        case "history":
                            handleHistory(obj);
                            break;
                        case "unregister":
                            handleUnregister(obj);
                            break;
                        default:
                            writer.println("{\"type\":\"error\",\"msg\":\"unknown type\"}");
                    }
                } catch (JsonSyntaxException je) {
                    writer.println("{\"type\":\"error\",\"msg\":\"invalid json\"}");
                }
            }
        } catch (IOException e) {
            // client disconnected
        } finally {
            if (username != null) {
                server.unregisterUser(username, this);
            }
            try { socket.close(); } catch (IOException ignored) {}
        }
    }

    private void handleRegister(JsonObject obj) {
        String user = obj.get("username").getAsString();
        if (server.registerUser(user, this)) {
            this.username = user;
            writer.println("{\"type\":\"registered\",\"username\":\""+user+"\"}");
        } else {
            writer.println("{\"type\":\"error\",\"msg\":\"username taken\"}");
        }
    }

    private void handleCreateGroup(JsonObject obj) {
        String groupId = obj.get("group_id").getAsString();
        String members = obj.get("members").getAsString(); // comma separated
        HashSet<String> set = new HashSet<>(Arrays.asList(members.split(",")));
        server.createGroup(groupId, set);
        writer.println("{\"type\":\"group_created\",\"group_id\":\""+groupId+"\"}");
    }

    private void handleSendText(JsonObject obj) {
        String toType = obj.get("to_type").getAsString();
        String to = obj.get("to").getAsString();
        String message = obj.get("message").getAsString();
        server.routeText(username, toType, to, message);
        writer.println("{\"type\":\"sent\",\"to_type\":\""+toType+"\",\"to\":\""+to+"\"}");
    }

    private void handleVoiceNote(JsonObject obj) throws IOException {
        String toType = obj.get("to_type").getAsString();
        String to = obj.get("to").getAsString();
        String filename = obj.get("filename").getAsString();
        int length = obj.get("length").getAsInt();

        // read raw bytes from socket input
        InputStream is = socket.getInputStream();
        byte[] audio = new byte[length];
        int read = 0;
        while (read < length) {
            int r = is.read(audio, read, length - read);
            if (r == -1) break;
            read += r;
        }

        Path dir = Path.of("storage");
        Files.createDirectories(dir);
        Path out = dir.resolve(System.currentTimeMillis() + "_" + filename);
        Files.write(out, audio);

        server.routeVoice(username, toType, to, out.toString());
        writer.println("{\"type\":\"voice_stored\",\"path\":\""+out.toString()+"\"}");
    }

    private void handleStartCall(JsonObject obj) {
        String callId = obj.get("call_id").getAsString();
        String toType = obj.get("to_type").getAsString();
        String to = obj.get("to").getAsString();
        // For simplicity: just notify target(s) with call request; participants must join with join_call
        if ("user".equalsIgnoreCase(toType)) {
            ClientHandler dest = server.clients.get(to);
            if (dest != null) dest.sendRaw("{\"type\":\"call_request\",\"from\":\""+username+"\",\"call_id\":\""+callId+"\"}");
        } else {
            var members = server.getGroupMembers(to);
            if (members != null) {
                for (String m : members) {
                    if (m.equals(username)) continue;
                    ClientHandler ch = server.clients.get(m);
                    if (ch != null) ch.sendRaw("{\"type\":\"call_request\",\"from\":\""+username+"\",\"call_id\":\""+callId+"\",\"group\":\""+to+"\"}");
                }
            }
        }
    }

    private void handleJoinCall(JsonObject obj) {
        String callId = obj.get("call_id").getAsString();
        String host = obj.get("host").getAsString();
        int port = obj.get("port").getAsInt();
        server.udpRelay.addParticipant(callId, host, port);
        writer.println("{\"type\":\"joined_call\",\"call_id\":\""+callId+"\"}");
    }

    private void handleUnregister(JsonObject obj) {
        String target = obj.has("username") ? obj.get("username").getAsString() : username;
        if (target == null || target.isEmpty()) {
            writer.println("{\"type\":\"error\",\"msg\":\"no username provided\"}");
            return;
        }

        if (username == null || !target.equals(username)) {
            writer.println("{\"type\":\"error\",\"msg\":\"permission denied\"}");
            return;
        }

    boolean success = server.unregisterUser(target, this);
        if (success) {
            writer.println("{\"type\":\"unregistered\",\"username\":\""+target+"\"}");
            this.username = null;
            closeFromServer();
        } else {
            writer.println("{\"type\":\"error\",\"msg\":\"user not registered\"}");
        }
    }

    private void handleHistory(JsonObject obj) {
        int limit = obj.has("limit") ? obj.get("limit").getAsInt() : 20;
        try {
            var rs = server.db.getLastMessages(limit);
            StringBuilder sb = new StringBuilder();
            sb.append("{\"type\":\"history\",\"messages\":[");
            boolean first = true;
            while (rs.next()) {
                if (!first) sb.append(",");
                first = false;
                sb.append("{");
                sb.append("\"id\":").append(rs.getInt("id")).append(",");
                sb.append("\"sender\":\"").append(rs.getString("sender")).append("\",");
                sb.append("\"to_user\":").append(rs.getString("to_user") == null ? "null" : ("\"" + rs.getString("to_user") + "\"")).append(",");
                sb.append("\"to_group\":").append(rs.getString("to_group") == null ? "null" : ("\"" + rs.getString("to_group") + "\"")).append(",");
                sb.append("\"type\":\"").append(rs.getString("type")).append("\",");
                sb.append("\"content\":").append(rs.getString("content")==null? "null": ("\""+rs.getString("content")+"\"")).append(",");
                sb.append("\"audio_path\":").append(rs.getString("audio_path")==null? "null": ("\""+rs.getString("audio_path")+"\"")).append(",");
                sb.append("\"timestamp\":").append(rs.getLong("timestamp"));
                sb.append("}");
            }
            sb.append("]}");
            writer.println(sb.toString());
        } catch (Exception e) {
            writer.println("{\"type\":\"error\",\"msg\":\"history failed\"}");
        }
    }

    // utilities
    public synchronized void sendJson(Object obj) {
        writer.println(gson.toJson(obj));
    }

    public synchronized void sendRaw(String rawJson) {
        writer.println(rawJson);
    }

    public void closeFromServer() {
        try {
            socket.close();
        } catch (IOException ignored) {
        }
    }
}
