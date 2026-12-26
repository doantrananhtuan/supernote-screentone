package com.ratta.supernote.pluginlib.core;

import com.facebook.react.bridge.*;
import com.ratta.supernote.plugincommon.data.common.trail.Element;
import java.util.*;

/** For the test: the host's cache of strokes. Like the host's, it wipes a stroke on removal. */
public final class PluginAppAPI {
    public final Map<String,Element> cache=new LinkedHashMap<>();
    public final Map<String,List<Element>> files=new HashMap<>();
    public void addTrail(Element e) { cache.put(e.getUUID(),e); }
    public Element getTrail(String uuid) { return cache.get(uuid); }
    public void removeTrail(String uuid) {
        Element e=cache.remove(uuid);
        if(e!=null)e.recycle();
    }
    public List<Element> readElementFromFile(String path) {
        List<Element> all=files.get(path);
        for(Element e:all)addTrail(e);
        return all;
    }
    public WritableMap trail2Map(Element e) {
        WritableMap map=Arguments.createMap();
        map.putString("uuid",e.getUUID());
        map.putInt("thickness",e.getThickness());
        return map;
    }
}
