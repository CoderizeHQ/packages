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
 * prompt) and then request the signal, once per installed version: again after each app update,
 * a day after Play asked the player to verify their age, and on the next launch when an attempt
 * failed. Nobody else sees Google's opt-in prompt.
 *
 * Google allows the signal only for age-appropriate experiences and legal compliance: never for
 * ads, analytics, profiling or logging. No game changes anything by age (decided 2026-12-05), so
 * the plugin reads nothing from the signal and keeps none of it. Only the request's status
 * crosses to JavaScript: Capacitor logs every plugin response in debug builds, so an age must
 * never be put in one. The plugin itself logs nothing and sends nothing anywhere. Its state (the
 * versionCode it asked for, and when Play last asked for verification) is in a file under
 * getNoBackupFilesDir(), which Android leaves out of Auto Backup.
 */
@CapacitorPlugin(name = "AgeSignals")
public class AgeSignalsPlugin extends Plugin {

    private static final String STATE_FILE = "coderize-age-signals.properties";
    /** The versionCode a request was answered for. */
    private static final String REQUESTED_FOR = "requestedFor";
    /** When Play answered VERIFICATION_REQUIRED, in epoch milliseconds; absent after any other answer. */
    private static final String VERIFICATION_REQUIRED_AT = "verificationRequiredAt";
    /** How long after VERIFICATION_REQUIRED to ask again: by then the player may have verified in Play. */
    private static final long VERIFICATION_RETRY_MS = 24L * 60 * 60 * 1000;

    /**
     * Resolves { status }: not-applicable, already-requested, shared, not-shared,
     * verification-required or error. It never rejects: a failure must not stop play.
     */
    @PluginMethod
    public void request(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            answer(call, "error");
            return;
        }
        AgeSignalsManager manager;
        try {
            manager = AgeSignalsManagerFactory.create(getContext());
        } catch (RuntimeException e) {
            answer(call, "error");
            return;
        }
        manager
            .getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
            .addOnSuccessListener(features -> {
                Set<Integer> applicable = features.features();
                if (applicable == null || !applicable.contains(ApplicableAgeFeature.MANDATORY_SHARING)) {
                    answer(call, "not-applicable");
                    return;
                }
                String version = installedVersion();
                if (alreadyRequested(readState(), version, System.currentTimeMillis())) {
                    answer(call, "already-requested");
                    return;
                }
                requestAccess(call, manager, activity, version);
            })
            .addOnFailureListener(e -> answer(call, "error"));
    }

    /**
     * True when a request was answered for this installed version and needs no repeat. After
     * VERIFICATION_REQUIRED it is due again a day later; a time in the future (the clock moved
     * back) or one that can't be read counts as due.
     */
    private static boolean alreadyRequested(Properties state, String version, long now) {
        if (version == null || !version.equals(state.getProperty(REQUESTED_FOR))) return false;
        String at = state.getProperty(VERIFICATION_REQUIRED_AT);
        if (at == null) return true;
        long askedAt;
        try {
            askedAt = Long.parseLong(at);
        } catch (NumberFormatException e) {
            return false;
        }
        return askedAt <= now && now - askedAt < VERIFICATION_RETRY_MS;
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
                    answer(call, "not-shared");
                } else if (status != null && status == AgeSignalsStatus.VERIFICATION_REQUIRED) {
                    writeState(version, System.currentTimeMillis());
                    answer(call, "verification-required");
                } else {
                    // No usable answer: nothing is recorded, so the next launch asks again.
                    answer(call, "error");
                }
            })
            .addOnFailureListener(e -> answer(call, "error"));
    }

    private void checkSignals(PluginCall call, AgeSignalsManager manager, String version) {
        manager
            .checkAgeSignals(AgeSignalsRequest.builder().build())
            .addOnSuccessListener(signals -> {
                // The signal is requested because the law says so. Nothing is read from it: no game
                // changes anything by age, so the age range, install ID and the rest stay unread.
                // "shared" means only that this check completed after Play granted access: Google can
                // answer it with no age bounds at all, even for a verified adult.
                writeState(version, null);
                answer(call, "shared");
            })
            .addOnFailureListener(e -> answer(call, "error"));
    }

    /** The only thing that crosses to JavaScript, where Capacitor's debug log can see it. */
    private static void answer(PluginCall call, String status) {
        JSObject result = new JSObject();
        result.put("status", status);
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

    /** Records an answered request for this version; verificationRequiredAt only after VERIFICATION_REQUIRED. */
    private void writeState(String version, Long verificationRequiredAt) {
        if (version == null) return;
        Properties state = new Properties();
        state.setProperty(REQUESTED_FOR, version);
        if (verificationRequiredAt != null) {
            state.setProperty(VERIFICATION_REQUIRED_AT, Long.toString(verificationRequiredAt));
        }
        try (OutputStream out = new FileOutputStream(stateFile())) {
            state.store(out, null);
        } catch (IOException e) {
            // Not recorded: the next launch asks again.
        }
    }
}
