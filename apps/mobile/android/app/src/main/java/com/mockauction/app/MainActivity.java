package com.mockauction.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** False when Android rebuilds the screen, so an old link is not opened a second time. */
    private boolean fresh = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        fresh = savedInstanceState == null;
        super.onCreate(savedInstanceState);
        fresh = true;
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
