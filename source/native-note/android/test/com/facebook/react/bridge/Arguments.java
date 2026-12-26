package com.facebook.react.bridge;

/** For the test: lists and maps that need no native library. */
public final class Arguments {
    public static WritableArray createArray() { return new JavaOnlyArray(); }
    public static WritableMap createMap() { return new JavaOnlyMap(); }
}
