package local.manmanshuo.practice;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Stream only the recorded part of one mono clip. No file or WebView audio copy. */
final class SpeechUpload {
    private final String boundary = "Manman-" + UUID.randomUUID();
    private final byte[] prefix = ("--" + boundary + "\r\n"
        + "Content-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\n"
        + "Content-Type: audio/wav\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
    private final byte[] suffix = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.US_ASCII);
    private final short[] pcm;
    private final int count, rate, wavRate, samples;

    SpeechUpload(short[] pcm, int count, int rate) {
        if ((rate!=8000 && rate!=16000 && rate!=44100 && rate!=48000)
            || pcm==null || count<1 || count>pcm.length || count>120*rate)
            throw new IllegalArgumentException("Invalid clip");
        this.pcm=pcm;
        this.count=count;
        this.rate=rate;
        // A two-minute 44.1/48 kHz WAV exceeds the service's 8 MiB limit.
        wavRate=Math.min(rate,16000);
        samples=(int)(((long)count*wavRate+rate-1)/rate);
    }

    String type() { return "multipart/form-data; boundary=" + boundary; }
    int length() { return prefix.length + 44 + samples*2 + suffix.length; }

    interface Check { void run() throws IOException; }

    void write(OutputStream out, Check check) throws IOException {
        check.run();
        out.write(prefix);
        ByteBuffer data=ByteBuffer.allocate(16384).order(ByteOrder.LITTLE_ENDIAN);
        data.putInt(0x46464952).putInt(36+samples*2).putInt(0x45564157); // RIFF, WAVE
        data.putInt(0x20746d66).putInt(16).putShort((short)1).putShort((short)1); // PCM mono
        data.putInt(wavRate).putInt(wavRate*2).putShort((short)2).putShort((short)16);
        data.putInt(0x61746164).putInt(samples*2); // data
        for (int i=0, start=0; i<samples; i++) {
            if (!data.hasRemaining()) {
                check.run();
                out.write(data.array(),0,data.position());
                data.clear();
            }
            if (rate==wavRate) data.putShort(pcm[i]);
            else {
                int end=Math.min(count,(int)((long)(i+1)*rate/wavRate));
                int sum=0;
                for (int j=start;j<end;j++) sum+=pcm[j];
                data.putShort((short)(sum/(end-start)));
                start=end;
            }
        }
        check.run();
        out.write(data.array(),0,data.position());
        out.write(suffix);
    }
}
