package org.chatapp.server;

import ChatApp.*;
import com.zeroc.Ice.Current;
import org.chatapp.db.Database;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Paths;

public class ChatServiceImpl implements ChatService {
    private final Database db;
    private final Map<String, ChatClientPrx> clients = new ConcurrentHashMap<>();

    public ChatServiceImpl() {
        try {
            this.db = new Database();
            Files.createDirectories(Paths.get("storage"));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    @Override
    public void register(String username, ChatClientPrx client, Current current) {
        System.out.println("Registering user: " + username);
        // Important: Set the proxy to be oneway or twoway as needed.
        // Usually for callbacks we want oneway to avoid blocking server if client is slow?
        // But for reliability twoway is better.
        clients.put(username, client);
        db.upsertUser(username);
    }

    @Override
    public void unregister(String username, Current current) {
        System.out.println("Unregistering user: " + username);
        clients.remove(username);
        db.deleteUser(username);
    }

    @Override
    public void createGroup(String groupId, String[] members, Current current) {
        System.out.println("Creating group: " + groupId);
        db.saveGroup(groupId, String.join(",", members));
    }

    @Override
    public void sendMessage(String sender, String toType, String to, String message, Current current) {
        System.out.println("Message from " + sender + " to " + to + ": " + message);
        db.insertMessage(sender, toType.equals("user") ? to : null, toType.equals("group") ? to : null, "text", message, null);
        
        Message msg = new Message();
        msg.sender = sender;
        msg.toType = toType;
        msg.to = to;
        msg.content = message;
        msg.type = "text";
        msg.timestamp = System.currentTimeMillis() / 1000;
        msg.audio = new byte[0];

        distributeMessage(msg);
    }

    @Override
    public void sendVoiceNote(String sender, String toType, String to, byte[] audio, Current current) {
        System.out.println("Voice note from " + sender + " (" + audio.length + " bytes)");
        String filename = "storage/" + UUID.randomUUID() + ".wav";
        try {
            Files.write(Paths.get(filename), audio);
        } catch (IOException e) {
            e.printStackTrace();
        }

        db.insertMessage(sender, toType.equals("user") ? to : null, toType.equals("group") ? to : null, "voice", "", filename);

        Message msg = new Message();
        msg.sender = sender;
        msg.toType = toType;
        msg.to = to;
        msg.content = ""; 
        msg.type = "voice";
        msg.timestamp = System.currentTimeMillis() / 1000;
        msg.audioId = filename;
        msg.audio = audio; 
        
        distributeMessage(msg);
    }

    @Override
    public Message[] getHistory(String username, Current current) {
        List<Message> list = new ArrayList<>();
        try {
            List<String> groupIds = db.getGroupsForUser(username);
            ResultSet rs = db.getMessagesForUser(username, groupIds, 200);
            while (rs.next()) {
                Message m = new Message();
                m.sender = rs.getString("sender");
                String toUser = rs.getString("to_user");
                String toGroup = rs.getString("to_group");
                m.toType = toGroup != null ? "group" : "user";
                m.to = toGroup != null ? toGroup : toUser;
                m.content = rs.getString("content");
                m.type = rs.getString("type");
                m.timestamp = rs.getLong("timestamp");
                m.audioId = rs.getString("audio_path");
                m.audio = new byte[0]; // Don't load audio for history list
                list.add(m);
            }
            rs.getStatement().close(); // Close the statement (and resultset)
        } catch (SQLException e) {
            e.printStackTrace();
        }
        return list.toArray(new Message[0]);
    }

    @Override
    public byte[] getAudio(String audioId, Current current) {
        try {
            return Files.readAllBytes(Paths.get(audioId));
        } catch (IOException e) {
            e.printStackTrace();
            return new byte[0];
        }
    }

    @Override
    public String[] getUsers(com.zeroc.Ice.Current current) {
        return db.getAllUsers().toArray(new String[0]);
    }

    private void distributeMessage(Message msg) {
        Set<String> targets = new HashSet<>();
        targets.add(msg.sender);

        if (msg.toType.equals("user")) {
            targets.add(msg.to);
        } else if (msg.toType.equals("group")) {
            String membersCsv = db.getGroupMembers(msg.to);
            if (membersCsv != null && !membersCsv.isEmpty()) {
                for (String m : membersCsv.split(",")) {
                    targets.add(m.trim());
                }
            }
        }

        for (String target : targets) {
            ChatClientPrx prx = clients.get(target);
            if (prx != null) {
                try {
                    prx.receiveMessageAsync(msg);
                } catch (Exception e) {
                    System.err.println("Failed to send to " + target + ": " + e.getMessage());
                    // Maybe remove client?
                }
            }
        }
    }
}
