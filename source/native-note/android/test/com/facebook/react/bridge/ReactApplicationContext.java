package com.facebook.react.bridge;

import com.ratta.supernote.pluginlib.modules.PluginModule;

/** For the test: finds the only module that ToneNote asks for. */
public final class ReactApplicationContext {
    private final PluginModule module;
    public ReactApplicationContext(PluginModule module) { this.module=module; }
    public <T> T getNativeModule(Class<T> type) { return type.cast(module); }
}
