package local.manmanshuo.practice;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;

/** Downloads only this project's published APK. Receives no URL or credentials from the WebView. */
final class ReleaseDownload {
    static final int MAX_APK = 160 * 1024 * 1024;
    static final String NAME = "manmanshuo.apk";
    interface Progress { void changed(int percent); }
    static final class Rejected extends IOException {
        Rejected(String reason) { super(reason); }
    }
    static final class Release {
        final int version;
        final long size;
        final String url, digest;
        Release(int version, long size, String url, String digest) {
            this.version = version;
            this.size = size;
            this.url = url;
            this.digest = digest;
        }
    }
    volatile boolean cancelled;

    static Release parse(String json, int installed) throws JSONException, Rejected {
        JSONObject data = new JSONObject(json);
        String tag = data.getString("tag_name");
        if (data.getBoolean("draft") || data.getBoolean("prerelease") || !tag.matches("android-[1-9][0-9]{0,8}")) {
            throw new Rejected("版本信息无效，已停止更新。");
        }
        int version = Integer.parseInt(tag.substring("android-".length()));
        if (version <= installed) return null;
        JSONArray assets = data.getJSONArray("assets");
        String expected = BuildConfig.RELEASE_BASE + tag + "/" + NAME;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject file = assets.getJSONObject(i);
            if (!NAME.equals(file.optString("name"))) continue;
            long size = file.getLong("size");
            String hash = file.getString("digest");
            if (!"uploaded".equals(file.optString("state")) || size <= 0 || size > MAX_APK ||
                !expected.equals(file.getString("browser_download_url")) || !hash.matches("sha256:[0-9a-f]{64}")) {
                throw new Rejected("新版安装包信息不完整，请稍后重试。");
            }
            return new Release(version, size, expected, hash.substring(7));
        }
        throw new Rejected("新版还未上传完成，请稍后重试。");
    }

    static boolean allowed(URL url) {
        if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
                (url.getPort() != -1 && url.getPort() != 443)) return false;
        String host = url.getHost();
        return "api.github.com".equals(host) || "github.com".equals(host) ||
            "release-assets.githubusercontent.com".equals(host) || "objects.githubusercontent.com".equals(host);
    }

    private void checkCancelled() throws InterruptedIOException {
        if (cancelled || Thread.currentThread().isInterrupted()) throw new InterruptedIOException();
    }

    private HttpsURLConnection open(String address, String accept) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop <= 5; hop++) {
            checkCancelled();
            if (!allowed(url)) throw new Rejected("更新地址校验失败。");
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("User-Agent", "Manmanshuo-Android");
            connection.setRequestProperty("Accept", accept);
            connection.setRequestProperty("Accept-Encoding", "identity");
            try {
                int code = connection.getResponseCode();
                if (code == 200) return connection;
                if (code == 403 || code == 429) throw new Rejected("更新服务暂时限制了请求，请稍后重试。");
                String location = connection.getHeaderField("Location");
                if (code < 300 || code >= 400 || location == null) throw new IOException("Update HTTP " + code);
                url = new URL(url, location);
            } catch (IOException | RuntimeException e) {
                connection.disconnect();
                throw e;
            }
            connection.disconnect();
        }
        throw new Rejected("更新地址重定向过多。");
    }

    Release latest() throws IOException, JSONException {
        HttpsURLConnection connection = open(BuildConfig.RELEASE_API,"application/vnd.github+json");
        try (InputStream stream = connection.getInputStream(); ByteArrayOutputStream data = new ByteArrayOutputStream()) {
            byte[] bytes = new byte[8192];
            int n;
            while ((n = stream.read(bytes)) != -1) {
                checkCancelled();
                if (data.size() + n > 512 * 1024) throw new Rejected("版本信息过大，已取消更新。");
                data.write(bytes,0,n);
            }
            return parse(new String(data.toByteArray(), StandardCharsets.UTF_8), BuildConfig.VERSION_CODE);
        } finally {
            connection.disconnect();
        }
    }

    void download(Release release, File part, Progress progress) throws Exception {
        HttpsURLConnection connection = open(release.url, "application/octet-stream");
        try (InputStream stream = new BufferedInputStream(connection.getInputStream())) {
            copyChecked(release, stream, part, progress);
        } finally {
            connection.disconnect();
        }
    }

    boolean validCache(Release release, File apk) throws Exception {
        if (!apk.isFile() || apk.length() != release.size) return false;
        try (InputStream in = new FileInputStream(apk)) {
            copyChecked(release,in,null,n -> {});
            return true;
        } catch (Rejected e) {
            return false;
        }
    }

    void copyChecked(Release release, InputStream in, File part, Progress progress) throws Exception {
        MessageDigest sha = MessageDigest.getInstance("SHA-256");
        long received = 0;
        int reported = -1;
        // A cache hit needs the same size and digest checks without a second copy.
        try (FileOutputStream out = part == null ? null : new FileOutputStream(part)) {
            byte[] bytes = new byte[65536];
            int n;
            while ((n = in.read(bytes)) != -1) {
                checkCancelled();
                received += n;
                if (received > release.size) throw new Rejected("安装包大小异常，已停止更新。");
                if (out != null) out.write(bytes, 0, n);
                sha.update(bytes,0,n);
                int percent = (int) (100L * received / release.size);
                if (percent != reported) {
                    reported = percent;
                    progress.changed(percent);
                }
            }
        }
        checkCancelled();
        if (received != release.size || !hex(sha.digest()).equals(release.digest)) {
            throw new Rejected("下载不完整或校验失败，请重新更新。");
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder();
        for (byte value : bytes) result.append(String.format(Locale.US, "%02x", value & 255));
        return result.toString();
    }
}
