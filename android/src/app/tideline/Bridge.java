package app.tideline;

import android.webkit.JavascriptInterface;

class Bridge {
    final MainActivity a; Bridge(MainActivity a) { this.a = a; }
    @JavascriptInterface public void share(String name, String text) { a.runOnUiThread(new ShareTask(a, name, text)); }
    @JavascriptInterface public String version() { return "1.0"; }
}
