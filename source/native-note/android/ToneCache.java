package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import android.content.SharedPreferences;
import com.facebook.react.bridge.*;
import java.io.File;
import java.io.IOException;
import java.util.UUID;

/** Temporary page backgrounds are private to the plugin. Note stores only strokes. */
public final class ToneCache extends ReactContextBaseJavaModule {
    private File folder;
    private final SharedPreferences prefs;
    ToneCache(ReactApplicationContext context) {
        super(context);
        prefs=context.getSharedPreferences("tn24native2026c1.settings",0);
    }
    @Override public String getName() { return "ToneCFiles"; }
    @ReactMethod public void settings(Promise promise) {
        WritableMap options=Arguments.createMap();
        options.putString("mode",prefs.getString("mode","fill"));
        options.putInt("percent",prefs.getInt("percent",35));
        options.putDouble("spacing",prefs.getInt("microns",2000)/1000.0);
        options.putString("pattern",prefs.getString("pattern","dot"));
        options.putInt("mm",prefs.getInt("mm",5));
        options.putInt("ink",prefs.getInt("ink",0));
        options.putBoolean("hand",prefs.getBoolean("hand",false));
        options.putBoolean("fade",prefs.getBoolean("fade",false));
        options.putInt("fadeMode",prefs.getInt("fadeMode",0));
        options.putInt("fadeDir",prefs.getInt("fadeDir",2));
        options.putInt("lineDir",prefs.getInt("lineDir",3));
        options.putString("tones",prefs.getString("tones",""));
        options.putInt("tone",prefs.getInt("tone",0));
        promise.resolve(options);
    }
    /** The choices, and the tones of the toolbar as JSON with the place of the one that is on. */
    @ReactMethod public void remember(String mode,int percent,double spacing,int mm,String pattern,
            int ink,boolean hand,int fadeDir,int lineDir,boolean fade,int fadeMode,String tones,int tone) {
        prefs.edit().putBoolean("fade",fade).putInt("fadeMode",fadeMode).putInt("ink",ink).putBoolean("hand",hand)
            .putInt("fadeDir",fadeDir).putInt("lineDir",lineDir).putString("tones",tones).putInt("tone",tone)
            .putString("mode",mode).putInt("percent",percent)
            .putInt("microns",(int)Math.round(spacing*1000)).putInt("mm",mm).putString("pattern",pattern).apply();
    }
    private boolean owned(File file) throws IOException {
        return folder!=null && folder.equals(file.getCanonicalFile().getParentFile())
            && file.getName().matches("selection-[a-f0-9-]{36}\\.png");
    }
    @ReactMethod public void openFolder(String pluginDir,Promise promise) {
        try {
            File base=new File(pluginDir).getCanonicalFile();
            if(!new File(base,"tone-icon.png").isFile())throw new IOException("Tone C is missing");
            File dir=new File(base,"selection-preview").getCanonicalFile();
            if(!base.equals(dir.getParentFile()) || (!dir.isDirectory() && !dir.mkdirs()))
                throw new IOException("Cannot create preview folder");
            folder=dir;
            File[] previous=folder.listFiles();
            if(previous!=null)for(File f:previous)if(owned(f))f.delete();
            promise.resolve(true);
        } catch(Exception e) {promise.reject("folder",e);}
    }
    @ReactMethod public void previewPath(Promise promise) {
        if(folder==null) {promise.reject("preview","Preview folder not found");return;}
        promise.resolve(new File(folder,"selection-"+UUID.randomUUID()+".png").getAbsolutePath());
    }
    /** Keep the page without its tone ready, given its picture and the marks in there. */
    @ReactMethod public void paper(String path,ReadableArray marks,Promise promise) {
        float[] tone=TonePicture.floats(marks);
        new Thread(()->{
            try {
                TonePaper.open(path,tone);
                promise.resolve(true);
            } catch(Exception | OutOfMemoryError e) {promise.reject("paper",e);}
        },"ToneCPaper").start();
    }
    /** Draws samples before the options ask for them. */
    @ReactMethod public void samples(ReadableArray looks) {
        Thread thread=new Thread(()->{
            try { for(int i=0;i<looks.size();i++)ToneDots.sample(looks.getMap(i)); }
            catch(OutOfMemoryError e) { /* The options draw the rest. */ }
        },"ToneCSamples");
        // The page comes first.
        thread.setPriority(Thread.NORM_PRIORITY-1);
        thread.start();
    }
    @ReactMethod public void releasePreview(String path,Promise promise) {
        TonePaper.close(path);
        try {
            File file=new File(path);
            promise.resolve(owned(file) && (!file.exists() || file.delete()));
        } catch(Exception e) {promise.reject("release",e);}
    }
}
