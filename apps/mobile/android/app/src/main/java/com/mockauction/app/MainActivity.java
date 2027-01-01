package com.mockauction.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** False when Android rebuilds the screen, so an old link is not opened a second time. */
    private boolean fresh = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        fresh = savedInstanceState == null;
        super.onCreate(savedInstanceState);
        fresh = true;
        bridge.getWebView().addJavascriptInterface(new Shell(), "AppShell");
        // The page decides what Back does: close a window, go one page back, or ask before leaving. Without this, Back would close the app from any page.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript("typeof appBack === 'function' ? (appBack(), 1) : 0", done -> {
                    if (!"1".equals(done)) finish(); // the page has not loaded, so there is nothing to ask
                });
            }
        });
    }

    /** What the page can ask of the app. Closing itself is all of it. */
    private class Shell {

        @JavascriptInterface
        public void quit() {
            runOnUiThread(() -> finishAndRemoveTask());
        }
    }

    /** Capacitor also calls this once while starting, so it covers a link that starts the app and one tapped while it is open. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (!fresh || bridge == null || intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        Uri link = intent.getData();
        if (link == null || !"https".equals(link.getScheme()) || !getString(R.string.link_host).equalsIgnoreCase(link.getHost())) return;
        String path = link.getEncodedPath(), query = link.getEncodedQuery();
        // The page and the file for installing or updating the app are the only ones that need the browser.
        if (path != null && path.matches("/(install|download)(/.*)?")) {
            try {
                startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER).setData(link));
            } catch (ActivityNotFoundException noBrowser) { /* the app is open instead */ }
            return;
        }
        // The home page's link brings an open app forward as it is, so it never interrupts an auction. Anything that is not a page opens the home page.
        boolean page = path != null && path.matches("/(room|watch|auctioneer)/[A-Za-z0-9]{6}/?|/new/(single|host)/?");
        if (!page) return;
        bridge.getWebView().loadUrl("https://localhost" + path + (query == null ? "" : "?" + query));
    }
}
