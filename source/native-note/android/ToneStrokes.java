package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.os.*;
import android.system.*;
import com.facebook.react.bridge.*;

/**
 * Hands Note any number of strokes in one call, and reads them the same way. The SDK's own
 * JavaScript needs four or five calls for every stroke.
 *
 * Note holds the caller up until it has answered, for seconds on a full page. The SDK is called
 * on the thread that also takes React's changes to the screen, so its slow calls are here too,
 * on a thread of their own.
 *
 * A reply has the shape of the SDK's. A rejection means that this shortcut does not work here.
 * The SDK can do the job then, after a look at the page. Note's types stay in ToneNote, since
 * this class has to load on a host that lacks one of them.
 */
public final class ToneStrokes extends ReactContextBaseJavaModule {
    private interface Call { void on(ToneNote note); }
    private final HandlerThread thread=new HandlerThread("ToneStrokes");
    private final Handler worker;
    ToneStrokes(ReactApplicationContext context) {
        super(context);
        thread.start();
        worker=new Handler(thread.getLooper());
    }
    @Override public String getName() { return "ToneCStrokes"; }
    @Override public void invalidate() { thread.quitSafely(); }
    private void ask(Promise promise,Call call) {
        worker.post(()->{
            try { call.on(new ToneNote(getReactApplicationContext())); }
            catch(Exception|LinkageError e) { promise.reject("strokes",e); }
        });
    }

    /** Tells one saved version of a file from any other. Null when the file is out of reach. */
    @ReactMethod public void stamp(String file,Promise promise) {
        try {
            StructStat now=Os.stat(file);
            promise.resolve(now.st_ino+"/"+now.st_size+"/"+now.st_mtim.tv_sec+"."+now.st_mtim.tv_nsec+
                "/"+now.st_ctim.tv_sec+"."+now.st_ctim.tv_nsec);
        } catch(ErrnoException e) { promise.resolve(null); }
    }
    @ReactMethod public void read(String file,int page,String prefix,Promise promise) {
        ask(promise,note->note.read(file,page,prefix,promise));
    }
    @ReactMethod public void write(int page,int layer,ReadableArray remove,ReadableArray tags,ReadableArray marks,
            Promise promise) {
        ask(promise,note->note.write(page,layer,remove,tags,marks,promise));
    }
    @ReactMethod public void numbers(String file,int page,Promise promise) {
        ask(promise,note->note.numbers(file,page,promise));
    }
    @ReactMethod public void save(Promise promise) { ask(promise,note->note.save(promise)); }
    @ReactMethod public void picture(ReadableMap what,Promise promise) {
        ask(promise,note->note.picture(what,promise));
    }
}
