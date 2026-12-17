package local.manmanshuo.practice;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.IntentSender;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallException;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallErrorCode;
import com.google.android.play.core.install.model.UpdateAvailability;

public final class PlayActivity extends PracticeActivity {
    private static final int UPDATE = 3;
    private static final String IN_PROGRESS = "playUpdateStarted";
    private AppUpdateManager manager;
    private boolean checking;
    private boolean resumed;

    @Override protected NativeAudio.Transcriber addDistributionTools(WebView page) {
        page.addJavascriptInterface(new UpdateTools(), "ManmanPlay");
        return null;
    }

    public final class UpdateTools {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }

        @JavascriptInterface public void checkForUpdate() {
            runOnUiThread(() -> check(true));
        }
    }

    private void check(boolean requested) {
        if (!resumed || checking || isFinishing() || isDestroyed()) return;
        checking = true;
        if (requested) notifyUser("正在通过 Google Play 检查更新");
        if (manager == null) manager = AppUpdateManagerFactory.create(this);
        manager.getAppUpdateInfo().addOnCompleteListener(task -> {
            checking = false;
            if (!resumed || isFinishing() || isDestroyed()) return;
            if (!task.isSuccessful()) {
                if (!requested) return;
                Exception error = task.getException();
                if (error instanceof InstallException &&
                    ((InstallException) error).getErrorCode() == InstallErrorCode.ERROR_APP_NOT_OWNED) {
                    showStoreOption("请用加入测试的 Google 账号，从 Google Play 安装本应用后再检查更新。");
                } else {
                    showStoreOption("暂时无法检查更新。请确认网络连接和 Google Play 登录状态，稍后再试。");
                }
                return;
            }
            AppUpdateInfo info = task.getResult();
            int status = info.updateAvailability();
            boolean interrupted = status == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS;
            if (!interrupted) {
                remember(false);
                if (!requested) return;
                if (status == UpdateAvailability.UPDATE_NOT_AVAILABLE) {
                    notifyUser("Google Play 暂无可用更新");
                    return;
                }
                if (status != UpdateAvailability.UPDATE_AVAILABLE ||
                    !info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                    showStoreOption("无法在应用内更新，可以前往 Google Play 查看。");
                    return;
                }
            }
            try {
                remember(true);
                if (manager.startUpdateFlowForResult(info, this,
                        AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(), UPDATE)) return;
            } catch (IntentSender.SendIntentException | ActivityNotFoundException e) {
                // Play may no longer be available after the availability check.
            }
            remember(false);
            if (requested) showStoreOption("未能启动更新，请到 Google Play 查看。");
        });
    }

    private void remember(boolean started) {
        getPreferences(MODE_PRIVATE).edit().putBoolean(IN_PROGRESS, started).apply();
    }

    private void showStoreOption(String reason) {
        new AlertDialog.Builder(this)
            .setTitle("应用更新").setMessage(reason)
            .setNegativeButton("稍后再试", null)
            .setPositiveButton("打开商店", (dialog, which) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("market://details?id=" + getPackageName())).setPackage("com.android.vending"));
                } catch (ActivityNotFoundException e) {
                    notifyUser("请确认手机已安装并启用 Google Play 商店");
                }
            }).show();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        // Only resume a previously started update. Normal practice is offline.
        if (getPreferences(MODE_PRIVATE).getBoolean(IN_PROGRESS, false)) check(false);
    }

    @Override protected void onPause() {
        resumed = false;
        super.onPause();
    }

    @Override public void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != UPDATE) return;
        remember(false);
        if (result == RESULT_CANCELED) notifyUser("已取消更新，可以继续练习");
        else if (result != RESULT_OK) notifyUser("更新未完成，请稍后再试");
    }
}
