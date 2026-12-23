package co.hansora.app;

import android.app.Application;
import android.os.Bundle;

import com.facebook.FacebookSdk;
import com.facebook.appevents.AppEventsConstants;
import com.facebook.appevents.AppEventsLogger;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.math.BigDecimal;
import java.util.Currency;

/**
 * Tells Meta about installs and purchases, so Meta install ads can be measured and improved. Android only.
 * Nothing is sent until web/app/meta-events.js calls enable(), which it does only where no ad consent is required.
 * Automatic event logging stays off in the manifest, so a purchase is reported once (by purchase() below).
 * No name, email, prompt, photo or Hansora account ID is ever sent from here.
 */
@CapacitorPlugin(name = "HansoraMetaEvents")
public class MetaEventsPlugin extends Plugin {

    private static boolean enabled = false;

    private boolean configured() {
        return !getContext().getString(R.string.facebook_app_id).trim().isEmpty()
            && !getContext().getString(R.string.facebook_client_token).trim().isEmpty();
    }

    @PluginMethod
    public synchronized void enable(PluginCall call) {
        JSObject result = new JSObject();
        if (!enabled && configured()) {
            try {
                Application app = (Application) getContext().getApplicationContext();
                FacebookSdk.setApplicationId(app.getString(R.string.facebook_app_id).trim());
                FacebookSdk.setClientToken(app.getString(R.string.facebook_client_token).trim());
                FacebookSdk.sdkInitialize(app);
                FacebookSdk.setAdvertiserIDCollectionEnabled(true);
                FacebookSdk.setAutoInitEnabled(true);
                FacebookSdk.fullyInitialize();
                AppEventsLogger.activateApp(app); // reports the install once, then app opens
                enabled = true;
            } catch (RuntimeException e) {
                call.reject("meta events unavailable: " + e.getMessage());
                return;
            }
        }
        result.put("enabled", enabled);
        call.resolve(result);
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        JSObject result = new JSObject();
        result.put("logged", false);
        if (!enabled) { call.resolve(result); return; }
        Double amount = call.getDouble("amount");
        String currency = call.getString("currency", "");
        if (amount == null || !(amount > 0)) { call.reject("amount missing"); return; }
        try {
            Bundle params = new Bundle();
            params.putString(AppEventsConstants.EVENT_PARAM_CONTENT_ID, call.getString("product", ""));
            params.putString(AppEventsConstants.EVENT_PARAM_CONTENT_TYPE, "product");
            AppEventsLogger logger = AppEventsLogger.newLogger(getContext());
            logger.logPurchase(BigDecimal.valueOf(amount), Currency.getInstance(currency), params);
            logger.flush();
            result.put("logged", true);
            call.resolve(result);
        } catch (RuntimeException e) {
            call.reject("purchase not logged: " + e.getMessage());
        }
    }
}
