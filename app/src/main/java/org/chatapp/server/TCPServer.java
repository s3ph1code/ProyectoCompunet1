package org.chatapp.server;

import com.google.gson.Gson;
import org.chatapp.db.Database;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Set;
import java.util.concurrent.*;

public class TCPServer {
    private final int tcpPort = 12345;
    private final int udpRelayPort = 50000;
    private final ExecutorService pool = Executors.newFixedThreadPool(40);
    final ConcurrentMap<String, ClientHandler> clients = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, CopyOnWriteArraySet<String>> groups = new ConcurrentHashMap<>();
    public final Gson gson = new Gson();
    public final Database db;
    public UDPRelay udpRelay;

    public TCPServer() throws Exception {
        db = new Database();
        udpRelay = new UDPRelay(udpRelayPort, this);
        new Thread(() -> {
            try {
                udpRelay.start();
            } catch (IOException e) {
                e.printStackTrace();
            }
        }, "UDP-Relay").start();
    }

    public static void main(String[] args) throws Exception {
        TCPServer server = new TCPServer();
        server.start();
    }

    public void start() throws IOException {
        try (ServerSocket serverSocket = new ServerSocket(tcpPort)) {
            System.out.println("TCP Server listening on port " + tcpPort);
            while (true) {
                Socket client = serverSocket.accept();
                ClientHandler handler = new ClientHandler(client, this);
                pool.submit(handler);
            }
        }
    }

    // Registration
    public boolean registerUser(String username, ClientHandler handler) {
        ClientHandler previous = clients.put(username, handler);
        if (previous != null && previous != handler) {
            previous.closeFromServer();
            System.out.println("Replaced existing session for user: " + username);
        }
        db.upsertUser(username);
        System.out.println("Registered user: " + username);
        return true;
    }

    public boolean unregisterUser(String username) {
        ClientHandler handler = clients.get(username);
        if (handler == null) {
            return false;
        }
        return unregisterUser(username, handler);
    }

    public boolean unregisterUser(String username, ClientHandler expectedHandler) {
        if (expectedHandler == null) {
            return false;
        }
        boolean removed = clients.remove(username, expectedHandler);
        if (removed) {
            System.out.println("Unregistered user: " + username);
            db.deleteUser(username);
        }
        return removed;
    }

    // Groups
    public void createGroup(String groupId, Set<String> members) {
        CopyOnWriteArraySet<String> set = new CopyOnWriteArraySet<>(members);
        groups.put(groupId, set);
        // persist members as CSV to DB
        String csv = String.join(",", members);
        db.saveGroup(groupId, csv);
        System.out.println("Group created: " + groupId + " members: " + csv);
    }

    public CopyOnWriteArraySet<String> getGroupMembers(String groupId) {
        return groups.get(groupId);
    }

    // Routing
    public void routeText(String sender, String toType, String to, String message) {
        if ("user".equalsIgnoreCase(toType)) {
            ClientHandler dest = clients.get(to);
            if (dest != null) {
                dest.sendJson(buildTextJson(sender, message, to, null));
            }
            db.insertMessage(sender, to, null, "text", message, null);
        } else { // group
            CopyOnWriteArraySet<String> members = groups.get(to);
            if (members != null) {
                for (String member : members) {
                    if (member.equals(sender)) continue;
                    ClientHandler ch = clients.get(member);
                    if (ch != null) ch.sendJson(buildTextJson(sender, message, null, to));
                }
            }
            db.insertMessage(sender, null, to, "text", message, null);
        }
    }

    public void routeVoice(String sender, String toType, String to, String savedPath) {
        if ("user".equalsIgnoreCase(toType)) {
            ClientHandler dest = clients.get(to);
            if (dest != null) {
                dest.sendJson(buildVoiceJson(sender, to, null, savedPath));
            }
            db.insertMessage(sender, to, null, "voice", null, savedPath);
        } else {
            CopyOnWriteArraySet<String> members = groups.get(to);
            if (members != null) {
                for (String member : members) {
                    if (member.equals(sender)) continue;
                    ClientHandler ch = clients.get(member);
                    if (ch != null) ch.sendJson(buildVoiceJson(sender, null, to, savedPath));
                }
            }
            db.insertMessage(sender, null, to, "voice", null, savedPath);
        }
    }

    private String buildTextJson(String sender, String message, String toUser, String toGroup) {
        return gson.toJson(new SimpleText(sender, message, toUser, toGroup));
    }

    private String buildVoiceJson(String sender, String toUser, String toGroup, String path) {
        return gson.toJson(new VoiceNotice(sender, toUser, toGroup, path));
    }

    // simple DTO classes
    @SuppressWarnings("unused") // Estos campos son usados por Gson para serialización
    private static class SimpleText {
        String type = "incoming_text";
        String sender;
        String message;
        String toUser;
        String toGroup;
        SimpleText(String s, String m, String tu, String tg) { sender=s; message=m; toUser=tu; toGroup=tg; }
    }

    @SuppressWarnings("unused") // Estos campos son usados por Gson para serialización
    private static class VoiceNotice {
        String type = "incoming_voice";
        String sender;
        String toUser;
        String toGroup;
        String path;
        VoiceNotice(String s, String tu, String tg, String p){ sender=s; toUser=tu; toGroup=tg; path=p; }
    }
}


//java -cp "app\build\classes\java\main" org.chatapp.client.TCPClient 