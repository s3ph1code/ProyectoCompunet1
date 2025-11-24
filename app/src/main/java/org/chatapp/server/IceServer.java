package org.chatapp.server;

import com.zeroc.Ice.Communicator;
import com.zeroc.Ice.Util;
import com.zeroc.Ice.ObjectAdapter;
import com.zeroc.Ice.Identity;
import java.util.ArrayList;
import java.util.List;

public class IceServer {
    public static void main(String[] args) {
        List<String> extraArgs = new ArrayList<>();
        extraArgs.add("--Ice.Default.Protocol=ws");
        
        try (Communicator communicator = Util.initialize(args, "config.server", extraArgs)) {
            ObjectAdapter adapter = communicator.createObjectAdapterWithEndpoints("ChatAdapter", "ws -h localhost -p 10000");
            ChatServiceImpl chatService = new ChatServiceImpl();
            adapter.add(chatService, Util.stringToIdentity("ChatService"));
            adapter.activate();
            System.out.println("Ice Server started on ws -h localhost -p 10000...");
            communicator.waitForShutdown();
        }
    }
}
