package com.ratta.supernote.pluginlib.modules;

import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.ratta.supernote.pluginlib.core.PluginAppAPI;

/**
 * Compile-time only. The SDK's own source of this class extends one that its Android build
 * generates. On the device the class of the plugin host is used, like all others of the SDK.
 */
public abstract class PluginModule extends ReactContextBaseJavaModule {
    public abstract PluginAppAPI getPluginApp();
}
