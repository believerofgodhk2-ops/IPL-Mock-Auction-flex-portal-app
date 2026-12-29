package com.mockauction.app;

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
        if (path == null || !path.matches("/(room|watch|auctioneer)/[A-Za-z0-9]{6}/?")) return;
        bridge.getWebView().loadUrl("https://localhost" + path + (query == null ? "" : "?" + query));
    }
}
