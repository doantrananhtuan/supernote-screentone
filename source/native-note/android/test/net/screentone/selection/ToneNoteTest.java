package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import com.facebook.react.bridge.*;
import com.ratta.supernote.plugincommon.data.common.trail.*;
import com.ratta.supernote.plugincommon.response.*;
import com.ratta.supernote.pluginlib.api.HostCommonAPI;
import com.ratta.supernote.pluginlib.core.PluginAppAPI;
import com.ratta.supernote.pluginlib.modules.PluginModule;
import java.lang.reflect.Proxy;
import java.util.*;
import java.util.function.Consumer;

/** Runs ToneNote against a stand-in for the plugin host. Started by java.test.cjs. */
final class ToneNoteTest {
    private static final PluginAppAPI app=new PluginAppAPI();
    private static final List<String> seen=new ArrayList<>();
    private static PluginAPIResponse answer;
    private static boolean broken;

    private static final class Host extends HostCommonAPI {
        @Override public PluginAPIResponse answer(String question) {
            seen.add(question);
            return answer;
        }
        /** Notes what arrives, with the points that the host would look up in the cache. */
        @Override public PluginAPIResponse edit(PluginAppAPI app,List<Integer> gone,ReadableArray added,int page,int layer) {
            StringBuilder s=new StringBuilder("page "+page+" layer "+layer+" gone "+gone);
            for(int i=0;added!=null && i<added.size();i++) {
                ReadableMap map=added.getMap(i);
                Element e=app.getTrail(map.getString("uuid"));
                Stroke stroke=e.getStroke();
                s.append(" + ").append(map.getString("userData")).append(' ').append(e.getType()).append(' ')
                    .append(e.getPageNum()).append('/').append(e.getLayerNum()).append(' ')
                    .append(e.getThickness()).append(' ').append(stroke.getPenType()).append(' ')
                    .append(stroke.getPenColor()).append(' ').append(Arrays.toString(stroke.getPoints())).append(' ')
                    .append(Arrays.toString(stroke.getPressures())).append(' ')
                    .append(Arrays.toString(stroke.getFlagDraw()));
            }
            seen.add(s.toString());
            if(broken)throw new IllegalStateException("no such call");
            return answer;
        }
    }

    public static void main(String[] args) {
        HostCommonAPI.init(new Host());

        // A page with ink of the user, a dot, a line, and a stroke of another plugin.
        app.files.put("page",Arrays.asList(stroke(null,1,9,9),stroke("toneC/1/a",2,42,909,43,909),
            stroke("toneC/1/b",7,1,2,3,4,5,6),stroke("other",8,5,5)));
        answer=response("page");
        check(read(),"{result={marks=[2, 3, 0, 10, 157, 2, 42, 909, 43, 909, "+
            "7, 3, 0, 10, 157, 3, 1, 2, 3, 4, 5, 6], tags=[toneC/1/a, toneC/1/b]}, success=true}");
        check(seen.toString(),"[elements 4 a.note]");
        answer=response("");
        check(read(),"{result={marks=[], tags=[]}, success=true}");
        answer=new PluginAPIResponse();
        answer.setSuccess(false);
        answer.setError(new PluginAPIResponseError(105,"busy"));
        check(read(),"{error={code=105, message=busy}, success=false}");

        // Points in the units of the pen would land elsewhere.
        Element raw=stroke("toneC/1/c",3,1,1);
        raw.setPointCoordType(Element.POINT_COORD_EMR);
        app.files.put("raw",Arrays.asList(raw));
        answer=response("raw");
        check(read(),"rejected strokes java.lang.IllegalStateException");

        // A dot, then a stroke with pressures of its own.
        seen.clear();
        answer=response(true);
        JavaOnlyArray tags=JavaOnlyArray.of("t1","t2"),marks=JavaOnlyArray.of(300,10,157,2,1,2,3,4, 200,16,254,-2,5,6,7,8,900,1000);
        String dots=" + t1 0 4/3 300 10 157 [1, 2, 3, 4] [2048, 2048] [true, true]"+
            " + t2 0 4/3 200 16 254 [5, 6, 7, 8] [900, 1000] [true, true]";
        check(write(new JavaOnlyArray(),tags,marks),"{result=true, success=true}");
        check(write(JavaOnlyArray.of(5,6),tags,marks),"{result=true, success=true}");
        check(write(JavaOnlyArray.of(5,6),new JavaOnlyArray(),new JavaOnlyArray()),"{result=true, success=true}");
        check(seen.toString(),"[page 4 layer 3 gone null"+dots+", page 4 layer 3 gone [5, 6]"+dots+", page 4 layer 3 gone [5, 6]]");
        // The host reports a wrong layer this way.
        answer=response(false);
        check(write(JavaOnlyArray.of(5),new JavaOnlyArray(),new JavaOnlyArray()),"{result=false, success=true}");
        broken=true;
        check(write(new JavaOnlyArray(),tags,marks),"thrown java.lang.IllegalStateException");

        // The calls that only pass on.
        seen.clear();
        answer=response(true);
        check(ask(promise->note().save(promise)),"{result=true, success=true}");
        check(ask(promise->note().picture(JavaOnlyMap.of("pngPath","a.png"),promise)),"{result=true, success=true}");
        answer=response(Arrays.asList(7,2,9));
        check(ask(promise->note().numbers("a.note",4,promise)),"{result=[7, 2, 9], success=true}");
        answer=new PluginAPIResponse();
        answer.setSuccess(false);
        check(ask(promise->note().numbers("a.note",4,promise)),"{success=false}");
        check(seen.toString(),"[save, picture a.png, numbers 4 a.note, numbers 4 a.note]");
        System.out.println("ok");
    }

    private static Element stroke(String tag,int number,int... points) {
        Element e=new Element();
        e.setUUID(UUID.randomUUID().toString());
        e.setUserData(tag);
        e.setTrailNumInPage(number);
        e.setLayerNum(3);
        e.setPointCoordType(Element.POINT_COORD_ANDROID);
        Stroke stroke=new Stroke();
        stroke.setPenType(10);
        stroke.setPenColor(157);
        stroke.setPoints(points);
        e.setStroke(stroke);
        return e;
    }
    private static PluginAPIResponse response(Object result) {
        PluginAPIResponse response=new PluginAPIResponse();
        response.setSuccess(true);
        response.setResult(result);
        return response;
    }
    private static ToneNote note() { return new ToneNote(new ReactApplicationContext(new PluginModule(app))); }
    private static String read() { return ask(promise->note().read("a.note",4,"toneC/1/",promise)); }
    private static String write(ReadableArray remove,ReadableArray tags,ReadableArray marks) {
        return ask(promise->note().write(4,3,remove,tags,marks,promise));
    }
    /** What becomes of the promise. Whatever happens, nothing may stay behind in the cache. */
    private static String ask(Consumer<Promise> call) {
        String[] out={null};
        try { call.accept(promise(out)); }
        catch(IllegalStateException e) { out[0]="thrown "+e.getClass().getName(); }
        if(!app.cache.isEmpty())throw new AssertionError("left in the cache: "+app.cache.size());
        return out[0];
    }
    private static Promise promise(String[] out) {
        return (Promise)Proxy.newProxyInstance(Promise.class.getClassLoader(),new Class<?>[]{Promise.class},(p,method,args)->{
            if(out[0]!=null)throw new AssertionError("settled twice");
            out[0]=method.getName().equals("resolve")?show(args[0])
                :"rejected "+args[0]+" "+args[1].getClass().getName();
            return null;
        });
    }
    /** Maps in the order of their keys, and 2 for 2.0, since JavaScript has one kind of number. */
    private static String show(Object value) {
        if(value instanceof ReadableMap)value=((ReadableMap)value).toHashMap();
        if(!(value instanceof Map))return value.toString().replace(".0","");
        StringJoiner all=new StringJoiner(", ","{","}");
        new TreeMap<Object,Object>((Map<?,?>)value).forEach((key,v)->all.add(key+"="+show(v)));
        return all.toString();
    }
    private static void check(String actual,String expected) {
        if(!actual.equals(expected))throw new AssertionError("\nexpected "+expected+"\nactual   "+actual);
    }
}
