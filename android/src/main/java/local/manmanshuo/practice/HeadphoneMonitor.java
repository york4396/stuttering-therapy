package local.manmanshuo.practice;

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRouting;
import android.media.AudioTrack;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.Arrays;

/** Optional mic monitoring on the capture worker. Never intentionally select a loudspeaker. */
final class HeadphoneMonitor implements AutoCloseable {
    private final AudioTrack track;
    private final short[] delayed;
    private final short[] block;
    private int cursor;
    private volatile boolean disconnected;
    private final AudioRouting.OnRoutingChangedListener listener = routing -> {
        if (!headphones(routing.getRoutedDevice())) disconnected = true;
    };

    static boolean headphones(AudioDeviceInfo device) {
        if (device==null || !device.isSink()) return false;
        int type=device.getType();
        return type==AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type==AudioDeviceInfo.TYPE_WIRED_HEADSET
            || type==AudioDeviceInfo.TYPE_USB_HEADSET || type==AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
            || type==AudioDeviceInfo.TYPE_BLE_HEADSET;
    }

    HeadphoneMonitor(AudioManager manager,int rate,int ms){
        AudioDeviceInfo selected=null;
        for(AudioDeviceInfo d:manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)){
            if(headphones(d)){selected=d;break;}
        }
        if(selected==null || manager.getStreamVolume(AudioManager.STREAM_MUSIC)==0)throw new IllegalStateException();
        delayed=new short[delaySamples(rate,ms)];
        block=new short[rate/100];
        int min=AudioTrack.getMinBufferSize(rate,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
        track=new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(Math.max(min,block.length*4))
            .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
            .setTransferMode(AudioTrack.MODE_STREAM).build();
        try{
            if(!track.setPreferredDevice(selected))throw new IllegalStateException();
            track.setVolume(0.3f);
            track.play();
            // Prime the route with silence. A preferred device is not necessarily the actual route.
            for(int i=0;i<40 && track.getRoutedDevice()==null;i++){
                track.write(block,0,block.length,AudioTrack.WRITE_NON_BLOCKING);
                SystemClock.sleep(5);
            }
            if(!headphones(track.getRoutedDevice()))throw new IllegalStateException();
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
    void write(short[] data,int offset,int count){
        if(disconnected || !headphones(track.getRoutedDevice()))throw new IllegalStateException();
        cursor=copy(data,offset,block,count,delayed,cursor);
        if(track.write(block,0,count,AudioTrack.WRITE_NON_BLOCKING)<0)throw new IllegalStateException();
    }
    @Override public void close(){
        try{
            track.removeOnRoutingChangedListener(listener);
            track.pause();
            track.flush();
        }catch(RuntimeException ignored){}finally{track.release();}
        Arrays.fill(delayed,(short)0);
    }
}
