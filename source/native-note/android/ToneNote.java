package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import com.facebook.react.bridge.*;
import com.ratta.supernote.plugincommon.data.common.trail.*;
import com.ratta.supernote.plugincommon.response.*;
import com.ratta.supernote.pluginlib.api.HostCommonAPI;
import com.ratta.supernote.pluginlib.callback.RequestHostCallback;
import com.ratta.supernote.pluginlib.core.PluginAppAPI;
import com.ratta.supernote.pluginlib.modules.PluginModule;
import java.util.*;
import java.util.function.Function;

/**
 * What the SDK does for one stroke at a time, on whole lists of them. See ToneStrokes.
 *
 * The host keeps the points of a stroke in a cache of the plugin and hands JavaScript a map of
 * the rest, with the key to look them up. This class works with the same cache and maps, so
 * that Note gets the same strokes from it. It has to empty the cache again, as recycleElement does.
 */
final class ToneNote {
    private static final short EVEN=2048;
    private final PluginAppAPI app;
    private final HostCommonAPI note;
    ToneNote(ReactApplicationContext context) {
        app=context.getNativeModule(PluginModule.class).getPluginApp();
        note=HostCommonAPI.getInstance();
        if(app==null || note==null)throw new IllegalStateException("Note is not connected");
    }

    /** The tags that begin with the prefix, and for each stroke its numbers, looks and points. */
    void read(String file,int page,String prefix,Promise promise) {
        note.getElements(app,page,file,then(promise,response->strokes(response,prefix)));
    }
    private WritableMap strokes(PluginAPIResponse response,String prefix) {
        WritableMap reply=reply(response);
        if(!response.isSuccess())return reply;
        WritableArray tags=Arguments.createArray(),marks=Arguments.createArray();
        // An empty page has no file.
        String path=response.getResult(String.class);
        List<Element> all=path==null || path.isEmpty()?null:app.readElementFromFile(path);
        if(all==null)all=Collections.emptyList();
        List<String> cached=new ArrayList<>();
        for(Element e:all)cached.add(e.getUUID());
        try {
            for(Element e:all) {
                String tag=e.getUserData();
                if(tag==null || !tag.startsWith(prefix))continue;
                Stroke stroke=e.getStroke();
                int[] points=stroke==null || stroke.getPoints()==null?new int[0]:stroke.getPoints();
                if(points.length>0 && e.getPointCoordType()!=Element.POINT_COORD_ANDROID)
                    throw new IllegalStateException("Positions are not in page pixels");
                tags.pushString(tag);
                marks.pushInt(e.getTrailNumInPage());
                marks.pushInt(e.getLayerNum());
                marks.pushInt(e.getType());
                marks.pushInt(stroke==null?0:stroke.getPenType());
                marks.pushInt(stroke==null?0:stroke.getPenColor());
                marks.pushInt(points.length/2);
                for(int n:points)marks.pushInt(n);
            }
        } finally { forget(cached); }
        WritableMap result=Arguments.createMap();
        result.putArray("tags",tags);
        result.putArray("marks",marks);
        reply.putMap("result",result);
        return reply;
    }

    /**
     * Erase the strokes with these numbers, then add one for each tag. Marks hold thickness, pen
     * type, pen colour, point count and the points. A negative count means that pressures follow.
     */
    void write(int page,int layer,ReadableArray remove,ReadableArray tags,ReadableArray marks,Promise promise) {
        List<Integer> gone=new ArrayList<>();
        for(int i=0;i<remove.size();i++)gone.add(remove.getInt(i));
        List<String> cached=new ArrayList<>();
        RequestHostCallback done=then(promise,response->{
            forget(cached);
            return reply(response);
        });
        boolean asked=false;
        try {
            WritableArray strokes=Arguments.createArray();
            for(int i=0,at=0;i<tags.size();i++) {
                Element e=new Element();
                e.setUUID(UUID.randomUUID().toString());
                e.setType(Element.TRAIL_TYPE_STROKE);
                e.setTrailNumInPage(1);
                e.setPageNum(page);
                e.setLayerNum(layer);
                e.setThickness(marks.getInt(at++));
                Stroke stroke=new Stroke();
                stroke.setPenType(marks.getInt(at++));
                stroke.setPenColor(marks.getInt(at++));
                int count=marks.getInt(at++);
                boolean uneven=count<0;
                count=Math.abs(count);
                int[] points=new int[2*count];
                for(int k=0;k<points.length;k++)points[k]=marks.getInt(at++);
                short[] pressures=new short[count];
                for(int k=0;k<count;k++)pressures[k]=uneven?(short)marks.getInt(at++):EVEN;
                boolean[] drawn=new boolean[count];
                Arrays.fill(drawn,true);
                stroke.setPoints(points);
                stroke.setPressures(pressures);
                stroke.setFlagDraw(drawn);
                e.setStroke(stroke);
                app.addTrail(e);
                cached.add(e.getUUID());
                // The host stores the tag under our plugin ID, but only takes it from the map.
                WritableMap map=app.trail2Map(e);
                map.putString("userData",tags.getString(i));
                strokes.pushMap(map);
            }
            if(gone.isEmpty())note.insertPageElements(app,strokes,page,(Integer)layer,done);
            else if(cached.isEmpty())note.deletePageElements(app,gone,page,layer,done);
            else note.batchUpdatePageElements(app,gone,strokes,page,(Integer)layer,done);
            asked=true;
        } finally { if(!asked)forget(cached); }
    }
    /**
     * The host wipes a stroke when it leaves the cache, so do this last. It looks for the stroke
     * in a list that starts with the newest, so begin with that one.
     */
    private void forget(List<String> cached) {
        for(int i=cached.size();i-->0;)app.removeTrail(cached.get(i));
    }

    /** The number of every element on the page, whoever drew it. */
    void numbers(String file,int page,Promise promise) {
        note.getElementNumList(app,file,page,then(promise,response->{
            WritableMap reply=reply(response);
            if(!response.isSuccess())return reply;
            WritableArray all=Arguments.createArray();
            for(Object number:(List<?>)response.getResult())all.pushInt((Integer)number);
            reply.putArray("result",all);
            return reply;
        }));
    }
    void save(Promise promise) { note.saveCurrentNote(app,then(promise,ToneNote::reply)); }
    void picture(ReadableMap what,Promise promise) { note.generateNotePng(app,what,then(promise,ToneNote::reply)); }

    /** Note answers on a thread of the system. Trouble with the answer must not be lost there. */
    private static RequestHostCallback then(Promise promise,Function<PluginAPIResponse,WritableMap> reply) {
        return response->{
            try { promise.resolve(reply.apply(response)); }
            catch(Exception|LinkageError e) { promise.reject("strokes",e); }
        };
    }
    /** The same shape as a reply of the SDK. The caller adds a result that is more than yes or no. */
    private static WritableMap reply(PluginAPIResponse response) {
        WritableMap reply=Arguments.createMap();
        reply.putBoolean("success",response.isSuccess());
        if(response.isSuccess() && response.getResult() instanceof Boolean)
            reply.putBoolean("result",(Boolean)response.getResult());
        PluginAPIResponseError error=response.getError();
        if(!response.isSuccess() && error!=null) {
            WritableMap map=Arguments.createMap();
            map.putInt("code",error.getCode());
            map.putString("message",error.getMessage());
            reply.putMap("error",map);
        }
        return reply;
    }
}
