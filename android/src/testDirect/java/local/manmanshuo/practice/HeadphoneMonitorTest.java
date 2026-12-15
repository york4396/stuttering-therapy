package local.manmanshuo.practice;

import org.junit.Test;
import static org.junit.Assert.*;

public class HeadphoneMonitorTest {
    @Test public void realtimeHonorsInputOffset() {
        short[] out = new short[3];
        assertEquals(0,HeadphoneMonitor.copy(new short[]{8,1,2,3},1,out,3,new short[0],0));
        assertArrayEquals(new short[]{1,2,3},out);
    }

    @Test public void delayIsSampleAccurateAcrossPartialReads() {
        short[] ring = new short[3], out = new short[4];
        short[] input = {1,2,3,4,5,6,7,8};
        int cursor = HeadphoneMonitor.copy(input,0,out,2,ring,0);
        assertArrayEquals(new short[]{0,0,0,0},out);
        cursor = HeadphoneMonitor.copy(input,2,out,4,ring,cursor);
        assertArrayEquals(new short[]{0,1,2,3},out);
        HeadphoneMonitor.copy(input,6,out,2,ring,cursor);
        assertArrayEquals(new short[]{4,5,2,3},out);
        assertEquals(5292,HeadphoneMonitor.delaySamples(44100,120));
        assertEquals(14400,HeadphoneMonitor.delaySamples(48000,300));
        assertThrows(IllegalArgumentException.class,()->HeadphoneMonitor.delaySamples(16000,-1));
        assertThrows(IllegalArgumentException.class,()->HeadphoneMonitor.delaySamples(16000,301));
    }
}
