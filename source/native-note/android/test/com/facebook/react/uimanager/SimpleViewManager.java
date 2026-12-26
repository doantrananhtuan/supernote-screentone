package com.facebook.react.uimanager;

import android.view.View;

/** For the test: makes views, without React behind them. */
public abstract class SimpleViewManager<T extends View> {
    public abstract String getName();
    protected abstract T createViewInstance(ThemedReactContext context);
    public T make(ThemedReactContext context) { return createViewInstance(context); }
}
