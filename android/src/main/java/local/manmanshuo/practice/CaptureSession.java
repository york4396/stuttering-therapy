package local.manmanshuo.practice;

/** One microphone, with independent lifetimes for live monitoring and a bounded recording. */
final class CaptureSession {
    static final class Request {
        final int id, slot;
        int epoch; // Assigned before handing this recording to the microphone worker.
        volatile int delay;
        volatile boolean stopping;
        Request(int id, int slot, int delay) {
            this.id=id;
            this.slot=slot;
            this.delay=delay;
        }
        boolean live() { return slot<0; }
    }

    volatile Request recording, monitor;
    private boolean closed;

    synchronized boolean add(Request request) {
        if (closed) return false;
        if (request.live()) {
            if (monitor!=null) return false;
            monitor=request;
        } else {
            if (recording!=null) return false;
            recording=request;
        }
        return true;
    }
    synchronized void stop(int id) {
        if (monitor!=null && monitor.id==id) monitor=null;
        if (recording!=null && recording.id==id) recording.stopping=true;
    }
    synchronized void stopRecording() {
        if (recording!=null) recording.stopping=true;
    }
    synchronized void finish(Request request) {
        if (request==recording) recording=null;
        if (request==monitor) monitor=null;
    }
    synchronized boolean active() {
        return !closed && (monitor!=null || (recording!=null && !recording.stopping));
    }
    synchronized boolean retireIfEmpty() {
        if (monitor==null && recording==null) closed=true;
        return closed;
    }
    synchronized void close() { closed=true; }
    synchronized boolean closed() { return closed; }
}
