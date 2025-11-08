package org.chatapp.audio;

import javax.sound.sampled.*;
import java.io.File;
import java.io.IOException;

public class AudioUtils {

    public static void recordWav(File outFile, int seconds) throws LineUnavailableException, IOException, InterruptedException {
        AudioFormat format = new AudioFormat(16000f, 16, 1, true, false);
        DataLine.Info info = new DataLine.Info(TargetDataLine.class, format);
        TargetDataLine line = (TargetDataLine) AudioSystem.getLine(info);
        line.open(format);
        line.start();
        AudioInputStream ais = new AudioInputStream(line);
        Thread writer = new Thread(() -> {
            try {
                javax.sound.sampled.AudioSystem.write(ais, AudioFileFormat.Type.WAVE, outFile);
            } catch (IOException e) {
                e.printStackTrace();
            }
        });
        writer.start();
        System.out.println("Recording for " + seconds + " seconds...");
        Thread.sleep(seconds * 1000L);
        line.stop();
        line.close();
        writer.join();
        System.out.println("Recorded to " + outFile.getAbsolutePath());
    }

    public static void playWav(File file) throws UnsupportedAudioFileException, LineUnavailableException, IOException {
        AudioInputStream ais = AudioSystem.getAudioInputStream(file);
        AudioFormat format = ais.getFormat();
        DataLine.Info info = new DataLine.Info(SourceDataLine.class, format);
        SourceDataLine line = (SourceDataLine) AudioSystem.getLine(info);
        line.open(format);
        line.start();
        byte[] buffer = new byte[4096];
        int read;
        while ((read = ais.read(buffer)) != -1) {
            line.write(buffer, 0, read);
        }
        line.drain();
        line.stop();
        line.close();
        ais.close();
    }
}
