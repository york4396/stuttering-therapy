package local.manmanshuo.practice;

import java.util.Arrays;

/** Feed the existing headphone stream from the saved clip instead of the mic. */
final class HeadsetReplay {
    final int generation;
    private final short[] samples;
    private final int count, rate;
    private final float gain;
    private long position;

    HeadsetReplay(int generation, short[] samples, int count, int rate, float gain) {
        this.generation=generation;
        this.samples=samples;
        this.count=count;
        this.rate=rate;
        this.gain=gain;
    }

    // The current headset may differ from the one that recorded the clip.
    // Overwrite the entire output block, including the tail after a short final read.
    void fill(short[] block,int frames,int outputRate) {
        int i=0;
        while(i<frames) {
            int index=(int)((position+i)*rate/outputRate);
            if(index>=count) break;
            block[i++]=PlaybackLevel.scale(samples[index],gain);
        }
        Arrays.fill(block,i,frames,(short)0);
    }

    boolean advance(int written,int outputRate) {
        position+=written;
        return position*rate >= (long)count*outputRate;
    }
}
