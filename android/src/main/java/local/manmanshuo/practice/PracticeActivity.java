package local.manmanshuo.practice;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;

public abstract class PracticeActivity extends Activity {
    // WebView uses a stable HTTPS origin for bundled content and local storage.
    // This URL is never fetched. No page from a network may use the bridge.
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int EXPORT = 2;
    private WebView browser;
    private NativeAudio audio;
    private String exportText;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(Color.WHITE);
        browser = new WebView(this);
        root.addView(browser, -1, -1);
        setContentView(root);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.addJavascriptInterface(new OfflineTools(), "ManmanAndroid");
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.hasGesture() && request.isForMainFrame() && "https".equals(uri.getScheme())
                    && !"appassets.androidplatform.net".equals(uri.getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException e) { notifyUser("没有找到可打开链接的浏览器"); }
                }
                return true;
            }
        });
        audio = new NativeAudio(this, browser, addDistributionTools(browser));
        browser.addJavascriptInterface(audio, "ManmanAudio");
        try (InputStream in = getAssets().open("index.html"); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) bytes.write(buf, 0, n);
            browser.loadDataWithBaseURL(ORIGIN, bytes.toString("UTF-8"), "text/html", null, ORIGIN);
        } catch (IOException e) {
            notifyUser("无法读取离线素材，请重新安装。");
            finish();
        }
    }

    protected abstract NativeAudio.Transcriber addDistributionTools(WebView page);

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == NativeAudio.MIC_PERMISSION) {
            audio.permissionResult(grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED);
        }
    }

    protected final void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    public final class OfflineTools {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }

        @JavascriptInterface public void saveNotes(String text) {
            runOnUiThread(() -> {
                if (isDestroyed() || exportText != null || text == null) return;
                exportText = text;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain")
                    .putExtra(Intent.EXTRA_TITLE, "慢慢说-练习记录.txt");
                try { startActivityForResult(intent, EXPORT); }
                catch (android.content.ActivityNotFoundException e) {
                    exportText = null;
                    notifyUser("没有找到文件管理器，无法导出");
                }
            });
        }
    }

    @Override public void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        if (request != EXPORT) return;
        String text = exportText;
        exportText = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        if (text == null) { notifyUser("请重新导出记录"); return; }
        Uri uri = data.getData();
        new Thread(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(uri,"wt")) {
                if (out == null) throw new IOException();
                out.write(text.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException e) {
                runOnUiThread(() -> notifyUser("未能保存记录，请选择其他位置"));
                return;
            }
            runOnUiThread(() -> notifyUser("练习记录已导出"));
        }).start();
    }

    @Override public void onBackPressed() {
        browser.evaluateJavascript("window.manmanBack?.()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override protected void onResume() {
        super.onResume();
        audio.resume();
        browser.evaluateJavascript("window.dispatchEvent(new Event('pageshow'))", null);
    }
    @Override protected void onPause() {
        if (!audio.requestingPermission()) {
            browser.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        }
        audio.pause();
        super.onPause();
    }
    @Override protected void onStop() {
        audio.background();
        browser.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        super.onStop();
    }
    @Override protected void onDestroy() {
        audio.close();
        browser.removeJavascriptInterface("ManmanAudio");
        browser.removeJavascriptInterface("ManmanAndroid");
        browser.destroy();
        super.onDestroy();
    }
}
