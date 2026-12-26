package com.ratta.supernote.pluginlib.api;

import com.facebook.react.bridge.*;
import com.ratta.supernote.plugincommon.response.PluginAPIResponse;
import com.ratta.supernote.pluginlib.callback.RequestHostCallback;
import com.ratta.supernote.pluginlib.core.PluginAppAPI;
import java.util.List;

/** For the test: Note, as far as ToneNote calls it. Questions end up in one method, edits in another. */
public abstract class HostCommonAPI {
    private static HostCommonAPI instance;
    public static HostCommonAPI getInstance() { return instance; }
    public static void init(HostCommonAPI host) { instance=host; }

    public abstract PluginAPIResponse answer(String question);
    public abstract PluginAPIResponse edit(PluginAppAPI app,List<Integer> gone,ReadableArray added,int page,int layer);

    public void getElements(PluginAppAPI app,int page,String file,RequestHostCallback done) {
        done.onResponse(answer("elements "+page+" "+file));
    }
    public void getElementNumList(PluginAppAPI app,String file,int page,RequestHostCallback done) {
        done.onResponse(answer("numbers "+page+" "+file));
    }
    public void saveCurrentNote(PluginAppAPI app,RequestHostCallback done) { done.onResponse(answer("save")); }
    public void generateNotePng(PluginAppAPI app,ReadableMap what,RequestHostCallback done) {
        done.onResponse(answer("picture "+what.getString("pngPath")));
    }
    public void insertPageElements(PluginAppAPI app,ReadableArray added,int page,Integer layer,RequestHostCallback done) {
        done.onResponse(edit(app,null,added,page,layer));
    }
    public void deletePageElements(PluginAppAPI app,List<Integer> gone,int page,int layer,RequestHostCallback done) {
        done.onResponse(edit(app,gone,null,page,layer));
    }
    public void batchUpdatePageElements(PluginAppAPI app,List<Integer> gone,ReadableArray added,int page,Integer layer,
            RequestHostCallback done) {
        done.onResponse(edit(app,gone,added,page,layer));
    }
}
