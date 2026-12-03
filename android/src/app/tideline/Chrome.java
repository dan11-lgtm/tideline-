package app.tideline;

import android.net.Uri;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

class Chrome extends WebChromeClient {
    final MainActivity a; Chrome(MainActivity a) { this.a = a; }
    @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) { a.askLocation(origin, cb); }
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { return a.pickFile(cb, p); }
}
