package local.manmanshuo.practice;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Only the bundled page can use this interface. Samples never leave app memory.
public final class NativeAudio {
    static final int MIC_PERMISSION = 1;
    private static final int PCM = AudioFormat.ENCODING_PCM_16BIT;
    private static final int MAX_SECONDS = 120;
    private final Activity activity;
    private final WebView browser;
    private final AssetManager assets;
    private final AudioManager manager;
    private final ExecutorService speaker = Executors.newSingleThreadExecutor();
    private final ExecutorService microphone = Executors.newSingleThreadExecutor();
    private OfflineTts tts; // speaker thread only
    private volatile int generation;
    private int playback;
    private int permissionRequest;
    private Capture capture;
    private Clip clip;
    private boolean closed;
    private boolean foreground;

    NativeAudio(Activity activity, WebView browser) {
        this.activity = activity;
        this.browser = browser;
        assets = activity.getAssets();
        manager = (AudioManager) activity.getSystemService(Context.AUDIO_SERVICE);
    }

    // All state transitions and callbacks except audio I/O run on the UI thread.
    private void event(int id, String state, int ms) {
        if (!closed && !activity.isDestroyed() && id != 0) {
            browser.evaluateJavascript("window.manmanAudioEvent?.(" + id + ",'" + state + "'," + ms + ")", null);
        }
    }

    private void event(int id, String state) { event(id, state, 0); }

    @JavascriptInterface public void speak(String text, float rate, int id) {
        activity.runOnUiThread(() -> {
            if (closed || !foreground || text == null || text.trim().isEmpty() || text.length() > 500) {
                event(id, "speechError");
                return;
            }
            play(id, null, text.trim(), Math.min(1f, Math.max(.7f, rate)));
        });
    }

    @JavascriptInterface public void replay(int id) {
        activity.runOnUiThread(() -> {
            if (clip == null || !foreground || closed) { event(id,"playError"); return; }
            play(id, clip, null, 1f);
        });
    }

    private void play(int id, Clip recording, String text, float rate) {
        stopOutput();
        if (capture != null || manager.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) {
            event(id,"volume");
            return;
        }
        final int task = generation;
        playback = id;
        speaker.execute(() -> {
            boolean ok = false;
            try {
                if (task != generation) return;
                Clip sound = recording == null ? synthesize(text, rate) : recording;
                if (task != generation) return;
                ok = output(sound, task);
            } catch (RuntimeException | LinkageError error) {
                // Report without logging user text or samples.
            } finally {
                final String status = ok ? "ended" : recording == null ? "speechError" : "playError";
                activity.runOnUiThread(() -> {
                    if (task != generation) return;
                    playback = 0;
                    event(id, status);
                });
            }
        });
    }

    private Clip synthesize(String text, float rate) {
        if (tts == null) {
            OfflineTtsConfig config = new OfflineTtsConfig();
            config.getModel().setNumThreads(2);
            OfflineTtsVitsModelConfig voice = config.getModel().getVits();
            voice.setModel("mandarin/zh_CN-xiao_ya-medium.onnx");
            voice.setTokens("mandarin/tokens.txt");
            voice.setLexicon("mandarin/lexicon.txt");
            config.setRuleFsts("mandarin/phone.fst,mandarin/date.fst,mandarin/number.fst");
            tts = new OfflineTts(assets, config);
        }
        // The model's standalone 一 entry is fourth tone. Use yī in isolation.
        String phrase = text.equals("一") ? "衣" : text;
        GeneratedAudio result = tts.generate(phrase, 0, rate);
        float[] samples = result.getSamples();
        if (samples.length == 0) throw new IllegalStateException("Empty speech");
        short[] pcm = new short[samples.length];
        for (int i = 0; i < samples.length; i++) {
            pcm[i] = (short) (32767 * Math.min(1f, Math.max(-1f, samples[i])));
        }
        return new Clip(pcm, pcm.length, result.getSampleRate());
    }

    private boolean output(Clip sound, int task) {
        int min = AudioTrack.getMinBufferSize(sound.rate, AudioFormat.CHANNEL_OUT_MONO, PCM);
        if (min <= 0 || sound.count == 0) return false;
        AudioTrack track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(sound.rate)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(PCM).build())
            .setTransferMode(AudioTrack.MODE_STREAM)
            .setBufferSizeInBytes(Math.max(2 * min, sound.rate / 4)).build();
        try {
            if (task != generation || track.getState() != AudioTrack.STATE_INITIALIZED) return false;
            track.play();
            int offset = 0;
            long deadline = SystemClock.elapsedRealtime() + sound.duration() + 5000;
            while (generation == task && SystemClock.elapsedRealtime() < deadline) {
                if (offset < sound.count) {
                    int n = track.write(sound.pcm, offset, Math.min(4096,sound.count - offset), AudioTrack.WRITE_NON_BLOCKING);
                    if (n < 0) return false;
                    offset += n;
                    if (n > 0) continue;
                } else if (track.getPlaybackHeadPosition() >= sound.count) {
                    return true;
                }
                SystemClock.sleep(10);
            }
            return false;
        } finally {
            track.release();
        }
    }

    private void stopOutput() {
        generation++;
        if (playback != 0) event(playback,"ended");
        playback = 0;
    }

    @JavascriptInterface public void silence() { activity.runOnUiThread(this::stopOutput); }

    private boolean allowed() {
        return activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface public void record(int id) {
        activity.runOnUiThread(() -> {
            if (closed || !foreground || capture != null || permissionRequest != 0) {
                event(id, "busy");
                return;
            }
            stopOutput();
            if (allowed()) { startCapture(id); return; }
            permissionRequest = id;
            try {
                activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_PERMISSION);
            } catch (RuntimeException e) {
                permissionRequest = 0;
                event(id, "denied");
            }
        });
    }

    void permissionResult(boolean granted) {
        if (permissionRequest == 0) return;
        int id = permissionRequest;
        if (!granted || !allowed()) {
            permissionRequest = 0;
            event(id, "denied");
        } else if (foreground) startCapture(id);
        // If the system dialog paused this Activity, onResume will start capture.
    }

    @JavascriptInterface public void settings() {
        activity.runOnUiThread(() -> {
            if (closed || !foreground) return;
            try {
                activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + activity.getPackageName())));
            } catch (RuntimeException ignored) { }
        });
    }

    private void startCapture(int id) {
        permissionRequest = 0;
        if (manager.isMicrophoneMute()) { event(id, "muted"); return; }
        Capture call = new Capture(id);
        capture = call;
        clip = null;
        microphone.execute(() -> captureAudio(call));
    }

    private static final class Capture {
        final int id;
        volatile boolean stop;
        Capture(int id) { this.id = id; }
    }

    private static final class Clip {
        final short[] pcm;
        final int count, rate;
        Clip(short[] pcm, int count, int rate) {
            this.pcm = pcm;
            this.count = count;
            this.rate = rate;
        }
        int duration() { return (int) (1000L * count / rate); }
    }

    private AudioRecord openMic() {
        // Permission may have changed while waiting for the previous read to stop.
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            throw new SecurityException("Microphone permission no longer granted");
        }
        for (int source : new int[]{MediaRecorder.AudioSource.MIC, MediaRecorder.AudioSource.VOICE_RECOGNITION}) {
            for (int rate : new int[]{16000, 44100, 48000}) {
                int min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, PCM);
                if (min <= 0) continue;
                AudioRecord mic = null;
                try {
                    mic = new AudioRecord(source, rate, AudioFormat.CHANNEL_IN_MONO, PCM, Math.max(2 * min, rate / 4));
                    if (mic.getState() == AudioRecord.STATE_INITIALIZED) {
                        mic.startRecording();
                        if (mic.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) return mic;
                    }
                } catch (SecurityException denied) {
                    if (mic != null) mic.release();
                    throw denied;
                } catch (IllegalStateException | IllegalArgumentException | UnsupportedOperationException ignored) { }
                if (mic != null) mic.release();
            }
        }
        return null;
    }

    private void captureAudio(Capture call) {
        AudioRecord mic = null;
        Clip result = null;
        String status = "busy";
        try {
            if (call.stop) return;
            mic = openMic();
            if (mic == null) return;
            int rate = mic.getSampleRate();
            short[] data = new short[rate * MAX_SECONDS];
            int count = 0, peak = 0;
            activity.runOnUiThread(() -> {
                if (capture == call && !call.stop) event(call.id, "recording");
            });
            long start = SystemClock.elapsedRealtime(), lastRead = start;
            while (!call.stop && count < data.length && SystemClock.elapsedRealtime()-start < MAX_SECONDS*1000L) {
                int n = mic.read(data, count, Math.min(rate/20, data.length-count), AudioRecord.READ_NON_BLOCKING);
                if (n < 0 || SystemClock.elapsedRealtime() - lastRead > 3000) {
                    status = "interrupted";
                    return;
                }
                if (n == 0) { SystemClock.sleep(10); continue; }
                lastRead = SystemClock.elapsedRealtime();
                for (int i = count; i < count+n; i++) peak = Math.max(peak, Math.abs((int)data[i]));
                count += n;
            }
            if (count < rate/8) { status = "short"; return; }
            result = new Clip(count < data.length / 2 ? Arrays.copyOf(data, count) : data, count, rate);
            status = peak == 0 ? "silent" : "ready";
        } catch (SecurityException e) {
            status = "denied";
        } catch (RuntimeException e) {
            status = "interrupted";
        } finally {
            if (mic != null) {
                try { mic.stop(); } catch (IllegalStateException ignored) { }
                mic.release();
            }
            final String state = status;
            final Clip fresh = result;
            activity.runOnUiThread(() -> {
                if (capture != call) return;
                capture = null;
                clip = fresh;
                event(call.id, state, fresh == null ? 0 : fresh.duration());
            });
        }
    }

    @JavascriptInterface public void stop(int id) {
        activity.runOnUiThread(() -> {
            if (id == permissionRequest) permissionRequest = 0;
            if (capture != null && capture.id == id) capture.stop = true;
        });
    }

    @JavascriptInterface public void clear() { activity.runOnUiThread(this::discard); }

    private void discard() {
        stopOutput();
        permissionRequest = 0;
        if (capture != null) capture.stop = true;
        capture = null;
        clip = null;
    }

    void resume() {
        foreground = true;
        if (permissionRequest != 0 && allowed()) startCapture(permissionRequest);
    }

    void pause() {
        foreground = false;
        stopOutput();
        if (capture != null) capture.stop = true;
    }

    void background() {
        if (permissionRequest != 0) event(permissionRequest, "cancelled");
        permissionRequest = 0;
    }

    void close() {
        closed = true;
        discard();
        microphone.shutdown();
        speaker.execute(() -> { if (tts != null) tts.release(); });
        speaker.shutdown();
    }
}
