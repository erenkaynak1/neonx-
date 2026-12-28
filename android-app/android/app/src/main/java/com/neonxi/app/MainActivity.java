package com.neonxi.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(NeonAdsPlugin.class);
        super.onCreate(state);
    }
}
