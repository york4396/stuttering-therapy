package local.manmanshuo.practice;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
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
    private final ExecutorService processing = Executors.newSingleThreadExecutor();
    private final ExecutorService microphone = Executors.newSingleThreadExecutor();
    private final ExecutorService transcription = Executors.newSingleThreadExecutor();
    private OfflineRecognizer recognizer; // Only touched by transcription worker
    private volatile int analysis;
    private final Map<Integer,Clip> clips = new ConcurrentHashMap<>();
    private int epoch;
    private volatile int generation;
    private int playback;
    private CaptureSession.Request permissionRequest;
    private CaptureSession capture;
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
        if (capture!=null && capture.active()) { event(id,"busy");return; }
        if (manager.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) {
            event(id,"volume");
            return;
        }
        final int task = generation;
        playback = id;
        // Wait for the duplex Bluetooth channel to be released before media playback.
        microphone.execute(() -> {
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
            short[] block=new short[4096];
            long deadline = SystemClock.elapsedRealtime() + sound.duration() + 5000;
            while (generation == task && SystemClock.elapsedRealtime() < deadline) {
                if (offset < sound.count) {
                    int length=Math.min(block.length,sound.count-offset);
                    for(int i=0;i<length;i++) block[i]=sound.replay(offset+i);
                    int n = track.write(block,0,length,AudioTrack.WRITE_NON_BLOCKING);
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
            short x=clip.replay(offset+i);
            bytes[2*i]=(byte)x;
            bytes[2*i+1]=(byte)(x>>8);
        }
        return Base64.encodeToString(bytes,Base64.NO_WRAP);
    }
    /** A negative slot is monitor-only. It never allocates a Take or enters the clip map. */
    @JavascriptInterface public void listen(int id,int ms) {
        request(new CaptureSession.Request(id,-1,Math.max(0,Math.min(300,ms))));
    }

    @JavascriptInterface public void setDelay(int id,int ms) {
        if(ms<0 || ms>300)return;
        activity.runOnUiThread(()->{
            CaptureSession.Request ear=capture==null?null:capture.monitor;
            if(ear!=null && ear.id==id)ear.delay=ms;
        });
    }

    @JavascriptInterface public void record(int id, int slot) {
        if(slot<0 || slot>3)return;
        request(new CaptureSession.Request(id,slot,0));
    }

    private void request(CaptureSession.Request request) {
        activity.runOnUiThread(() -> {
            if (closed || !foreground || permissionRequest!=null) {
                event(request.id,"busy");
                return;
            }
            stopOutput();
            if (allowed()) { startCapture(request); return; }
            permissionRequest=request;
            try {
                activity.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC_PERMISSION);
            } catch (RuntimeException e) {
                permissionRequest=null;
                event(request.id, "denied");
            }
        });
    }

    void permissionResult(boolean granted) {
        if (permissionRequest==null) return;
        if (!granted || !allowed()) {
            event(permissionRequest.id,"denied");
            permissionRequest=null;
        } else if (foreground) startCapture(permissionRequest);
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

    private void startCapture(CaptureSession.Request request) {
        permissionRequest=null;
        if(manager.isMicrophoneMute()) { event(request.id,"muted");return; }
        request.epoch=epoch;
        if(capture!=null && capture.add(request))return;
        if(capture!=null && !capture.closed()) { event(request.id,"busy");return; }
        CaptureSession call=new CaptureSession();
        call.add(request);
        capture=call;
        microphone.execute(()->captureAudio(call));
    }

    private static final class Clip {
        final short[] pcm;
        final int count, rate;
        final float gain;
        Clip(short[] pcm,int count,int rate) {
            this.pcm=pcm;
            this.count=count;
            this.rate=rate;
            gain=PlaybackLevel.gain(pcm,count,rate);
        }
        int duration() { return (int) (1000L * count / rate); }
        short replay(int index) { return PlaybackLevel.scale(pcm[index],gain); }
    }

    private static final class Take {
        final short[] data;
        final int rate;
        int count, peak;
        Take(int rate) {
            this.rate=rate;
            data=new short[rate*MAX_SECONDS];
        }
        void append(short[] block,int n) {
            n=Math.min(n,data.length-count);
            for (int i=0; i<n; i++) peak=Math.max(peak,Math.abs((int)block[i]));
            System.arraycopy(block,0,data,count,n);
            count+=n;
        }
        boolean full() { return count==data.length; }
    }

    private AudioRecord openMic(MicrophoneRoute route) {
        if(!allowed()) throw new SecurityException();
        int[] sources=route.duplex()
            ? new int[]{MediaRecorder.AudioSource.VOICE_COMMUNICATION,MediaRecorder.AudioSource.MIC}
            : new int[]{MediaRecorder.AudioSource.MIC,MediaRecorder.AudioSource.VOICE_RECOGNITION};
        int[] rates=route.duplex()?new int[]{16000,8000}:new int[]{16000,44100,48000};
        for(int source:sources) for(int rate:rates) {
            int min=AudioRecord.getMinBufferSize(rate,AudioFormat.CHANNEL_IN_MONO,PCM);
            if(min<=0)continue;
            AudioRecord mic=null;
            try {
                mic=new AudioRecord(source,rate,AudioFormat.CHANNEL_IN_MONO,PCM,Math.max(2*min,rate/4));
                if(mic.getState()==AudioRecord.STATE_INITIALIZED) {
                    if(route.input()!=null) mic.setPreferredDevice(route.input());
                    mic.startRecording();
                    if(mic.getRecordingState()==AudioRecord.RECORDSTATE_RECORDING)return mic;
                }
            } catch(SecurityException denied) {
                if(mic!=null)mic.release();
                throw denied;
            } catch(IllegalStateException | IllegalArgumentException | UnsupportedOperationException ignored) {}
            if(mic!=null)mic.release();
        }
        return null;
    }

    private static void releaseMic(AudioRecord mic) {
        if(mic==null)return;
        try { mic.stop(); } catch(IllegalStateException ignored) {}
        mic.release();
    }

    private static int inputType(AudioRecord mic) {
        AudioDeviceInfo actual=mic.getRoutedDevice();
        return actual==null?0:actual.getType();
    }

    private void notifyInput(int id,int type) {
        String label=MicrophoneRoute.label(type);
        activity.runOnUiThread(()->{
            if(!closed && !activity.isDestroyed()) {
                browser.evaluateJavascript("window.manmanInput?.("+id+",'"+label+"')",null);
            }
        });
    }

    private void finishRecording(CaptureSession call,CaptureSession.Request request,Take take) {
        call.finish(request);
        // Compute level and trim away unused space off the real-time microphone thread.
        processing.execute(()->{
            String problem=take==null || take.count<take.rate/8?"short":take.peak==0?"silent":null;
            Clip clip=problem!=null?null:new Clip(take.count<take.data.length/2?
                Arrays.copyOf(take.data,take.count):take.data,take.count,take.rate);
            activity.runOnUiThread(()->{
                if(request.epoch!=epoch || closed)return;
                if(clip==null) { event(request.id,problem);return; }
                clips.put(request.slot,clip);
                event(request.id,"ready",clip.duration());
            });
        });
    }

    private void report(CaptureSession.Request req,String state) {
        if(req!=null)activity.runOnUiThread(()->event(req.id,state));
    }

    private void captureAudio(CaptureSession call) {
        AudioRecord mic=null;
        HeadphoneMonitor monitor=null;
        MicrophoneRoute route=new MicrophoneRoute(activity,manager);
        String failure="busy";
        Take take=null;
        try {
            if(!call.active())return;
            route.prepare(call);
            if(!call.active())return;
            mic=openMic(route);
            if(route.duplex()) {
                // The preference may be rejected or the route may still be changing.
                long until=SystemClock.elapsedRealtime()+900;
                while(mic!=null && call.active() && !MicrophoneRoute.bluetooth(inputType(mic))
                        && SystemClock.elapsedRealtime()<until)SystemClock.sleep(20);
                if(mic==null || !MicrophoneRoute.bluetooth(inputType(mic))) {
                    releaseMic(mic);
                    mic=null;
                    route.close();
                    if(!call.active())return;
                    mic=openMic(route);
                }
            }
            if(mic==null)return;
            failure="interrupted";
            int rate=mic.getSampleRate();
            short[] block=new short[rate/100];
            int input=inputType(mic);
            long lastRead=SystemClock.elapsedRealtime(), nextCheck=lastRead+200;
            CaptureSession.Request listening=null;
            while(!call.retireIfEmpty()) {
                CaptureSession.Request rec=call.recording, ear=call.monitor;
                if(rec!=null && (rec.stopping || (take!=null && take.full()))) {
                    finishRecording(call,rec,take);
                    take=null;
                    continue;
                }
                if(ear!=listening) {
                    if(monitor!=null){monitor.close();monitor=null;}
                    listening=ear;
                    if(ear!=null) {
                        try {
                            monitor=new HeadphoneMonitor(manager,rate,ear.delay,route.duplex());
                            report(ear,"listening");
                            notifyInput(ear.id,input);
                        } catch(RuntimeException e) {
                            call.finish(ear);
                            report(ear,"headphones");
                            continue;
                        }
                    }
                }
                if(rec!=null && take==null) {
                    take=new Take(rate);
                    report(rec,"recording");
                    notifyInput(rec.id,input);
                }
                int n=mic.read(block,0,block.length,AudioRecord.READ_NON_BLOCKING);
                long now=SystemClock.elapsedRealtime();
                if(n<0 || now-lastRead>3000)return;
                if(n==0) { SystemClock.sleep(3);continue; }
                lastRead=now;
                if(now>=nextCheck) {
                    int actual=inputType(mic);
                    if(actual!=input) {
                        input=actual;
                        if(rec!=null)notifyInput(rec.id,input);
                        if(ear!=null)notifyInput(ear.id,input);
                    }
                    nextCheck=now+350;
                }
                if(take!=null)take.append(block,n);
                if(monitor!=null && ear==call.monitor) {
                    try { monitor.write(block,n,ear.delay); }
                    catch(RuntimeException e) {
                        monitor.close();
                        monitor=null;
                        call.finish(ear);
                        report(ear,"headphones");
                    }
                }
            }
        } catch(SecurityException e) {
            failure="denied";
        } catch(RuntimeException e) {
            failure="interrupted";
        } finally {
            call.close();
            if(monitor!=null)monitor.close();
            releaseMic(mic);
            route.close();
            report(call.monitor,failure);
            report(call.recording,failure);
        }
    }

    @JavascriptInterface public void stop(int id) {
        activity.runOnUiThread(() -> {
            if(id==analysis)analysis=0;
            if(permissionRequest!=null && id==permissionRequest.id)permissionRequest=null;
            if(capture!=null)capture.stop(id);
        });
    }


    @JavascriptInterface public void forget(int slot) {
        activity.runOnUiThread(() -> {
            analysis = 0;
            stopOutput();
            clips.remove(slot);
        });
    }

    // A new passage or conversation turn retires only the old recordings.
    // The same live microphone can continue across many recording epochs.
    @JavascriptInterface public void clearClips() { activity.runOnUiThread(this::discardClips); }
    @JavascriptInterface public void clear() { activity.runOnUiThread(this::discard); }

    private void discardClips() {
        stopOutput();
        if(permissionRequest!=null && !permissionRequest.live())permissionRequest=null;
        epoch++;
        if(capture!=null)capture.stopRecording();
        analysis = 0;
        clips.clear();
    }

    private void discard() {
        discardClips();
        permissionRequest=null;
        if(capture!=null)capture.close();
        capture=null;
    }

    void resume() {
        foreground = true;
        if (permissionRequest!=null && allowed()) startCapture(permissionRequest);
    }

    boolean requestingPermission() { return permissionRequest!=null; }

    void pause() {
        foreground = false;
        stopOutput();
        if (capture!=null) {
            CaptureSession.Request ear=capture.monitor, rec=capture.recording;
            if(ear!=null) { capture.stop(ear.id);event(ear.id,"suspended"); }
            if(rec!=null)capture.stop(rec.id);
        }
    }

    void background() {
        if(permissionRequest!=null) event(permissionRequest.id,"cancelled");
        permissionRequest=null;
    }

    void close() {
        closed = true;
        discard();
        microphone.shutdown();
        transcription.execute(() -> { if (recognizer != null) recognizer.release(); });
        transcription.shutdown();
        processing.shutdown();
    }
}
