package local.manmanshuo.practice;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

/** A single cancellable call. Only native code chooses the endpoint and sets credentials. */
final class DeepSeekApi {
    private static final String BASE = "https://api.deepseek.com";
    private static final String INSTRUCTION = "。像平时碰面聊天一样，只输出一两句简短自然的中文台词。"
        + "有问题先直接回答。闲聊时，接住对方说的具体细节，再往前带一点点。"
        + "对方不知道聊什么，就先抛一个自己的小见闻、感受或可行的提议，让人很容易接一句。"
        + "偶尔需要对方参与选择，才顺口问一个简单的问题。别连续提问，刚问过或对方已经在分享时，就只用陈述句回应。"
        + "办事时自然推进下一步，简短同意就接着办，只问还缺的信息。事情办完或对方想结束时自然收尾。"
        + "直接用上前文的关键信息，以最后一次更正为准，不让对方重复提供或再次确认。"
        + "不虚构对方的经历，不索取真实个人信息，不评价说话方式。";

    private volatile boolean cancelled;
    private volatile HttpsURLConnection active;

    static boolean validKey(String key) {
        return key != null && key.matches("sk-[A-Za-z0-9_-]{12,250}");
    }

    private static JSONObject message(String role, String text) throws JSONException {
        return new JSONObject().put("role",role).put("content",text);
    }

    static JSONObject payload(String scene, String history, String answer, boolean alternative) throws JSONException {
        if (scene == null || scene.length() > 180 || history == null || history.length() > 131072 ||
                answer == null || answer.trim().isEmpty() || answer.length() > 1200) throw new JSONException("Invalid turn");
        JSONArray lines = new JSONArray(history);
        if (lines.length() % 2 != 1 || lines.length() > 201) throw new JSONException("Incomplete conversation");
        String prompt = scene + INSTRUCTION + (alternative ? "请换一种自然的说法。" : "");
        JSONArray messages = new JSONArray().put(message("system",prompt));
        // The partner speaks first. Only forward plain speech, never the saved practice object.
        for (int i=0; i<lines.length(); i++) {
            JSONObject line = lines.getJSONObject(i);
            boolean mine = i%2 == 1;
            String text = line.getString("text");
            if (line.getBoolean("mine") != mine || text.trim().isEmpty() || text.length() > 1200)
                throw new JSONException("Invalid history");
            messages.put(message(mine ? "user" : "assistant",text));
        }
        messages.put(message("user",answer));
        return new JSONObject().put("model","deepseek-flash").put("messages",messages)
            .put("thinking",new JSONObject().put("type","disabled"))
            .put("max_tokens",128).put("stream",false);
    }

    boolean available(String key) throws IOException, JSONException {
        return request(key,"/user/balance",null,0,null).getBoolean("is_available");
    }

    String reply(String key, JSONObject payload) throws IOException, JSONException {
        byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
        JSONObject choice = request(key,"/chat/completions","application/json; charset=utf-8",
            bytes.length,out -> out.write(bytes)).getJSONArray("choices").getJSONObject(0);
        if (!"stop".equals(choice.optString("finish_reason"))) throw new JSONException("Incomplete reply");
        JSONObject message = choice.getJSONObject("message");
        Object value = message.opt("content");
        if (!(value instanceof String) || !"assistant".equals(message.optString("role")) ||
                ((String)value).trim().isEmpty()) throw new JSONException("No reply");
        return ((String)value).trim();
    }

    String transcribe(String key, SpeechUpload clip) throws IOException, JSONException {
        JSONObject response = request(key,"/v1/tools/asr",clip.type(),clip.length(),out -> clip.write(out,this::check));
        Object text = response.opt("text");
        if (!(text instanceof String)) throw new JSONException("Invalid transcript");
        return ((String)text).trim();
    }

    static final class Rejected extends IOException {
        final int status;
        Rejected(int status) { this.status = status; }
    }

    // Do not expose raw network exceptions or API error bodies to the page.
    static String problem(Exception error) {
        if (error instanceof Rejected) {
            switch (((Rejected)error).status) {
                case 401: case 403: return "密钥无效或没有权限，请重新配置。";
                case 402: return "DeepSeek 余额不足，充值后可重试。";
                case 408: case 504: return "等待回复超时，请重试。";
                case 429: case 503: return "DeepSeek 暂时繁忙，请稍后重试。";
                default: return "DeepSeek 未能处理这次请求，请稍后重试。";
            }
        }
        if (error instanceof SocketTimeoutException) return "连接超时，请重试。";
        if (error instanceof IOException) return "连接不上 DeepSeek，请检查网络后重试。";
        if (error instanceof JSONException) return "没有收到完整回复，请重试。";
        return "无法读取密钥，请重新配置。";
    }

    static String speechProblem(Exception error) {
        if (error instanceof Rejected) {
            switch (((Rejected)error).status) {
                case 400: case 413: return "这段录音无法识别，请尝试重录一段短一些的回答。";
                case 408: case 504: return "语音识别超时，请重试。";
            }
        }
        if (error instanceof JSONException) return "没有收到识别结果，请重试。";
        return problem(error);
    }

    interface Transport { HttpsURLConnection open(String address) throws IOException; }
    private final Transport transport;

    DeepSeekApi() { this(address -> (HttpsURLConnection)new URL(address).openConnection()); }
    DeepSeekApi(Transport transport) { this.transport = transport; }

    private void check() throws InterruptedIOException {
        if (cancelled || Thread.currentThread().isInterrupted()) throw new InterruptedIOException();
    }

    private interface Body { void write(OutputStream out) throws IOException; }

    private JSONObject request(String key, String endpoint, String type, int length, Body body)
            throws IOException, JSONException {
        if (!validKey(key)) throw new Rejected(401);
        check();
        HttpsURLConnection net = transport.open(BASE + endpoint);
        active = net;
        try {
            check();
            net.setInstanceFollowRedirects(false);
            net.setUseCaches(false);
            net.setConnectTimeout(8000);
            net.setReadTimeout(body == null ? 10000 : endpoint.equals("/v1/tools/asr") ? 40000 : 22000);
            net.setRequestProperty("Authorization","Bearer " + key);
            net.setRequestProperty("Accept","application/json");
            if (body != null) {
                net.setRequestMethod("POST");
                net.setRequestProperty("Content-Type",type);
                net.setDoOutput(true);
                net.setFixedLengthStreamingMode(length);
                check();
                try (OutputStream out = net.getOutputStream()) { check(); body.write(out); }
            }
            check();
            int code = net.getResponseCode();
            if (code != 200) throw new Rejected(code);
            try (InputStream in = net.getInputStream()) {
                ByteArrayOutputStream data = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    check();
                    if (data.size()+count > 65536) throw new JSONException("Reply too large");
                    data.write(buffer,0,count);
                }
                return new JSONObject(new String(data.toByteArray(),StandardCharsets.UTF_8));
            }
        } finally {
            active = null;
            net.disconnect();
        }
    }

    void cancel() {
        cancelled = true;
        HttpsURLConnection net = active;
        if (net != null) new Thread(net::disconnect,"cancel-chat").start();
    }
}
