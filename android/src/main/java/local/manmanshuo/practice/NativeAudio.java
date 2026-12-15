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

import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineStream;
import org.json.JSONObject;
import java.util.concurrent.ConcurrentHashMap;
import android.util.Base64;
import java.util.Map;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Only the bundled page can request a clip for opt-in, local history.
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
    private final ExecutorService transcription = Executors.newSingleThreadExecutor();
    private OfflineRecognizer recognizer; // Only touched by transcription worker
    private volatile int analysis;
    private final Map<Integer,Clip> clips = new ConcurrentHashMap<>();
    private int monitorId, monitorDelay = -1, permissionDelay = -1;
    private int permissionSlot;
    private volatile int generation;
    private int playback;
    private int permissionRequest;
    private Capture capture;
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

    @JavascriptInterface public void replay(int id, int slot) {
        activity.runOnUiThread(() -> {
            Clip clip = clips.get(slot);
            if (clip == null || !foreground || closed) { event(id,"playError"); return; }
            play(id, clip);
        });
    }

    private void play(int id, Clip recording) {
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
                ok = output(recording, task);
            } catch (RuntimeException | LinkageError error) {
                // Report without logging user text or samples.
            } finally {
                final String status = ok ? "ended" : "playError";
                activity.runOnUiThread(() -> {
                    if (task != generation) return;
                    playback = 0;
                    event(id, status);
                });
            }
        });
    }

    @JavascriptInterface public void transcribe(int id, int slot) {
        activity.runOnUiThread(() -> {
            Clip clip = clips.get(slot);
            if (closed || !foreground || clip == null) { event(id,"noText"); return; }
            analysis = id;
            transcription.execute(() -> {
                StringBuilder transcript = new StringBuilder();
                try {
                    if (analysis != id) return;
                    if (recognizer == null) {
                        OfflineRecognizerConfig config = new OfflineRecognizerConfig();
                        config.getModelConfig().setNumThreads(2);
                        config.getModelConfig().getZipformerCtc().setModel("asr/model.int8.onnx");
                        config.getModelConfig().setTokens("asr/tokens.txt");
                        recognizer = new OfflineRecognizer(assets, config);
                    }
                    // Bound decoder memory even when a speaker takes their time.
                    for (int start = 0; start < clip.count && analysis == id; ) {
                        int end = Math.min(clip.count, start + 20 * clip.rate);
                        if (end < clip.count) end = quietBoundary(clip, end);
                        float[] samples = new float[end-start];
                        for (int i=0; i<samples.length; ++i) samples[i] = clip.pcm[start+i] / 32768f;
                        OfflineStream stream = recognizer.createStream();
                        try {
                            stream.acceptWaveform(samples, clip.rate);
                            recognizer.decode(stream);
                            transcript.append(recognizer.getResult(stream).getText().trim());
                        } finally { stream.release(); }
                        start = end;
                    }
                } catch (RuntimeException | LinkageError e) {
                    transcript.setLength(0);
                }
                activity.runOnUiThread(() -> {
                    if (analysis != id || closed || activity.isDestroyed()) return;
                    analysis = 0;
                    String result = transcript.toString().trim();
                    if (result.isEmpty()) { event(id,"noText"); return; }
                    browser.evaluateJavascript("window.manmanTranscript?.(" + id + "," + JSONObject.quote(result) + ")", null);
                });
            });
        });
    }

    private static int quietBoundary(Clip clip, int end) {
        long best = Long.MAX_VALUE;
        int step = clip.rate / 10, split = end;
        for (int i=end-step; i>=end-4*clip.rate; i-=step) {
            long energy = 0;
            for (int j=0; j<step; j++) energy += Math.abs((int)clip.pcm[i+j]);
            if (energy < best) { best = energy; split = i + step / 2; }
        }
        return split;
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

    @JavascriptInterface public int sampleRate(int slot){
        Clip clip=clips.get(slot);
        return clip==null?0:clip.rate;
    }
    @JavascriptInterface public String sampleChunk(int slot,int offset){
        Clip clip=clips.get(slot);
        if(clip==null || offset<0)return "";
        int count=Math.min(24000,Math.min(clip.count,clip.rate*30)-offset);
        if(count<=0)return "";
        byte[] bytes=new byte[count*2];
        for(int i=0;i<count;i++){
            short x=clip.pcm[offset+i];
            bytes[2*i]=(byte)x;
            bytes[2*i+1]=(byte)(x>>8);
        }
        return Base64.encodeToString(bytes,Base64.NO_WRAP);
    }
    @JavascriptInterface public void monitor(int id,int ms){
        activity.runOnUiThread(()->{
            monitorId=id;
            monitorDelay=ms>=0&&ms<=300?ms:-1;
        });
    }

    @JavascriptInterface public void record(int id, int slot) {
        activity.runOnUiThread(() -> {
            if (closed || !foreground || slot < 0 || slot > 7 || capture != null || permissionRequest != 0) {
                event(id, "busy");
                return;
            }
            stopOutput();
            permissionSlot = slot;
            permissionDelay=monitorId==id?monitorDelay:-1;
            monitorId=0;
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
        Capture call = new Capture(id, permissionSlot, permissionDelay);
        capture = call;
        microphone.execute(() -> captureAudio(call));
    }

    private static final class Capture {
        final int id, slot, delay;
        volatile boolean stop;
        Capture(int id,int slot,int delay) { this.id = id; this.slot = slot; this.delay=delay; }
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
        HeadphoneMonitor monitor=null;
        Clip result = null;
        String status = "busy";
        try {
            if (call.stop) return;
            mic = openMic();
            if (mic == null) return;
            int rate = mic.getSampleRate();
            if(call.delay>=0){
                try { monitor=new HeadphoneMonitor(manager,rate,call.delay); }
                catch(RuntimeException e){status="headphones";return;}
            }
            short[] data = new short[rate * MAX_SECONDS];
            int count = 0, peak = 0;
            activity.runOnUiThread(() -> {
                if (capture == call && !call.stop) event(call.id, "recording");
            });
            long start = SystemClock.elapsedRealtime(), lastRead = start;
            while (!call.stop && count < data.length && SystemClock.elapsedRealtime()-start < MAX_SECONDS*1000L) {
                int n = mic.read(data, count, Math.min(rate/(monitor==null?20:100), data.length-count), AudioRecord.READ_NON_BLOCKING);
                if (n < 0 || SystemClock.elapsedRealtime() - lastRead > 3000) {
                    status = "interrupted";
                    return;
                }
                if (n == 0) { SystemClock.sleep(10); continue; }
                lastRead = SystemClock.elapsedRealtime();
                for (int i = count; i < count+n; i++) peak = Math.max(peak, Math.abs((int)data[i]));
                if(monitor!=null && !call.stop){
                    try { monitor.write(data,count,n); }
                    catch(RuntimeException e){status="headphones";return;}
                }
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
            if(monitor!=null)monitor.close();
            if (mic != null) {
                try { mic.stop(); } catch (IllegalStateException ignored) { }
                mic.release();
            }
            final String state = status;
            final Clip fresh = result;
            activity.runOnUiThread(() -> {
                if (capture != call) return;
                capture = null;
                if (fresh != null && !state.equals("silent")) clips.put(call.slot,fresh);
                event(call.id, state, fresh == null ? 0 : fresh.duration());
            });
        }
    }

    @JavascriptInterface public void stop(int id) {
        activity.runOnUiThread(() -> {
            if (id == analysis) analysis = 0;
            if (id == permissionRequest) permissionRequest = 0;
            if (capture != null && capture.id == id) capture.stop = true;
        });
    }

    @JavascriptInterface public void forget(int slot) {
        activity.runOnUiThread(() -> {
            analysis = 0;
            stopOutput();
            clips.remove(slot);
        });
    }

    @JavascriptInterface public void clear() { activity.runOnUiThread(this::discard); }

    private void discard() {
        stopOutput();
        permissionRequest = 0;
        if (capture != null) capture.stop = true;
        capture = null;
        analysis = 0;
        clips.clear();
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
        transcription.execute(() -> { if (recognizer != null) recognizer.release(); });
        transcription.shutdown();
        speaker.shutdown();
    }
}
