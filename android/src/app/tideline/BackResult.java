package app.tideline;

import android.webkit.ValueCallback;

/** Raw type on purpose: a generic bridge method gets a MethodParameters attribute the rebuilt D8 cannot read. */
@SuppressWarnings({"rawtypes", "unchecked"})
class BackResult implements ValueCallback {
    final MainActivity a; BackResult(MainActivity a) { this.a = a; }
    @Override public void onReceiveValue(Object r) { a.backResult(r == null ? null : r.toString()); }
}
