package com.neonxi.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.util.regex.Pattern;

/**
 * Friend invite links (https://neonfootball.com/index.html?davet=ID, social/neon-invite-link-v1.js) open the app instead of
 * the browser once the site's /.well-known/assetlinks.json names this app. The id is checked here and handed to the page.
 */
public class MainActivity extends BridgeActivity {

    private static final Pattern INVITE_ID = Pattern.compile("[A-Za-z0-9_-]{6,64}");
    private boolean started = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NeonAdsPlugin.class); // before super: the bridge is built there
        super.onCreate(savedInstanceState);
        // Back goes to the previous screen of the game, as in the browser (an online match asks first, match-forfeit-v1.js);
        // on the first screen the app goes to the background. Capacitor alone left the app from every screen.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView view = bridge == null ? null : bridge.getWebView();
                if (view != null && view.canGoBack()) view.goBack();
                else moveTaskToBack(true);
            }
        });
    }

    // Capacitor calls this once at start-up (with the launch intent) and again when a link is opened while the app runs.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        boolean running = started;
        started = true;
        String invite = inviteId(intent);
        if (invite == null || bridge == null) return;
        intent.setData(null); // a recreated activity must not send the same invite again
        WebView view = bridge.getWebView();
        if (running) {
            // never reload a running game: keep the id and let the menu pick it up
            String js = "try{sessionStorage.setItem('nxPendingInvite','" + invite + "');window.dispatchEvent(new Event('nx-invite'))}catch(e){}";
            view.post(() -> view.evaluateJavascript(js, null));
        } else {
            String url = bridge.getLocalUrl() + "/index.html?davet=" + invite;
            view.post(() -> view.loadUrl(url));
        }
    }

    private static String inviteId(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link == null || !link.isHierarchical() || !"https".equals(link.getScheme()) || !"neonfootball.com".equals(link.getHost())) return null;
        String id = link.getQueryParameter("davet");
        return id != null && INVITE_ID.matcher(id).matches() ? id : null;
    }
}
