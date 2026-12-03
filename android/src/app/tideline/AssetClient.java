package app.tideline;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** Serves assets on https://appassets.androidplatform.net/ and mirrors the CDN files the page asks for. */
class AssetClient extends WebViewClient {
    final MainActivity a; final Map<String, String> cdn = new HashMap<String, String>();
    AssetClient(MainActivity a) {
        this.a = a;
        cdn.put("https://cdnjs.cloudflare.com/ajax/libs/alpinejs/3.14.1/cdn.min.js", "www/vendor/alpine.min.js");
        cdn.put("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js", "www/vendor/leaflet.js");
        cdn.put("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css", "www/vendor/leaflet.css");
        cdn.put("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers.png", "www/vendor/images/layers.png");
        cdn.put("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/layers-2x.png", "www/vendor/images/layers-2x.png");
    }
    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html"; if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css"; if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2"; if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        return "application/octet-stream";
    }
    WebResourceResponse asset(String path) {
        try {
            InputStream in = a.getAssets().open(path);
            WebResourceResponse r = new WebResourceResponse(mime(path), "UTF-8", in);
            Map<String, String> h = new HashMap<String, String>(); h.put("Access-Control-Allow-Origin", "*"); h.put("Cache-Control", "no-cache");
            r.setResponseHeaders(h); return r;
        } catch (Exception e) { return null; }
    }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
        Uri u = req.getUrl(); String url = u.toString();
        if (MainActivity.HOST.equals(u.getHost())) { String p = u.getPath(); if (p == null) return null; return asset(p.startsWith("/") ? p.substring(1) : p); }
        if (url.startsWith("https://fonts.googleapis.com/css2")) return asset("www/vendor/fonts.css");
        String m = cdn.get(url); if (m != null) return asset(m);
        return null;
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
        Uri u = req.getUrl();
        if (MainActivity.HOST.equals(u.getHost())) return false;
        a.openExternal(u); return true;
    }
}
