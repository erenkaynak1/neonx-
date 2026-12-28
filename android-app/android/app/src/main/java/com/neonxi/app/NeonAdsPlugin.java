package com.neonxi.app;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import android.view.*;
import android.widget.FrameLayout;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.*;
import com.google.android.gms.ads.interstitial.*;
import com.google.android.gms.ads.rewarded.*;
import com.google.android.ump.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name="NeonAds")
public class NeonAdsPlugin extends Plugin {
    private static final String LIVE = "ca-app-pub-9122955016876770/";
    private static final String TEST = "ca-app-pub-3940256099942544/";
    private static final long TTL = 50 * 60 * 1000L;
    private ConsentInformation consent;
    private boolean started, ready, busy, dead, debug, loadingI, loadingR;
    private int generation;
    private long loadedI, loadedR, triedI, triedR;
    private InterstitialAd interstitial;
    private RewardedAd rewarded;
    private AdView banner;
    private View game;
    private int oldMargin;
    private boolean requestedBanner, wantI, wantR;
    private void ui(Runnable action) { getActivity().runOnUiThread(action); }
    private boolean active() {
        Activity a = getActivity();
        return !dead && a != null && !a.isFinishing() && !a.isDestroyed()
            && getBridge().getWebView().getUrl() != null
            && getBridge().getWebView().getUrl().startsWith("https://localhost/");
    }
    private boolean allowed() { return active() && ready && consent != null && consent.canRequestAds(); }
    private void answer(PluginCall c, boolean ok) {
        JSObject result = new JSObject();
        result.put("ok", ok);
        result.put("privacy", consent != null && consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED);
        c.resolve(result);
    }

    // Read data only. No remote scripts, unit IDs or arbitrary endpoints.
    @PluginMethod public void policy(PluginCall call) {
        new Thread(() -> {
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection)new URL("https://neonfootball.com/neon-ads-v1.json").openConnection();
                con.setInstanceFollowRedirects(false);
                con.setConnectTimeout(3000); con.setReadTimeout(3000);
                con.setUseCaches(false);
                if (con.getResponseCode()!=200) throw new IOException();
                try (InputStream in = con.getInputStream()) {
                    byte[] data = new byte[4096];
                    int n = 0, k;
                    while (n < data.length && (k=in.read(data,n,data.length-n))>0) n+=k;
                    if (n==data.length) throw new IOException();
                    call.resolve(new JSObject(new String(data,0,n,StandardCharsets.UTF_8)));
                }
            } catch (Exception e) { call.resolve(new JSObject()); }
            finally { if (con!=null) con.disconnect(); }
        }).start();
    }

    @PluginMethod public void start(PluginCall call) {
        ui(() -> {
            if (!active() || started) { answer(call,allowed()); return; }
            started=true;
            debug=(getActivity().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0;
            consent=UserMessagingPlatform.getConsentInformation(getActivity());
            consent.requestConsentInfoUpdate(getActivity(),new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (!active()) { answer(call,false); return; }
                    UserMessagingPlatform.loadAndShowConsentFormIfRequired(getActivity(), err -> init(call));
                }, err -> init(call));
        });
    }
    private void init(PluginCall c) {
        if (!active() || !consent.canRequestAds()) { answer(c,false); return; }
        if (ready) { warm(); answer(c,true); return; }
        MobileAds.initialize(getActivity().getApplicationContext(), status -> ui(() -> {
            ready=true; warm(); answer(c,allowed());
        }));
    }
    @PluginMethod public void privacy(PluginCall call) {
        ui(() -> {
            if (!active() || busy || consent==null) { answer(call,false); return; }
            busy=true;
            UserMessagingPlatform.showPrivacyOptionsForm(getActivity(), error -> {
                busy=false; generation++; interstitial=null; rewarded=null;
                loadingI=loadingR=false; triedI=triedR=0; removeBanner(); init(call);
            });
        });
    }
    @PluginMethod public void prepare(PluginCall call) {
        ui(() -> {
            wantI=call.getBoolean("interstitial",false);
            wantR=call.getBoolean("rewarded",false);
            warm(); answer(call,allowed());
        });
    }
    private void warm() {
        if (!allowed() || busy) return;
        long now=SystemClock.elapsedRealtime();
        int ticket=generation;
        if (now-loadedI>TTL) interstitial=null;
        if (now-loadedR>TTL) rewarded=null;
        if (wantI && interstitial==null && !loadingI && (triedI==0 || now-triedI>30000)) {
            loadingI=true; triedI=now;
            InterstitialAd.load(getActivity(), debug ? TEST+"1033173712" : LIVE+"8319838405",
                new AdRequest.Builder().build(),new InterstitialAdLoadCallback() {
                    @Override public void onAdLoaded(InterstitialAd ad) {
                        if (ticket!=generation) return;
                        loadingI=false; triedI=0;
                        if (allowed()) { interstitial=ad; loadedI=SystemClock.elapsedRealtime(); }
                    }
                    @Override public void onAdFailedToLoad(LoadAdError error) { if(ticket==generation) loadingI=false; }
                });
        }
        if (wantR && rewarded==null && !loadingR && (triedR==0 || now-triedR>30000)) {
            loadingR=true; triedR=now;
            RewardedAd.load(getActivity(), debug ? TEST+"5224354917" : LIVE+"5659528810",
                new AdRequest.Builder().build(),new RewardedAdLoadCallback() {
                    @Override public void onAdLoaded(RewardedAd ad) {
                        if (ticket!=generation) return;
                        loadingR=false; triedR=0;
                        if (allowed()) { rewarded=ad; loadedR=SystemClock.elapsedRealtime(); }
                    }
                    @Override public void onAdFailedToLoad(LoadAdError error) { if(ticket==generation) loadingR=false; }
                });
        }
        if(requestedBanner && banner==null) addBanner();
    }
    @PluginMethod public void show(PluginCall call) {
        ui(() -> {
            if (!allowed() || busy || !getActivity().hasWindowFocus()) { answer(call,false); return; }
            boolean reward=call.getBoolean("reward",false);
            long now=SystemClock.elapsedRealtime();
            if (reward ? !wantR || rewarded==null || now-loadedR>TTL
                       : !wantI || interstitial==null || now-loadedI>TTL) {
                warm(); answer(call,false); return;
            }
            busy=true;
            boolean[] earned={false};
            FullScreenContentCallback cb=new FullScreenContentCallback() {
                private boolean complete;
                private void finish(boolean ok) {
                    if(complete) return;
                    complete=true; busy=false; answer(call,ok); warm();
                }
                @Override public void onAdDismissedFullScreenContent() { finish(!reward || earned[0]); }
                @Override public void onAdFailedToShowFullScreenContent(AdError error) { finish(false); }
            };
            try {
                if (reward) {
                    RewardedAd ad=rewarded; rewarded=null;
                    ad.setFullScreenContentCallback(cb); ad.show(getActivity(),item -> earned[0]=true);
                } else {
                    InterstitialAd ad=interstitial; interstitial=null;
                    ad.setFullScreenContentCallback(cb); ad.show(getActivity());
                }
            } catch(RuntimeException ex) { busy=false; answer(call,false); }
        });
    }

    @PluginMethod public void banner(PluginCall call) {
        ui(() -> {
            requestedBanner=call.getBoolean("visible",false);
            removeBanner();
            if (requestedBanner && allowed()) addBanner();
            answer(call,banner!=null);
        });
    }
    private int dp(int value) {
        return Math.round(value*getActivity().getResources().getDisplayMetrics().density);
    }
    private void addBanner() {
        if (!getBridge().getWebView().getUrl().startsWith("https://localhost/draft-xi/mac.html")) return;
        FrameLayout root=getActivity().findViewById(android.R.id.content);
        WindowInsets insets=root.getRootWindowInsets();
        int bottom=insets==null ? 0 : insets.getSystemWindowInsetBottom();
        int side=insets==null ? 0 : Math.max(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetRight());
        if (root.getWidth()-2*side<dp(320) || root.getHeight()-bottom<dp(410) || root.getChildCount()!=1) return;
        game=root.getChildAt(0);
        FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)game.getLayoutParams();
        oldMargin=p.bottomMargin;
        // Reserve space before requesting an ad. Keep controls outside the ad and its separator.
        p.bottomMargin=oldMargin+bottom+dp(68); game.setLayoutParams(p);
        AdView view=new AdView(getActivity());
        banner=view;
        view.setAdSize(AdSize.BANNER);
        view.setAdUnitId(debug ? TEST+"6300978111" : LIVE+"8730901940");
        FrameLayout.LayoutParams slot=new FrameLayout.LayoutParams(dp(320),dp(50),Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
        slot.bottomMargin=bottom;
        root.addView(view,slot);
        view.setAdListener(new AdListener() {
            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (banner==view) { requestedBanner=false; removeBanner(); }
            }
        });
        view.loadAd(new AdRequest.Builder().build());
    }
    private void removeBanner() {
        if (banner==null) return;
        AdView old=banner; banner=null;
        if(old.getParent() instanceof ViewGroup) ((ViewGroup)old.getParent()).removeView(old);
        old.destroy();
        FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)game.getLayoutParams();
        p.bottomMargin=oldMargin; game.setLayoutParams(p); game=null;
    }
    @Override protected void handleOnPause() { if (banner!=null) banner.pause(); }
    @Override protected void handleOnResume() { if (banner!=null) banner.resume(); }
    @Override protected void handleOnDestroy() {
        dead=true; generation++; requestedBanner=false; removeBanner(); interstitial=null; rewarded=null;
    }
}
