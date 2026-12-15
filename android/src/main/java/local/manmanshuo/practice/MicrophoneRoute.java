package local.manmanshuo.practice;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;

/** A short-lived request for the headset's duplex channel, owned by the microphone worker. */
final class MicrophoneRoute implements AutoCloseable {
    private final Context context;
    private final AudioManager manager;
    private boolean requested, legacy;
    private BroadcastReceiver receiver;
    private volatile int scoState=AudioManager.SCO_AUDIO_STATE_DISCONNECTED;
    private AudioDeviceInfo input;

    MicrophoneRoute(Context context,AudioManager manager) {
        this.context=context;
        this.manager=manager;
    }

    static boolean bluetooth(int type) {
        return type==AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type==AudioDeviceInfo.TYPE_BLE_HEADSET;
    }

    static String label(int type) {
        if (bluetooth(type)) return "bluetooth";
        if (type==AudioDeviceInfo.TYPE_WIRED_HEADSET || type==AudioDeviceInfo.TYPE_USB_HEADSET) return "wired";
        if (type==AudioDeviceInfo.TYPE_BUILTIN_MIC) return "phone";
        return type==0?"unknown":"external";
    }

    static boolean wired(int type) {
        return type==AudioDeviceInfo.TYPE_WIRED_HEADSET || type==AudioDeviceInfo.TYPE_USB_HEADSET
            || type==AudioDeviceInfo.TYPE_WIRED_HEADPHONES;
    }

    boolean duplex() { return requested || legacy; }
    AudioDeviceInfo input() { return input; }

    private AudioDeviceInfo findInput(boolean bt) {
        for (AudioDeviceInfo device:manager.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            if (bt?bluetooth(device.getType()):wired(device.getType())) return device;
        }
        return null;
    }

    void prepare(CaptureSession session) {
        try {
            input=findInput(false);
            if (input!=null || manager.getMode()!=AudioManager.MODE_NORMAL) return;
            boolean classic=false;
            for(AudioDeviceInfo d:manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if(wired(d.getType())) return;
                if(d.getType()==AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || bluetooth(d.getType())) classic=true;
            }
            if (Build.VERSION.SDK_INT>=31) {
                for(AudioDeviceInfo d:manager.getAvailableCommunicationDevices()) {
                    if(!bluetooth(d.getType()) || !manager.setCommunicationDevice(d)) continue;
                    requested=true;
                    long until=SystemClock.elapsedRealtime()+2200;
                    while(session.active() && SystemClock.elapsedRealtime()<until) {
                        AudioDeviceInfo selected=manager.getCommunicationDevice();
                        if(selected!=null && selected.getId()==d.getId()) break;
                        SystemClock.sleep(25);
                    }
                    break;
                }
            } else if (classic && manager.isBluetoothScoAvailableOffCall()) {
                startLegacy(session);
            }
            if(duplex()) input=findInput(true);
        } catch (RuntimeException e) {
            // A headset may support media playback but reject microphone access.
            close();
        }
    }

    @SuppressWarnings("deprecation")
    private void startLegacy(CaptureSession session) {
        receiver=new BroadcastReceiver() {
            @Override public void onReceive(Context c,Intent intent) {
                scoState=intent.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE,AudioManager.SCO_AUDIO_STATE_ERROR);
            }
        };
        context.registerReceiver(receiver,new IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED));
        legacy=true;
        manager.startBluetoothSco();
        long until=SystemClock.elapsedRealtime()+3000;
        while(session.active() && SystemClock.elapsedRealtime()<until &&
              scoState!=AudioManager.SCO_AUDIO_STATE_CONNECTED) SystemClock.sleep(30);
        if(scoState!=AudioManager.SCO_AUDIO_STATE_CONNECTED) close();
    }

    @Override @SuppressWarnings("deprecation")
    public void close() {
        if(requested && Build.VERSION.SDK_INT>=31) {
            try { manager.clearCommunicationDevice(); } catch(RuntimeException ignored) {}
        }
        if(legacy) {
            try { manager.stopBluetoothSco(); } catch(RuntimeException ignored) {}
        }
        if(receiver!=null) {
            try { context.unregisterReceiver(receiver); } catch(RuntimeException ignored) {}
        }
        input=null;
        requested=false;
        legacy=false;
        receiver=null;
    }
}
