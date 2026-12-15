package local.manmanshuo.practice;

import java.util.Arrays;

/** Estimate a fixed replay gain from 20 ms windows. Pauses and brief clicks shouldn't set the level. */
final class PlaybackLevel {
    private PlaybackLevel() {}

    static float gain(short[] pcm,int count,int rate) {
        int window=rate/50;
        double[] levels=new double[(count+window-1)/window];
        int used=0;
        for (int start=0; start<count; start+=window) {
            int end=Math.min(count,start+window);
            long sum=0;
            for(int i=start;i<end;i++) sum+=(long)pcm[i]*pcm[i];
            double rms=Math.sqrt((double)sum/(end-start));
            if (rms>=40) levels[used++]=rms;
        }
        if (used==0) return 1;
        Arrays.sort(levels,0,used);
        double level=levels[(used-1)*9/10];
        return (float)Math.max(1,Math.min(8,3600/level));
    }

    static short scale(short sample,float gain) {
        if (gain<=1) return sample;
        float v=Math.abs((int)sample)*gain;
        // Smoothly limit peaks before narrowing to signed PCM16.
        if(v>24000) v=24000+(v-24000)/(1+(v-24000)/8000);
        return (short)(sample<0?-Math.round(v):Math.round(v));
    }
}
