package dev.coderize.agesignals;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.agesignals.AgeSignalsAccessRequest;
import com.google.android.play.agesignals.AgeSignalsManager;
import com.google.android.play.agesignals.AgeSignalsManagerFactory;
import com.google.android.play.agesignals.AgeSignalsRequest;
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest;
import com.google.android.play.agesignals.model.AgeSignalsStatus;
import com.google.android.play.agesignals.model.ApplicableAgeFeature;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Properties;
import java.util.Set;

/**
 * Requests the Google Play age signal where the law makes sharing it mandatory (California's
 * AB 1043 from 2027-01-01, and Brazil), through the Play Age Signals API.
 *
 * Every launch asks Play which age features apply to the player; that check shows nothing. Only
 * when it answers MANDATORY_SHARING does the plugin request access (which may show Play's own
 * prompt) and then read the signal, once per installed version: again after each app update,
 * and again on the next launch when an attempt failed. Nobody else sees Google's opt-in prompt.
 *
 * Google allows the signal only for age-appropriate experiences and legal compliance: never for
 * ads, analytics, profiling or logging. So the plugin logs nothing and sends nothing anywhere.
 * It keeps only the lower bound of the age range, in a file under getNoBackupFilesDir(), which
 * Android leaves out of Auto Backup, so it isn't copied to the cloud.
 */
@CapacitorPlugin(name = "AgeSignals")
public class AgeSignalsPlugin extends Plugin {

    private static final String STATE_FILE = "coderize-age-signals.properties";
    /** The versionCode a request was answered for. */
    private static final String REQUESTED_FOR = "requestedFor";
    /** The lower bound of the shared age range; absent when none was shared. */
    private static final String AGE_LOWER = "ageLower";

    /**
     * Resolves { status, ageLower }. status is not-applicable, already-requested, shared,
     * not-shared, verification-required or error. It never rejects: a failure must not stop play.
     */
    @PluginMethod
    public void request(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            answer(call, "error", null);
            return;
        }
        AgeSignalsManager manager;
        try {
            manager = AgeSignalsManagerFactory.create(getContext());
        } catch (RuntimeException e) {
            answer(call, "error", null);
            return;
        }
        manager
            .getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
            .addOnSuccessListener(features -> {
                Set<Integer> applicable = features.features();
                if (applicable == null || !applicable.contains(ApplicableAgeFeature.MANDATORY_SHARING)) {
                    answer(call, "not-applicable", null);
                    return;
                }
                String version = installedVersion();
                Properties state = readState();
                if (version != null && version.equals(state.getProperty(REQUESTED_FOR))) {
                    answer(call, "already-requested", parseAge(state.getProperty(AGE_LOWER)));
                    return;
                }
                requestAccess(call, manager, activity, version);
            })
            .addOnFailureListener(e -> answer(call, "error", null));
    }

    private void requestAccess(PluginCall call, AgeSignalsManager manager, Activity activity, String version) {
        manager
            .requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
            .addOnSuccessListener(access -> {
                Integer status = access.ageSignalsStatus();
                if (status != null && status == AgeSignalsStatus.SHARED) {
                    checkSignals(call, manager, version);
                } else if (status != null && status == AgeSignalsStatus.NOT_SHARED) {
                    writeState(version, null);
                    answer(call, "not-shared", null);
                } else if (status != null && status == AgeSignalsStatus.VERIFICATION_REQUIRED) {
                    writeState(version, null);
                    answer(call, "verification-required", null);
                } else {
                    // No usable answer: nothing is recorded, so the next launch asks again.
                    answer(call, "error", null);
                }
            })
            .addOnFailureListener(e -> answer(call, "error", null));
    }

    private void checkSignals(PluginCall call, AgeSignalsManager manager, String version) {
        manager
            .checkAgeSignals(AgeSignalsRequest.builder().build())
            .addOnSuccessListener(result -> {
                // Only the lower bound is read. The install ID and the rest of the result are left alone.
                Integer ageLower = result.ageLower();
                writeState(version, ageLower);
                answer(call, "shared", ageLower);
            })
            .addOnFailureListener(e -> answer(call, "error", null));
    }

    private static void answer(PluginCall call, String status, Integer ageLower) {
        JSObject result = new JSObject();
        result.put("status", status);
        result.put("ageLower", ageLower == null ? JSObject.NULL : ageLower);
        call.resolve(result);
    }

    /** This build's versionCode, or null when Android can't say (then every launch asks again). */
    @SuppressWarnings("deprecation")
    private String installedVersion() {
        Context context = getContext();
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
            return Long.toString(code);
        } catch (PackageManager.NameNotFoundException e) {
            return null;
        }
    }

    private File stateFile() {
        return new File(getContext().getNoBackupFilesDir(), STATE_FILE);
    }

    private Properties readState() {
        Properties state = new Properties();
        File file = stateFile();
        if (!file.exists()) return state;
        try (InputStream in = new FileInputStream(file)) {
            state.load(in);
        } catch (IOException | IllegalArgumentException e) {
            // Unreadable counts as never asked.
            state.clear();
        }
        return state;
    }

    private void writeState(String version, Integer ageLower) {
        if (version == null) return;
        Properties state = new Properties();
        state.setProperty(REQUESTED_FOR, version);
        if (ageLower != null) state.setProperty(AGE_LOWER, Integer.toString(ageLower));
        try (OutputStream out = new FileOutputStream(stateFile())) {
            state.store(out, null);
        } catch (IOException e) {
            // Not recorded: the next launch asks again.
        }
    }

    private static Integer parseAge(String value) {
        if (value == null) return null;
        try {
            return Integer.valueOf(value);
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
