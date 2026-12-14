package local.manmanshuo.practice;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Set;

public class MainActivity extends Activity {
    // WebView uses a stable HTTPS origin for bundled content and local storage.
    // This URL is never fetched. No page from a network may use the bridge.
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final int RECORD = 1, EXPORT = 2;
    private WebView browser;
    private PermissionRequest pending;
    private TextToSpeech tts;
    private boolean voiceReady;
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
        addDistributionTools(browser);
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
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                Uri origin = request.getOrigin();
                if (!"https".equals(origin.getScheme()) || !"appassets.androidplatform.net".equals(origin.getHost()) ||
                    (origin.getPort() != -1 && origin.getPort() != 443) || pending != null ||
                    resources.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                    request.deny();
                } else if (hasMicrophoneAccess()) {
                    request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    pending = request;
                    requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, RECORD);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pending == request) pending = null;
            }
        });
        tts = new TextToSpeech(getApplicationContext(), status -> runOnUiThread(() -> initVoice(status)));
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

    // Only the Google Play build attaches an update interface.
    protected void addDistributionTools(WebView page) {}

    private boolean hasMicrophoneAccess() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code != RECORD || pending == null) return;
        PermissionRequest request = pending;
        pending = null;
        if (hasMicrophoneAccess()) request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else request.deny();
    }

    protected final void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    private void initVoice(int status) {
        if (isDestroyed() || tts == null || status != TextToSpeech.SUCCESS) return;
        Set<Voice> voices = tts.getVoices();
        if (voices == null) return;
        for (Voice v : voices) {
            if (v.isNetworkConnectionRequired() || (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
            String lang = v.getLocale().getLanguage();
            if (!("zh".equals(lang) || "cmn".equals(lang)) || !"CN".equals(v.getLocale().getCountry())) continue;
            if (tts.setVoice(v) != TextToSpeech.SUCCESS) continue;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                public void onStart(String id) {}
                public void onDone(String id) { speechEnded(id, true); }
                public void onError(String id) { speechEnded(id, false); }
            });
            voiceReady = true;
            break;
        }
    }

    private void speechEnded(String id, boolean ok) {
        if (id == null || !id.matches("[0-9]{1,16}")) return;
        runOnUiThread(() -> {
            if (!isDestroyed()) browser.evaluateJavascript(
                "window.manmanSpeechEnd?.(" + id + "," + ok + ")", null);
        });
    }

    public final class OfflineTools {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String updatePage() { return BuildConfig.UPDATE_PAGE; }

        @JavascriptInterface public void speak(String text, float rate, int id) {
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                String token = String.valueOf(id);
                if (!voiceReady || text == null || text.length() > 500) { speechEnded(token, false); return; }
                tts.setSpeechRate(Math.max(0.7f, Math.min(1f, rate)));
                if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, token) != TextToSpeech.SUCCESS) speechEnded(token, false);
            });
        }
        @JavascriptInterface public void silence() {
            runOnUiThread(() -> { if (tts != null && voiceReady) tts.stop(); });
        }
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

    @Override protected void onStop() {
        if (tts != null && voiceReady) tts.stop();
        browser.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        super.onStop();
    }
    @Override protected void onDestroy() {
        if (pending != null) pending.deny();
        voiceReady = false;
        if (tts != null) tts.shutdown();
        browser.removeJavascriptInterface("ManmanAndroid");
        browser.destroy();
        super.onDestroy();
    }
}
