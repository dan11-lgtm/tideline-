package app.tideline;

class ShareTask implements Runnable {
    final MainActivity a; final String n, t; ShareTask(MainActivity a, String n, String t) { this.a = a; this.n = n; this.t = t; }
    @Override public void run() { a.shareText(n, t); }
}
