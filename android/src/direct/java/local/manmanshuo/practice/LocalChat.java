package local.manmanshuo.practice;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.ai.edge.litertlm.Backend;
import com.google.ai.edge.litertlm.Content;
import com.google.ai.edge.litertlm.Contents;
import com.google.ai.edge.litertlm.Conversation;
import com.google.ai.edge.litertlm.ConversationConfig;
import com.google.ai.edge.litertlm.Engine;
import com.google.ai.edge.litertlm.EngineConfig;
import com.google.ai.edge.litertlm.Message;
import com.google.ai.edge.litertlm.SamplerConfig;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/** Fixed model download only. Prompts, transcripts and replies stay in this process. */
public final class LocalChat {
    private static final Pattern CORRECTION = Pattern.compile("说错|更正|改成|改为|改到|换成|改一下|其实是|现在[多少]了|原来.+现在|不是.+是");
    private static final Pattern LOOK_BACK = Pattern.compile("记得|刚才|刚刚|之前|前面|最后|现在|一共|总共|确认|核对|复述|总结|我.{0,10}[谁几哪什]");
    static final int PICK = 9;
    static final long SIZE = 343490560L;
    static final String HASH = "bf1aba9ce8d963124407353c6aa4cbf72eba78db21ae133de983eac672ce83e0";
    static final String URL_MODEL = "https://huggingface.co/litert-community/Qwen3-0.6B/resolve/"
        + "8d42ab5f1db14cad987fac57aeb17d070f9e180d/Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm";
    private final Activity activity;
    private final WebView page;
    private final File model, part, cache;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private Engine engine; // Only accessed from work
    private volatile Conversation running;
    private volatile int request;
    private volatile boolean closed;
    private int picking;

    LocalChat(Activity activity, WebView page) {
        this.activity = activity;
        this.page = page;
        model = new File(activity.getNoBackupFilesDir(), "qwen3-06b-" + HASH.substring(0,8) + ".litertlm");
        part = new File(activity.getNoBackupFilesDir(), "qwen3-06b.part");
        cache = new File(activity.getCacheDir(), "qwen3-cache");
    }

    @JavascriptInterface public String status() {
        if (!Process.is64Bit() || Build.SUPPORTED_64_BIT_ABIS.length == 0) return "unsupported";
        return model.length() == SIZE ? "ready" : part.length() > 0 ? "partial" : "missing";
    }
    private boolean valid(int id) { return !closed && id != 0 && id == request; }
    private void report(int id, String state, String value) {
        activity.runOnUiThread(() -> {
            if (!valid(id) || activity.isDestroyed()) return;
            if (!state.equals("progress")) request = 0;
            page.evaluateJavascript("window.manmanChatEvent?.(" + id + ",'" + state + "'," + JSONObject.quote(value) + ")",null);
        });
    }

    @JavascriptInterface public void prepare(int id, boolean fromFile) {
        activity.runOnUiThread(() -> {
            if (closed || request != 0) return;
            request = id;
            if (fromFile) {
                picking = id;
                try {
                    activity.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),PICK);
                } catch (RuntimeException e) {
                    picking = 0;
                    report(id,"error","无法打开文件选择器，请使用下载。");
                }
            } else work.execute(() -> install(id,null));
        });
    }
    void picked(Uri uri) {
        int id = picking;
        picking = 0;
        if (!valid(id)) return;
        if (uri == null || !"content".equals(uri.getScheme())) report(id,"cancelled","");
        else work.execute(() -> install(id,uri));
    }

    private HttpsURLConnection connection(int id, long offset) throws IOException {
        URL address = new URL(URL_MODEL);
        for (int i=0; i<6 && valid(id); i++) {
            String host = address.getHost();
            if (!"https".equals(address.getProtocol()) || address.getUserInfo() != null ||
                (address.getPort() != -1 && address.getPort() != 443) ||
                !(host.equals("huggingface.co") || host.endsWith(".huggingface.co") || host.endsWith(".hf.co"))) {
                throw new IOException();
            }
            HttpsURLConnection c = (HttpsURLConnection) address.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(45000);
            c.setRequestProperty("Accept-Encoding","identity");
            if (offset > 0) c.setRequestProperty("Range","bytes=" + offset + "-");
            try {
                int code = c.getResponseCode();
                if (code == 200 || (code == 206 && c.getHeaderField("Content-Range") != null &&
                        c.getHeaderField("Content-Range").startsWith("bytes " + offset + "-"))) return c;
                String location = c.getHeaderField("Location");
                if (code < 300 || code > 399 || location == null) throw new IOException();
                address = new URL(address,location);
            } catch (IOException | RuntimeException e) { c.disconnect(); throw e; }
            c.disconnect();
        }
        throw new IOException();
    }

    private void install(int id, Uri uri) {
        HttpsURLConnection net = null;
        try {
            if (!valid(id)) return;
            if (model.length() == SIZE) { report(id,"ready",""); return; }
            if (uri != null || part.length() > SIZE) part.delete();
            long offset = part.length();
            if (part.getParentFile().getUsableSpace() < SIZE - offset + 128L*1024*1024) {
                report(id,"error","空间不足，请至少留出 500 MB 再试。"); return;
            }
            if (offset < SIZE) {
                if (uri == null) {
                    net = connection(id,offset);
                    if (net.getResponseCode() == 200) offset = 0;
                }
                try (InputStream in = uri == null ? net.getInputStream() : activity.getContentResolver().openInputStream(uri);
                     FileOutputStream out = new FileOutputStream(part,offset>0)) {
                    if (in == null) throw new IOException();
                    byte[] bytes = new byte[65536];
                    int n, shown = -1;
                    while ((n=in.read(bytes)) != -1) {
                        if (!valid(id)) throw new InterruptedIOException();
                        if (offset+n > SIZE) { part.delete(); throw new IOException(); }
                        out.write(bytes,0,n);
                        offset += n;
                        int percent = (int)(offset*100/SIZE);
                        if (shown != percent) { shown = percent; report(id,"progress",String.valueOf(percent)); }
                    }
                }
            }
            if (part.length()!=SIZE) throw new IOException();
            report(id,"progress","100");
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new FileInputStream(part)) {
                byte[] bytes = new byte[131072];
                int n;
                while ((n=in.read(bytes))!=-1) {
                    if (!valid(id)) return;
                    sha.update(bytes,0,n);
                }
            }
            if (!HASH.equals(ReleaseDownload.hex(sha.digest()))) {
                part.delete();
                report(id,"error","模型校验失败，请重新下载指定文件。");
                return;
            }
            if (!valid(id)) return;
            if (!part.renameTo(model)) throw new IOException();
            report(id,"ready","");
        } catch (Exception e) {
            if (uri != null) part.delete();
            report(id,"error", uri == null ? "下载中断，可稍后重试或导入模型文件。" : "导入失败，请选择完整的指定模型文件。");
        } finally { if (net != null) net.disconnect(); }
    }

    @JavascriptInterface public void reply(int id, String scene, String json, String answer) {
        activity.runOnUiThread(() -> {
            if (closed || request != 0) return;
            request = id;
            work.execute(() -> {
                try {
                    if (!valid(id)) return;
                    if (scene == null || scene.length()>120 || json == null || json.length()>8000 || answer == null ||
                            answer.length()>300 || !"ready".equals(status())) throw new IllegalArgumentException();
                    if (engine == null) {
                        if (!cache.isDirectory() && !cache.mkdirs()) throw new IOException();
                        EngineConfig cfg = new EngineConfig(model.getAbsolutePath(),new Backend.CPU(),null,null,
                            2048,null,cache.getAbsolutePath());
                        engine = new Engine(cfg);
                        engine.initialize();
                    }
                    if (!valid(id)) return;
                    String[] parts=scene.split("[|]",3);
                    boolean question=parts.length>1 && "回答".equals(parts[1]);
                    int attempt=parts.length>2?Integer.parseInt(parts[2]):0;
                    // Rebuild from the visible conversation each time. Regeneration,
                    // WebView recreation and scene changes must not reuse stale turns.
                    JSONArray history = new JSONArray(json);
                    List<Message> messages = new ArrayList<>();
                    String correction="";
                    for (int i=0; i<history.length(); i++) {
                        JSONObject line=history.getJSONObject(i);
                        String text=line.getString("text").replaceAll("[<>]","");
                        boolean mine=line.getBoolean("mine");
                        messages.add(mine ? Message.Companion.user(text) : Message.Companion.model(text));
                        if (mine && !text.endsWith("？") && !text.endsWith("?") && CORRECTION.matcher(text).find()) correction=text;
                    }
                    String role=parts[0]+(question
                        ? "。和我用中文口语聊天，记住前文，以最新说法为准。"
                        : "。结合前面的对话，用一两句简短的中文口语接着聊。记住对方说过的细节，改口时以最新说法为准。对方提问就直接回答，否则接着当前话题聊，不要重复提问。");
                    String prompt=answer.replaceAll("[<>]","")+(question ? "（根据前面的对话直接回答，不要反问。）" : "");
                    // For a recall question, highlight the speaker's own correction.
                    // Never promote a model guess or a preset question to a user fact.
                    if (question && !correction.isEmpty() && correction.length()<=100 && LOOK_BACK.matcher(answer).find()) {
                        prompt="我的最新要求是：“"+correction+"”，"+prompt;
                    }
                    ConversationConfig config = new ConversationConfig(Contents.Companion.of(role),messages,
                        Collections.emptyList(),new SamplerConfig(20,0.85,question?0.30:0.42,16 + history.length()/2 + attempt),false,Collections.emptyList(),
                        Collections.singletonMap("enable_thinking",false),null,false,96);
                    try (Conversation conversation = engine.createConversation(config)) {
                        running = conversation;
                        if (!valid(id)) return;
                        Message response = conversation.sendMessage(prompt);
                        StringBuilder out = new StringBuilder();
                        for (Content c: response.getContents().getContents()) {
                            if (c instanceof Content.Text) out.append(((Content.Text)c).getText());
                        }
                        String text = out.toString().replaceAll("(?s)<think>.*?(</think>|$)","").trim();
                        if (text.isEmpty()) throw new IllegalStateException();
                        report(id,"reply",text);
                    } finally { running = null; }
                } catch (Exception | LinkageError | OutOfMemoryError e) {
                    release();
                    report(id,"error","本机模型暂时无法回复。请关闭其他应用后重试，或改用话题引导。");
                }
            });
        });
    }

    private void release() {
        if (engine != null) {
            try { engine.close(); } catch (Exception | LinkageError ignored) { }
            engine = null;
        }
    }
    @JavascriptInterface public void cancel() {
        activity.runOnUiThread(() -> {
            request = 0;
            Conversation c = running;
            if (c != null) {
                try { c.cancelProcess(); } catch (RuntimeException ignored) { }
            }
        });
    }
    @JavascriptInterface public void leave() {
        cancel();
        if (!closed) work.execute(this::release);
    }
    void close() {
        closed = true;
        cancel();
        work.execute(this::release);
        work.shutdown();
    }
}
