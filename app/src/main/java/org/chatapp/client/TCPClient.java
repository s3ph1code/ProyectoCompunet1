package org.chatapp.client;

import com.google.gson.Gson;
import com.google.gson.JsonObject;

import java.io.*;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.file.Files;
import java.util.Scanner;
import java.util.UUID;

public class TCPClient {
    private final String host;
    private final int port;
    private Socket socket;
    private BufferedReader reader;
    private PrintWriter writer;
    private final Gson gson = new Gson();

    public TCPClient(String host, int port) {
        this.host = host; this.port = port;
    }

    public void start() throws IOException {
        socket = new Socket(host, port);
        reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), "UTF-8"));
        writer = new PrintWriter(new OutputStreamWriter(socket.getOutputStream(), "UTF-8"), true);

        // reader thread
        new Thread(() -> {
            try {
                String line;
                while ((line = reader.readLine()) != null) {
                    System.out.println("[SERVER] " + line);
                }
            } catch (IOException e) {
                e.printStackTrace();
            }
        }, "reader").start();

        Scanner sc = new Scanner(System.in);
        printHelp();
        while (true) {
            String cmd = sc.nextLine();
            if (cmd.trim().isEmpty()) continue;
            if (cmd.startsWith("/quit")) break;
            handleCommand(cmd);
        }

        socket.close();
        sc.close(); // Cerrar el Scanner para evitar fugas de recursos
        System.out.println("Client closed");
    }

    private void handleCommand(String cmd) {
        try {
            if (cmd.startsWith("/register ")) {
                String user = cmd.substring(10).trim();
                JsonObject jo = new JsonObject();
                jo.addProperty("type", "register");
                jo.addProperty("username", user);
                writer.println(gson.toJson(jo));
            } else if (cmd.startsWith("/creategroup ")) {
                // format: /creategroup groupId member1,member2
                String[] parts = cmd.substring(13).split(" ", 2);
                String group = parts[0];
                String members = parts.length>1? parts[1] : "";
                JsonObject jo = new JsonObject();
                jo.addProperty("type", "create_group");
                jo.addProperty("group_id", group);
                jo.addProperty("members", members);
                writer.println(gson.toJson(jo));
            } else if (cmd.startsWith("/send ")) {
                // /send user message...
                String[] p = cmd.substring(6).split(" ", 2);
                String to = p[0];
                String msg = p.length>1? p[1] : "";
                JsonObject jo = new JsonObject();
                jo.addProperty("type", "send_text");
                jo.addProperty("to_type", "user");
                jo.addProperty("to", to);
                jo.addProperty("message", msg);
                writer.println(gson.toJson(jo));
            } else if (cmd.startsWith("/sendgroup ")) {
                String[] p = cmd.substring(11).split(" ", 2);
                String group = p[0];
                String msg = p.length>1? p[1] : "";
                JsonObject jo = new JsonObject();
                jo.addProperty("type", "send_text");
                jo.addProperty("to_type", "group");
                jo.addProperty("to", group);
                jo.addProperty("message", msg);
                writer.println(gson.toJson(jo));
            } else if (cmd.startsWith("/sendvoice ")) {
                // /sendvoice user filepath
                String[] p = cmd.substring(11).split(" ", 2);
                String to = p[0];
                String path = p[1];
                File f = new File(path);
                if (!f.exists()) { System.out.println("file not found"); return; }
                byte[] data = Files.readAllBytes(f.toPath());
                JsonObject jo = new JsonObject();
                jo.addProperty("type","voice_note");
                jo.addProperty("to_type","user");
                jo.addProperty("to", to);
                jo.addProperty("filename", f.getName());
                jo.addProperty("length", data.length);
                writer.println(gson.toJson(jo));
                // now send raw bytes
                OutputStream os = socket.getOutputStream();
                os.write(data);
                os.flush();
                System.out.println("voice sent");
            } else if (cmd.startsWith("/sendvoicegroup ")) {
                String[] p = cmd.substring(16).split(" ", 2);
                String group = p[0];
                String path = p[1];
                File f = new File(path);
                if (!f.exists()) { System.out.println("file not found"); return; }
                byte[] data = Files.readAllBytes(f.toPath());
                JsonObject jo = new JsonObject();
                jo.addProperty("type","voice_note");
                jo.addProperty("to_type","group");
                jo.addProperty("to", group);
                jo.addProperty("filename", f.getName());
                jo.addProperty("length", data.length);
                writer.println(gson.toJson(jo));
                OutputStream os = socket.getOutputStream();
                os.write(data);
                os.flush();
                System.out.println("voice group sent");
            } else if (cmd.startsWith("/startcall ")) {
                // /startcall group|user target
                String[] p = cmd.substring(11).split(" ",2);
                String target = p[0];
                String targetType = p.length>1? p[1] : "user";
                // generate call id
                String callId = UUID.randomUUID().toString();
                JsonObject jo = new JsonObject();
                jo.addProperty("type","start_call");
                jo.addProperty("call_id", callId);
                jo.addProperty("to_type", targetType);
                jo.addProperty("to", target);
                writer.println(gson.toJson(jo));
                System.out.println("call started with id " + callId + ". Others must /joincall " + callId + " <udpPort>");
            } else if (cmd.startsWith("/joincall ")) {
                // /joincall callId udpPort
                String[] p = cmd.substring(10).split(" ",2);
                String callId = p[0];
                int udpPort = Integer.parseInt(p[1]);
                String host = InetAddress.getLocalHost().getHostAddress();
                JsonObject jo = new JsonObject();
                jo.addProperty("type","join_call");
                jo.addProperty("call_id", callId);
                jo.addProperty("host", host);
                jo.addProperty("port", udpPort);
                writer.println(gson.toJson(jo));
                System.out.println("Joined call " + callId + " and advertised UDP " + host + ":" + udpPort);
                
                // Iniciar el cliente UDP para la llamada
                try {
                    UDPCallClient callClient = new UDPCallClient(callId, "localhost", 50000, udpPort);
                    callClient.start();
                    
                    // Agregar un shutdown hook para detener el cliente cuando se cierre la app
                    Runtime.getRuntime().addShutdownHook(new Thread(callClient::stop));
                    
                    System.out.println("Llamada en curso... Presiona CTRL+C para terminar.");
                } catch (Exception e) {
                    System.out.println("Error iniciando llamada: " + e.getMessage());
                    e.printStackTrace();
                }
            } else if (cmd.startsWith("/history")) {
                JsonObject jo = new JsonObject();
                jo.addProperty("type","history");
                jo.addProperty("limit", 20);
                writer.println(gson.toJson(jo));
            } else if (cmd.startsWith("/help")) {
                printHelp();
            } else {
                System.out.println("unknown command. /help");
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void printHelp() {
        System.out.println("Commands:");
        System.out.println("/register yourname");
        System.out.println("/creategroup groupId member1,member2");
        System.out.println("/send user message...");
        System.out.println("/sendgroup group message...");
        System.out.println("/sendvoice user filepath");
        System.out.println("/sendvoicegroup group filepath");
        System.out.println("/startcall target [user|group]");
        System.out.println("/joincall callId udpPort");
        System.out.println("/history");
        System.out.println("/quit");
    }

    public static void main(String[] args) throws IOException {
        String host = "localhost";
        int port = 12345;
        TCPClient c = new TCPClient(host, port);
        c.start();
    }
}
