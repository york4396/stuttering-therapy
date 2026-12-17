package local.manmanshuo.practice;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.ProgressBar;
import androidx.core.content.FileProvider;

import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Sideloaded build only. The Play build does not request installer access. */
public final class MainActivity extends PracticeActivity {
    private static final int AUTHORIZE = 4, INSTALL = 5;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private DeepSeekChat chat;
    private ReleaseDownload active;
    private AlertDialog dialog;
    private ProgressBar bar;
    private File pending;
    private boolean resumed, authorizing;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        worker.execute(() -> {
            // Only remove our own installer for the version now running.
            File installed = cachedApk(BuildConfig.VERSION_CODE);
            if (installed.isFile()) installed.delete();
            // Retire only private copies left by the old on-device dialogue engine.
            new File(getNoBackupFilesDir(),"qwen3-06b-bf1aba9c.litertlm").delete();
            new File(getNoBackupFilesDir(),"qwen3-06b.part").delete();
            File cache = new File(getCacheDir(),"qwen3-cache");
            File[] files = cache.listFiles();
            if (files != null) for (File file : files) file.delete();
            cache.delete();
        });
    }

    @Override protected void addDistributionTools(WebView page) {
        chat = new DeepSeekChat(this,page);
        page.addJavascriptInterface(chat,"ManmanChat");
        page.addJavascriptInterface(new Updates(), "ManmanUpdate");
    }

    public final class Updates {
        @JavascriptInterface public void start() { runOnUiThread(MainActivity.this::begin); }
    }

    private void begin() {
        if (active != null || pending != null || isFinishing() || isDestroyed() || !resumed) return;
        ReleaseDownload job = new ReleaseDownload();
        active = job;
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        int margin = (int) (24 * getResources().getDisplayMetrics().density);
        bar.setPadding(margin, margin/2, margin, margin/2);
        dialog = new AlertDialog.Builder(this).setTitle("正在检查更新")
            .setView(bar)
            .setNegativeButton("取消", (d, which) -> cancel())
            .setOnCancelListener(d -> cancel()).show();
        dialog.setCanceledOnTouchOutside(false);
        worker.execute(() -> fetch(job));
    }

    private void cancel() {
        if (active != null) active.cancelled = true;
        active = null;
        if (dialog != null) dialog.dismiss();
        dialog = null;
    }

    private void progress(ReleaseDownload job, int percent) {
        runOnUiThread(() -> {
            if (active != job) return;
            boolean verifying = percent >= 100;
            dialog.setTitle(verifying ? "正在校验安装包" : "正在下载更新 · " + percent + "%");
            bar.setIndeterminate(verifying);
            if (!verifying) bar.setProgress(percent);
        });
    }

    private File verifiedDir() { return new File(getCacheDir(),"verified-updates"); }

    private File cachedApk(int version) { return new File(verifiedDir(),"android-" + version + ".apk"); }

    private void fetch(ReleaseDownload job) {
        File part = null;
        try {
            ReleaseDownload.Release release = job.latest();
            if (release == null) {
                finishCheck(job, "当前已是最新版 v" + BuildConfig.VERSION_NAME, null);
                return;
            }
            if (job.cancelled) return;
            File folder = verifiedDir();
            if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Cannot prepare cache");
            File apk = cachedApk(release.version);
            File[] previous = folder.listFiles();
            if (previous != null) {
                for (File item : previous) {
                    if (!item.equals(apk) && item.getName().matches("android-[0-9]+[.]apk")) item.delete();
                }
            }
            if (apk.isFile()) {
                progress(job,100);
                if (job.validCache(release,apk)) {
                    verifyPackage(apk,release.version);
                    finishCheck(job,null,apk);
                    return;
                }
                apk.delete();
            }
            if (job.cancelled) return;
            if (getCacheDir().getUsableSpace() < release.size + 16L*1024*1024) {
                finishCheck(job,"手机剩余空间不足，请腾出空间后重试。",null);
                return;
            }
            part = File.createTempFile("update-", ".apk", getCacheDir());
            progress(job,0);
            job.download(release,part,n -> progress(job,n));
            if (job.cancelled) return;
            verifyPackage(part, release.version);
            if (job.cancelled) return;
            if (!part.renameTo(apk)) throw new IOException("Cannot store verified update");
            finishCheck(job,null,apk);
        } catch (ReleaseDownload.Rejected e) {
            finishCheck(job,e.getMessage(),null);
        } catch (IOException e) {
            finishCheck(job,"更新未完成。请检查网络连接和剩余空间后重试。",null);
        } catch (Exception e) {
            finishCheck(job,"无法校验更新，已保留当前版本。",null);
        } finally {
            if (part != null && part.exists()) part.delete();
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    @SuppressWarnings("deprecation")
    private void verifyPackage(File file, int version) throws Exception {
        PackageManager pm = getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed = pm.getPackageInfo(getPackageName(), flags);
        PackageInfo candidate = pm.getPackageArchiveInfo(file.getAbsolutePath(),flags);
        if (candidate == null || !getPackageName().equals(candidate.packageName) ||
                version <= BuildConfig.VERSION_CODE ||
                (Build.VERSION.SDK_INT >= 28 ? candidate.getLongVersionCode() : candidate.versionCode) != version ||
                candidate.applicationInfo == null || candidate.applicationInfo.minSdkVersion > Build.VERSION.SDK_INT) {
            throw new ReleaseDownload.Rejected("安装包版本或设备不匹配，已停止更新。");
        }
        Signature[] trusted = signers(installed);
        if (trusted == null || trusted.length == 0 || !Arrays.equals(trusted,signers(candidate))) {
            throw new ReleaseDownload.Rejected("安装包签名不匹配，已停止更新。");
        }
    }

    private void finishCheck(ReleaseDownload job, String message, File apk) {
        runOnUiThread(() -> {
            if (active != job) return;
            cancel();
            if (apk == null) { notifyUser(message); return; }
            pending = apk;
            if (resumed) install();
        });
    }

    private void install() {
        if (pending == null || authorizing || isFinishing() || isDestroyed()) return;
        try {
            if (!pending.isFile()) { pending = null; notifyUser("安装包已清理，请重新检查更新。"); return; }
            if (!getPackageManager().canRequestPackageInstalls()) {
                authorizing = true;
                notifyUser("首次更新，请允许「慢慢说」安装应用，然后返回。");
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())), AUTHORIZE);
                return;
            }
            Uri file = FileProvider.getUriForFile(this,getPackageName()+".updates",pending);
            Intent intent = new Intent(Intent.ACTION_INSTALL_PACKAGE).setData(file)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .putExtra(Intent.EXTRA_RETURN_RESULT,true);
            try {
                startActivityForResult(intent,INSTALL);
            } catch (ActivityNotFoundException noInstaller) {
                startActivityForResult(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(file,"application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),INSTALL);
            }
            pending = null;
        } catch (RuntimeException e) {
            authorizing = false;
            pending = null;
            notifyUser("无法打开系统安装界面，请在系统设置中检查应用安装权限。");
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (pending != null && !authorizing) install();
    }

    @Override protected void onPause() {
        resumed = false;
        super.onPause();
    }

    @Override public void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request == AUTHORIZE) {
            authorizing = false;
            if (!getPackageManager().canRequestPackageInstalls()) {
                pending = null;
                notifyUser("未授权安装更新，可以继续使用当前版本。");
            } else if (resumed) install();
        } else if (request == INSTALL && result != RESULT_OK) {
            notifyUser("更新未完成，可以继续使用当前版本。");
        }
    }

    @Override protected void onDestroy() {
        cancel();
        worker.shutdownNow();
        if (chat != null) chat.close();
        super.onDestroy();
    }
}
