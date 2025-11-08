package org.chatapp.client;

import javax.sound.sampled.*;
import java.io.IOException;
import java.net.*;

/**
 * Cliente UDP para manejar llamadas de audio. Este cliente puede:
 * 1. Capturar audio del micrófono y enviarlo a través de UDP
 * 2. Recibir audio por UDP y reproducirlo en los altavoces
 */
public class UDPCallClient {
    private final String callId;
    private final String relayHost;
    private final int relayPort;
    private final int localPort;
    private DatagramSocket socket;
    private boolean running = false;

    /**
     * Crea un cliente UDP para llamadas
     * @param callId ID único para la llamada
     * @param relayHost Host del servidor de relay UDP
     * @param relayPort Puerto del servidor de relay UDP
     * @param localPort Puerto local para escuchar
     */
    public UDPCallClient(String callId, String relayHost, int relayPort, int localPort) {
        this.callId = callId;
        this.relayHost = relayHost;
        this.relayPort = relayPort;
        this.localPort = localPort;
    }

    /**
     * Inicia la llamada (captura y reproducción de audio)
     */
    public void start() throws IOException {
        socket = new DatagramSocket(localPort);
        running = true;

        // Hilo para capturar audio y enviarlo
        new Thread(this::captureAndSendAudio, "audio-sender").start();
        
        // Hilo para recibir audio y reproducirlo
        new Thread(this::receiveAndPlayAudio, "audio-receiver").start();
        
        System.out.println("Llamada iniciada en el puerto UDP " + localPort);
        System.out.println("Presiona CTRL+C para terminar la llamada");
    }

    /**
     * Detiene la llamada
     */
    public void stop() {
        running = false;
        if (socket != null) {
            socket.close();
        }
        System.out.println("Llamada terminada");
    }

    /**
     * Captura audio del micrófono y lo envía al servidor de relay
     */
    private void captureAndSendAudio() {
        try {
            AudioFormat format = new AudioFormat(16000f, 16, 1, true, false);
            DataLine.Info info = new DataLine.Info(TargetDataLine.class, format);
            TargetDataLine line = (TargetDataLine) AudioSystem.getLine(info);
            line.open(format);
            line.start();

            byte[] buffer = new byte[512]; // Tamaño de paquete pequeño para baja latencia
            InetAddress address = InetAddress.getByName(relayHost);
            
            while (running) {
                // Leer audio del micrófono
                int bytesRead = line.read(buffer, 0, buffer.length);
                
                if (bytesRead > 0) {
                    // Formato del paquete: [callId]|[audio data]
                    // El servidor de relay usa esto para identificar la llamada
                    byte[] packetData = new byte[callId.length() + 1 + bytesRead];
                    System.arraycopy(callId.getBytes(), 0, packetData, 0, callId.length());
                    packetData[callId.length()] = '|'; // Separador
                    System.arraycopy(buffer, 0, packetData, callId.length() + 1, bytesRead);
                    
                    // Enviar al servidor de relay
                    DatagramPacket packet = new DatagramPacket(packetData, packetData.length, address, relayPort);
                    socket.send(packet);
                }
            }
            
            line.stop();
            line.close();
        } catch (Exception e) {
            if (running) { // Solo mostrar error si no se cerró intencionalmente
                e.printStackTrace();
            }
        }
    }

    /**
     * Recibe audio del servidor de relay y lo reproduce
     */
    private void receiveAndPlayAudio() {
        try {
            AudioFormat format = new AudioFormat(16000f, 16, 1, true, false);
            DataLine.Info info = new DataLine.Info(SourceDataLine.class, format);
            SourceDataLine line = (SourceDataLine) AudioSystem.getLine(info);
            line.open(format);
            line.start();

            byte[] buffer = new byte[1024];
            DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
            
            while (running) {
                socket.receive(packet);
                
                // Extraer datos de audio (omitiendo el callId y el separador)
                String data = new String(packet.getData(), 0, packet.getLength());
                int sep = data.indexOf('|');
                
                if (sep > 0) {
                    // Solo reproducir si el callId coincide
                    String receivedCallId = data.substring(0, sep);
                    if (receivedCallId.equals(callId)) {
                        // Extraer solo los datos de audio
                        int audioLen = packet.getLength() - sep - 1;
                        if (audioLen > 0) {
                            line.write(packet.getData(), sep + 1, audioLen);
                        }
                    }
                }
            }
            
            line.drain();
            line.stop();
            line.close();
        } catch (Exception e) {
            if (running) { // Solo mostrar error si no se cerró intencionalmente
                e.printStackTrace();
            }
        }
    }
}