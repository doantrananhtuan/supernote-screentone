package com.facebook.react.uimanager;

import java.util.ArrayList;
import java.util.List;

/** For the test: keeps the events that a view sends. */
public class ThemedReactContext {
    public final List<String> names=new ArrayList<>();
    public final List<Object> events=new ArrayList<>();
    public void emitDeviceEvent(String name,Object event) { names.add(name);events.add(event); }
}
