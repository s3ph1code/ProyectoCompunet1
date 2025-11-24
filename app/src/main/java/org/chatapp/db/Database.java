package org.chatapp.db;

import java.sql.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public class Database {
    private static final String DB_URL = "jdbc:sqlite:chatapp.db";
    private final Connection conn;

    public Database() throws SQLException {
        try {
            Class.forName("org.sqlite.JDBC"); // ensure JDBC driver is registered
        } catch (ClassNotFoundException e) {
            throw new SQLException("SQLite JDBC driver not found", e);
        }
        conn = DriverManager.getConnection(DB_URL);
        init();
    }

    private void init() throws SQLException {
        try (Statement st = conn.createStatement()) {
            st.executeUpdate(
                "CREATE TABLE IF NOT EXISTS messages (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                "sender TEXT, " +
                "to_user TEXT, " +
                "to_group TEXT, " +
                "type TEXT, " +
                "content TEXT, " +
                "audio_path TEXT, " +
                "timestamp INTEGER)"
            );

            st.executeUpdate(
                "CREATE TABLE IF NOT EXISTS groups (" +
                "group_id TEXT PRIMARY KEY, " +
                "members TEXT)"
            );

            st.executeUpdate(
                "CREATE TABLE IF NOT EXISTS users (" +
                "username TEXT PRIMARY KEY, " +
                "last_seen INTEGER)"
            );
        }
    }

    public void insertMessage(String sender, String toUser, String toGroup, String type, String content, String audioPath) {
        String sql = "INSERT INTO messages(sender,to_user,to_group,type,content,audio_path,timestamp) VALUES(?,?,?,?,?,?,?)";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, sender);
            ps.setString(2, toUser);
            ps.setString(3, toGroup);
            ps.setString(4, type);
            ps.setString(5, content);
            ps.setString(6, audioPath);
            ps.setLong(7, Instant.now().getEpochSecond());
            ps.executeUpdate();
        } catch (SQLException e) {
            e.printStackTrace();
        }
    }

    public ResultSet getLastMessages(int limit) throws SQLException {
        String sql = "SELECT * FROM messages ORDER BY id DESC LIMIT ?";
        PreparedStatement ps = conn.prepareStatement(sql);
        ps.setInt(1, limit);
        return ps.executeQuery();
    }

    public void saveGroup(String groupId, String membersCsv) {
        String sql = "INSERT INTO groups(group_id,members) VALUES(?,?) ON CONFLICT(group_id) DO UPDATE SET members = excluded.members";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, groupId);
            ps.setString(2, membersCsv);
            ps.executeUpdate();
        } catch (SQLException e) {
            e.printStackTrace();
        }
    }

    public void upsertUser(String username) {
        String sql = "INSERT INTO users(username,last_seen) VALUES(?,?) " +
                     "ON CONFLICT(username) DO UPDATE SET last_seen = excluded.last_seen";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, username);
            ps.setLong(2, Instant.now().getEpochSecond());
            ps.executeUpdate();
        } catch (SQLException e) {
            e.printStackTrace();
        }
    }

    public void deleteUser(String username) {
        String sql = "DELETE FROM users WHERE username = ?";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, username);
            ps.executeUpdate();
        } catch (SQLException e) {
            e.printStackTrace();
        }
    }

    public String getGroupMembers(String groupId) {
        String sql = "SELECT members FROM groups WHERE group_id = ?";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, groupId);
            ResultSet rs = ps.executeQuery();
            if (rs.next()) {
                return rs.getString("members");
            }
        } catch (SQLException e) {
            e.printStackTrace();
        }
        return "";
    }

    public java.util.List<String> getAllUsers() {
        java.util.List<String> users = new java.util.ArrayList<>();
        String sql = "SELECT username FROM users";
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                users.add(rs.getString("username"));
            }
        } catch (SQLException e) {
            e.printStackTrace();
        }
        return users;
    }

    public java.util.List<String> getGroupsForUser(String username) {
        java.util.List<String> groups = new java.util.ArrayList<>();
        String sql = "SELECT group_id, members FROM groups";
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(sql)) {
            while (rs.next()) {
                String members = rs.getString("members");
                if (members != null) {
                    for (String m : members.split(",")) {
                        if (m.trim().equals(username)) {
                            groups.add(rs.getString("group_id"));
                            break;
                        }
                    }
                }
            }
        } catch (SQLException e) {
            e.printStackTrace();
        }
        return groups;
    }

    public ResultSet getMessagesForUser(String username, java.util.List<String> groupIds, int limit) throws SQLException {
        StringBuilder sql = new StringBuilder("SELECT * FROM messages WHERE sender = ? OR to_user = ?");
        if (!groupIds.isEmpty()) {
            sql.append(" OR to_group IN (");
            for (int i = 0; i < groupIds.size(); i++) {
                sql.append(i == 0 ? "?" : ",?");
            }
            sql.append(")");
        }
        sql.append(" ORDER BY id DESC LIMIT ?");
        
        PreparedStatement ps = conn.prepareStatement(sql.toString());
        int idx = 1;
        ps.setString(idx++, username);
        ps.setString(idx++, username);
        for (String gid : groupIds) {
            ps.setString(idx++, gid);
        }
        ps.setInt(idx, limit);
        return ps.executeQuery();
    }
}
