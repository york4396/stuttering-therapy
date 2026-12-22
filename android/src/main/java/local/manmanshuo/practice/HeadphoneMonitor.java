package local.manmanshuo.practice;

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRouting;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.Arrays;

/** Optional mic monitoring on the capture worker. Never intentionally select a loudspeaker. */
final class HeadphoneMonitor implements AutoCloseable {
    private AudioTrack track;
    private final Signal signal;
    private final int rate;
    private int outputId;
    private final short[] block;
    private volatile boolean disconnected;
    private long stalledSince;
    private final AudioRouting.OnRoutingChangedListener listener = routing -> {
        if (!matches(routing.getRoutedDevice())) {
            disconnected=true;
            try { track.setVolume(0); } catch (RuntimeException ignored) {}
        }
    };

    static boolean headphones(AudioDeviceInfo device) {
        if (device==null || !device.isSink()) return false;
        int type=device.getType();
        return MicrophoneRoute.wired(type) || MicrophoneRoute.bluetooth(type)
            || type==AudioDeviceInfo.TYPE_BLUETOOTH_A2DP;
    }

    private boolean matches(AudioDeviceInfo output) {
        return headphones(output) && output.getId()==outputId;
    }

    HeadphoneMonitor(AudioManager manager,int rate,int ms,boolean duplex){
        this.rate=rate;
        AudioDeviceInfo selected=null;
        if (duplex && Build.VERSION.SDK_INT>=31) {
            AudioDeviceInfo current=manager.getCommunicationDevice();
            if(headphones(current)) selected=current;
        }
        if(selected==null) for(AudioDeviceInfo d:manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)){
            if(!headphones(d)) continue;
            if(duplex && MicrophoneRoute.bluetooth(d.getType())) {selected=d;break;}
            if(!duplex && MicrophoneRoute.wired(d.getType())) {selected=d;break;}
            if(!duplex && d.getType()!=AudioDeviceInfo.TYPE_BLUETOOTH_SCO) selected=d;
        }
        if(selected==null)throw new IllegalStateException();
        outputId=selected.getId();
        signal=new Signal(rate,ms);
        block=new short[rate/100];
        int min=AudioTrack.getMinBufferSize(rate,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
        track=new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(duplex?AudioAttributes.USAGE_VOICE_COMMUNICATION:AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(Math.max(min,block.length*4))
            .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
            .setTransferMode(AudioTrack.MODE_STREAM).build();
        try{
            if(!track.setPreferredDevice(selected))throw new IllegalStateException();
            track.setVolume(0.45f);
            track.play();
            // Prime the route with silence. A preferred device is not necessarily the actual route.
            for(int i=0;i<100 && !matches(track.getRoutedDevice());i++){
                track.write(block,0,block.length,AudioTrack.WRITE_NON_BLOCKING);
                SystemClock.sleep(5);
            }
            if(!matches(track.getRoutedDevice()))throw new IllegalStateException();
            track.addOnRoutingChangedListener(listener,new Handler(Looper.getMainLooper()));
        } catch(RuntimeException e){track.release();throw e;}
    }
    static int delaySamples(int rate,int ms){
        if(ms<0||ms>300)throw new IllegalArgumentException();
        return rate*ms/1000;
    }
    static int copy(short[] input,int offset,short[] output,int count,short[] ring,int cursor){
        if(ring.length==0){System.arraycopy(input,offset,output,0,count);return 0;}
        for(int i=0;i<count;i++){
            output[i]=ring[cursor];
            ring[cursor]=input[offset+i];
            if(++cursor==ring.length)cursor=0;
        }
        return cursor;
    }
    // Both sources use one headphone stream. While replaying, discard live input
    // and any queued delay so no speech from the previous turn can leak through.
    static final class Signal {
        private final int rate;
        private short[] ring;
        private int cursor;
        Signal(int rate,int ms){
            this.rate=rate;
            ring=new short[delaySamples(rate,ms)];
        }
        void clear(){
            Arrays.fill(ring,(short)0);
            cursor=0;
        }
        void render(short[] input,short[] output,int count,int ms,HeadsetReplay replay){
            int target=replay==null?delaySamples(rate,ms):0;
            if(ring.length!=target) {
                clear();
                ring=new short[target];
            }
            if(replay!=null)replay.fill(output,count,rate);
            else cursor=copy(input,0,output,count,ring,cursor);
        }
    }
    int write(short[] data,int count,int ms,HeadsetReplay replay){
        if(disconnected || !matches(track.getRoutedDevice()))throw new IllegalStateException();
        signal.render(data,block,count,ms,replay);
        // Retry short writes without holding up microphone capture indefinitely.
        int written=0;
        long deadline=SystemClock.elapsedRealtime()+8;
        while(written<count && !disconnected) {
            int n=track.write(block,written,count-written,AudioTrack.WRITE_NON_BLOCKING);
            if(n<0)throw new IllegalStateException();
            written+=n;
            if(SystemClock.elapsedRealtime()>=deadline)break;
            if(n==0)SystemClock.sleep(1);
        }
        if(written>0)stalledSince=0;
        else if(stalledSince==0)stalledSince=SystemClock.elapsedRealtime();
        else if(SystemClock.elapsedRealtime()-stalledSince>3000)throw new IllegalStateException();
        return written;
    }
    @Override public void close(){
        try{
            track.removeOnRoutingChangedListener(listener);
            track.pause();
            track.flush();
        }catch(RuntimeException ignored){}finally{track.release();}
        signal.clear();
        Arrays.fill(block,(short)0);
    }
}
