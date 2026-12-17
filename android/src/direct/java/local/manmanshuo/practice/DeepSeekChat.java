package local.manmanshuo.practice;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;

import org.json.JSONObject;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Direct build only. The bundled page can see configuration status, never the API key. */
public final class DeepSeekChat implements NativeAudio.Transcriber {
    private final Activity activity;
    private final WebView page;
    private final ChatKey key;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private AlertDialog dialog;
    private DeepSeekApi verifying;
    private DeepSeekApi pending;
    private DeepSeekApi speech;
    private int speechId;
    private boolean closed;

    DeepSeekChat(Activity activity, WebView page) {
        this.activity = activity;
        this.page = page;
        key = new ChatKey(activity);
    }

    @JavascriptInterface public String status() { return key.present() ? "ready" : "missing"; }

    @JavascriptInterface public void configure() {
        activity.runOnUiThread(this::showSettings);
    }

    private void changed(String message) {
        page.evaluateJavascript("window.dispatchEvent(new Event('manman-key-changed'))",null);
        Toast.makeText(activity,message,Toast.LENGTH_LONG).show();
    }

    private void showSettings() {
        if (closed || dialog != null || pending != null || speech != null || activity.isFinishing()) return;
        boolean configured = key.present();
        EditText field = new EditText(activity);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        field.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_ACTION_DONE);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setSaveEnabled(false);
        field.setHint(configured ? "粘贴新的 API Key" : "粘贴 DeepSeek API Key");
        int pad = (int)(22 * activity.getResources().getDisplayMetrics().density);
        AlertDialog prompt = new AlertDialog.Builder(activity)
            .setTitle(configured ? "管理 DeepSeek 密钥" : "启用 DeepSeek 对话")
            .setMessage("验证时查询账户余额，密钥加密保存在本机。点「发送」时，本次回答的录音会上传给 DeepSeek 转写，再发送场景和在线对话文字生成回复。两项分别计费。朗读录音和笔记不上传。\n\n平台可能将去标识化后的内容用于训练，请用虚构信息练习。")
            .setPositiveButton("验证并启用",null)
            .setNegativeButton("取消",null)
            .setNeutralButton(configured ? "移除密钥" : "获取密钥",(d,which) -> {
                if (configured) {
                    key.clear();
                    changed("已移除本机密钥，恢复预设引导");
                } else {
                    try {
                        activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://platform.deepseek.com/api_keys")));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(activity,"请在浏览器打开 DeepSeek 开放平台创建密钥",Toast.LENGTH_LONG).show();
                    }
                }
            }).create();
        prompt.setView(field,pad,pad/2,pad,pad/2);
        prompt.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        prompt.setCanceledOnTouchOutside(false);
        prompt.setOnDismissListener(d -> {
            field.getText().clear();
            if (verifying != null) verifying.cancel();
            verifying = null;
            dialog = null;
        });
        dialog = prompt;
        prompt.show();
        Button save = prompt.getButton(AlertDialog.BUTTON_POSITIVE);
        save.setOnClickListener(v -> {
            String value = field.getText().toString().trim();
            if (!DeepSeekApi.validKey(value)) {
                field.requestFocus();
                field.setError("请粘贴完整的 DeepSeek API Key");
                return;
            }
            if (verifying != null) return;
            DeepSeekApi call = new DeepSeekApi();
            verifying = call;
            field.setEnabled(false);
            save.setEnabled(false);
            save.setText("验证中…");
            Button other = prompt.getButton(AlertDialog.BUTTON_NEUTRAL);
            other.setEnabled(false);
            work.execute(() -> {
                try {
                    boolean available = call.available(value);
                    String sealed = key.seal(value);
                    activity.runOnUiThread(() -> {
                        if (closed || verifying != call || !prompt.isShowing()) return;
                        key.save(sealed);
                        verifying = null;
                        prompt.dismiss();
                        changed(available ? "已启用 DeepSeek 对话" : "密钥已保存，DeepSeek 余额不足，充值后即可使用");
                    });
                } catch (Exception e) {
                    String message = e instanceof java.security.GeneralSecurityException
                        ? "无法安全保存密钥，请解锁手机后重试。" : DeepSeekApi.problem(e);
                    activity.runOnUiThread(() -> {
                        if (closed || verifying != call || !prompt.isShowing()) return;
                        verifying = null;
                        save.setText("验证并启用");
                        save.setEnabled(true);
                        other.setEnabled(true);
                        field.setEnabled(true);
                        field.requestFocus();
                        field.setError(message);
                    });
                }
            });
        });
    }

    // NativeAudio calls this on the UI thread, only for an explicitly sent answer.
    @Override public void start(int id, short[] pcm, int count, int rate) {
        if (closed || id <= 0) return;
        if (dialog != null || !key.present()) {
            transcript(id,"","请先配置 DeepSeek 密钥。");
            return;
        }
        cancelSpeech(0);
        DeepSeekApi call = new DeepSeekApi();
        speech = call;
        speechId = id;
        work.execute(() -> {
            try {
                String text = call.transcribe(key.read(),new SpeechUpload(pcm,count,rate));
                finishSpeech(call,id,text,"");
            } catch (Exception e) {
                finishSpeech(call,id,"",DeepSeekApi.speechProblem(e));
            }
        });
    }

    private void finishSpeech(DeepSeekApi call, int id, String text, String error) {
        activity.runOnUiThread(() -> {
            if (closed || speech != call || activity.isDestroyed()) return;
            speech = null;
            transcript(id,text,error);
        });
    }

    private void transcript(int id, String text, String error) {
        page.evaluateJavascript("window.manmanTranscript?.(" + id + "," + JSONObject.quote(text)
            + "," + JSONObject.quote(error) + ")",null);
    }

    @Override public void cancelSpeech(int id) {
        if (speech != null && (id==0 || speechId==id)) {
            speech.cancel();
            speech = null;
        }
    }

    @JavascriptInterface public void reply(int id, String scene, String history, String answer, boolean alternative) {
        activity.runOnUiThread(() -> {
            if (closed || id <= 0 || pending != null || dialog != null) return;
            DeepSeekApi call = new DeepSeekApi();
            pending = call;
            work.execute(() -> {
                try {
                    JSONObject payload = DeepSeekApi.payload(scene,history,answer,alternative);
                    report(call,id,"reply",call.reply(key.read(),payload));
                } catch (Exception e) {
                    report(call,id,"error",DeepSeekApi.problem(e));
                }
            });
        });
    }

    private void report(DeepSeekApi call, int id, String state, String value) {
        activity.runOnUiThread(() -> {
            if (closed || pending != call || activity.isDestroyed()) return;
            pending = null;
            page.evaluateJavascript("window.manmanChatEvent?.(" + id + ",'" + state + "'," + JSONObject.quote(value) + ")",null);
        });
    }

    @JavascriptInterface public void cancel() {
        activity.runOnUiThread(() -> {
            if (pending != null) pending.cancel();
            pending = null;
        });
    }

    void close() {
        closed = true;
        cancelSpeech(0);
        cancel();
        if (verifying != null) verifying.cancel();
        if (dialog != null) dialog.dismiss();
        work.shutdownNow();
    }
}
