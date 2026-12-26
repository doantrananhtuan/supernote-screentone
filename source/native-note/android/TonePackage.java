package net.screentone.selection; // Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.util.Arrays;
import java.util.List;

public final class TonePackage implements ReactPackage {
    @Override public List<NativeModule> createNativeModules(ReactApplicationContext context) {
        return Arrays.<NativeModule>asList(new ToneCache(context),new ToneStrokes(context));
    }
    @Override public List<ViewManager> createViewManagers(ReactApplicationContext context) {
        return Arrays.<ViewManager>asList(new ToneInput(),new ToneDots());
    }
}
