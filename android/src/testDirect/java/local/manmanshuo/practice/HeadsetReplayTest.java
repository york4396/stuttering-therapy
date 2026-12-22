package local.manmanshuo.practice;

import org.junit.Test;
import static org.junit.Assert.*;

public class HeadsetReplayTest {
    @Test public void overridesLiveInputAndClearsTheTailWithoutChangingTheClip(){
        short[] input={200,300,-400,0},mic={71,72,73,74};
        HeadsetReplay replay=new HeadsetReplay(1,input,3,16000,2);
        replay.fill(mic,4,16000);
        assertArrayEquals(new short[]{400,600,-800,0},mic);
        assertArrayEquals(new short[]{200,300,-400,0},input);
        assertTrue(replay.advance(4,16000));
    }
    @Test public void preservesPlaybackSpeedAcrossChangedRoutesAndPartialWrites(){
        HeadsetReplay replay=new HeadsetReplay(2,new short[]{10,20,30},3,8000,1);
        short[] block=new short[4];
        replay.fill(block,4,16000);
        assertArrayEquals(new short[]{10,10,20,20},block);
        assertFalse(replay.advance(0,16000));
        assertFalse(replay.advance(3,16000));
        replay.fill(block,4,16000);
        assertArrayEquals(new short[]{20,30,30,0},block);
        assertTrue(replay.advance(3,16000));
    }
    @Test public void delayedMicAudioIsNotMixedWithTheClipAndResumesWithFreshSamples(){
        HeadphoneMonitor.Signal signal=new HeadphoneMonitor.Signal(1000,3);
        short[] mic={7,8,9},out=new short[3];
        signal.render(new short[]{91,92,93},out,3,3,null);
        assertArrayEquals(new short[3],out);
        HeadsetReplay replay=new HeadsetReplay(1,new short[]{10,20,30,40},4,1000,1);
        signal.render(mic,out,3,3,replay);
        assertArrayEquals(new short[]{10,20,30},out);
        assertFalse(replay.advance(3,1000));
        signal.render(mic,out,3,3,replay);
        assertArrayEquals(new short[]{40,0,0},out);
        assertArrayEquals(new short[]{7,8,9},mic);
        assertTrue(replay.advance(3,1000));
        signal.render(new short[]{1,2,3},out,3,3,null);
        assertArrayEquals(new short[3],out);
        signal.render(new short[]{4,5,6},out,3,3,null);
        assertArrayEquals(new short[]{1,2,3},out);
    }
    @Test public void cancellingReplayRestoresOnlyFreshInputWithTheCurrentDelay(){
        HeadphoneMonitor.Signal signal=new HeadphoneMonitor.Signal(1000,0);
        short[] out=new short[3];
        signal.render(new short[]{1,2,3},out,3,0,null);
        assertArrayEquals(new short[]{1,2,3},out);
        HeadsetReplay replay=new HeadsetReplay(1,new short[]{10,20,30,40},4,1000,1);
        signal.render(new short[]{7,8,9},out,3,0,replay);
        assertArrayEquals(new short[]{10,20,30},out);
        assertFalse(replay.advance(3,1000));
        signal.render(new short[]{4,5,6},out,3,1,null);
        assertArrayEquals(new short[]{0,4,5},out);
    }
}
