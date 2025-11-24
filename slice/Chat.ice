module ChatApp {
    sequence<string> StringSeq;
    sequence<byte> AudioData;

    struct Message {
        string sender;
        string toType; // "user" or "group"
        string to;     // username or groupId
        string content;
        string type;   // "text" or "voice"
        long timestamp;
        string audioId;
        AudioData audio; 
    };

    sequence<Message> MessageSeq;

    interface ChatClient {
        void receiveMessage(Message msg);
    }

    interface ChatService {
        void register(string username, ChatClient* client);
        void unregister(string username);
        void createGroup(string groupId, StringSeq members);
        void sendMessage(string sender, string toType, string to, string message);
        void sendVoiceNote(string sender, string toType, string to, AudioData audio);
        MessageSeq getHistory(string username);
        StringSeq getUsers();
        AudioData getAudio(string audioId);
    }
};
