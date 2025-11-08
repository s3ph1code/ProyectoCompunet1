package org.chatapp.server;

import java.io.IOException;
import java.net.*;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

public class UDPRelay {
    private final DatagramSocket socket;
    private final Map<String, CopyOnWriteArraySet<SocketAddress>> participants = new ConcurrentHashMap<>();
    private final TCPServer server;

    public UDPRelay(int port, TCPServer server) throws SocketException {
        this.socket = new DatagramSocket(port);
        this.server = server;
        System.out.println("UDP Relay listening on " + port);
    }

    public void start() throws IOException {
        byte[] buf = new byte[4096];
        DatagramPacket packet = new DatagramPacket(buf, buf.length);
        while (true) {
            socket.receive(packet);
            // expectation: first bytes contain callId as ASCII up to first '|'
            String s = new String(packet.getData(), 0, packet.getLength());
            int sep = s.indexOf('|');
            if (sep > 0) {
                String callId = s.substring(0, sep);
                // forward to others in call
                Set<SocketAddress> set = participants.get(callId);
                if (set != null) {
                    for (SocketAddress dest : set) {
                        if (!dest.equals(packet.getSocketAddress())) {
                            DatagramPacket out = new DatagramPacket(packet.getData(), packet.getLength(), dest);
                            socket.send(out);
                        }
                    }
                }
            }
        }
    }

    public void addParticipant(String callId, String host, int port) {
        try {
            InetSocketAddress addr = new InetSocketAddress(InetAddress.getByName(host), port);
            participants.computeIfAbsent(callId, k -> new CopyOnWriteArraySet<>()).add(addr);
            System.out.println("Added participant " + addr + " to call " + callId);
        } catch (UnknownHostException e) {
            e.printStackTrace();
        }
    }
}
