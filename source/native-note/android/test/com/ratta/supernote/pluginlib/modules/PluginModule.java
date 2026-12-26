package com.ratta.supernote.pluginlib.modules;

import com.ratta.supernote.pluginlib.core.PluginAppAPI;

/** For the test: hands out the host's cache. */
public final class PluginModule {
    private final PluginAppAPI app;
    public PluginModule(PluginAppAPI app) { this.app=app; }
    public PluginAppAPI getPluginApp() { return app; }
}
