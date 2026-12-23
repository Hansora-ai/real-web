package co.hansora.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Says whether this build has Firebase (android/app/google-services.json). Without it, registering for notifications
 * would crash the app, so web/app/push.js asks here first and stays off.
 */
@CapacitorPlugin(name = "HansoraPushSetup")
public class PushSetupPlugin extends Plugin {
    @PluginMethod
    public void ready(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject result = new JSObject();
        result.put("ready", id != 0 && !getContext().getString(id).isEmpty());
        call.resolve(result);
    }
}
