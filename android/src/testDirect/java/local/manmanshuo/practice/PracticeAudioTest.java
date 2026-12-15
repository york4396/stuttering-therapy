package local.manmanshuo.practice;

import android.media.AudioDeviceInfo;
import org.junit.Test;
import static org.junit.Assert.*;

public class PracticeAudioTest {
    @Test public void independentSessionCanRunWithoutAnyTake() {
        CaptureSession call=new CaptureSession();
        CaptureSession.Request ear=new CaptureSession.Request(1,-1,120);
        assertTrue(call.add(ear));
        assertTrue(call.active());
        assertNull(call.recording);
        assertFalse(call.retireIfEmpty());
        CaptureSession.Request take=new CaptureSession.Request(2,1,0);
        assertTrue(call.add(take));
        assertFalse(call.add(new CaptureSession.Request(3,2,0)));
        call.stop(2);
        assertTrue(take.stopping);
        assertTrue(call.active());
        call.finish(take);
        assertNull(call.recording);
        assertSame(ear,call.monitor);
        call.stop(1);
        assertTrue(call.retireIfEmpty());
        assertFalse(call.add(take));
    }

    @Test public void changingPassagesKeepsTheSameMonitorAndItsDelay() {
        CaptureSession call=new CaptureSession();
        CaptureSession.Request ear=new CaptureSession.Request(1,-1,200);
        assertTrue(call.add(ear));
        for(int i=2;i<=5;i++){
            CaptureSession.Request take=new CaptureSession.Request(i,0,0);
            assertTrue(call.add(take));
            call.stopRecording();
            assertTrue(take.stopping);
            call.finish(take);
            assertFalse(call.retireIfEmpty());
            assertSame(ear,call.monitor);
            assertEquals(200,call.monitor.delay);
            assertTrue(call.active());
        }
    }

    @Test public void stoppingHeadphonesDoesNotFinishOrReplaceRecording() {
        CaptureSession call=new CaptureSession();
        CaptureSession.Request take=new CaptureSession.Request(1,0,0);
        CaptureSession.Request ear=new CaptureSession.Request(2,-1,0);
        assertTrue(call.add(take));
        assertTrue(call.add(ear));
        call.stop(2);
        assertSame(take,call.recording);
        assertFalse(take.stopping);
        assertTrue(call.add(new CaptureSession.Request(3,-1,60)));
        call.finish(ear);
        call.stop(2);
        assertEquals(3,call.monitor.id);
        call.close();
        assertFalse(call.active());
        assertTrue(call.retireIfEmpty());
    }

    @Test public void gainLiftsQuietSpeechEvenWithPausesAndOneTransient() {
        short[] samples=new short[16000];
        for(int i=8000;i<samples.length;i++) samples[i]=(short)(i%2==0?-450:450);
        samples[8300]=Short.MIN_VALUE;
        float gain=PlaybackLevel.gain(samples,samples.length,16000);
        assertEquals(8,gain,0.01);
        assertEquals(3600,PlaybackLevel.scale(samples[8001],gain));
        assertEquals(-3600,PlaybackLevel.scale(samples[8002],gain));
        assertEquals(450,samples[8001]);
        assertEquals(0,PlaybackLevel.scale((short)0,gain));
        assertTrue(PlaybackLevel.scale(Short.MIN_VALUE,gain)<-24000);
        assertTrue(PlaybackLevel.scale(Short.MAX_VALUE,gain)>24000);
        for(int i=Short.MIN_VALUE;i<Short.MAX_VALUE;i++)
            assertTrue(PlaybackLevel.scale((short)i,gain)<=PlaybackLevel.scale((short)(i+1),gain));
    }

    @Test public void silenceAndAlreadyLoudAudioAreUnchanged() {
        short[] samples=new short[16000];
        assertEquals(1,PlaybackLevel.gain(samples,samples.length,16000),0);
        java.util.Arrays.fill(samples,(short)20);
        assertEquals(1,PlaybackLevel.gain(samples,samples.length,16000),0);
        java.util.Arrays.fill(samples,(short)10000);
        assertEquals(1,PlaybackLevel.gain(samples,samples.length,16000),0);
        assertEquals(Short.MIN_VALUE,PlaybackLevel.scale(Short.MIN_VALUE,1));
    }

    @Test public void onlyHeadsetsWithAnInputCountAsBluetoothMicrophones() {
        assertEquals("bluetooth",MicrophoneRoute.label(AudioDeviceInfo.TYPE_BLUETOOTH_SCO));
        assertEquals("bluetooth",MicrophoneRoute.label(AudioDeviceInfo.TYPE_BLE_HEADSET));
        assertFalse(MicrophoneRoute.bluetooth(AudioDeviceInfo.TYPE_BLUETOOTH_A2DP));
        assertEquals("phone",MicrophoneRoute.label(AudioDeviceInfo.TYPE_BUILTIN_MIC));
        assertEquals("wired",MicrophoneRoute.label(AudioDeviceInfo.TYPE_USB_HEADSET));
        assertEquals("unknown",MicrophoneRoute.label(0));
    }
}
