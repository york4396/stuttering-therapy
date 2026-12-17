package local.manmanshuo.practice;

import java.io.File;
import java.nio.file.Files;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Idempotent, app-private migration. Never scan recordings, WebView data or public downloads. */
final class LegacyCleanup {
    private static final Pattern INSTALLER = Pattern.compile("android-([1-9][0-9]{0,8})[.]apk");

    private LegacyCleanup() {}

    static void run(File storage, File cache, int version) {
        // The speech models were APK assets. Only Qwen stored weights outside the APK.
        if (storage != null) {
            new File(storage,"qwen3-06b-bf1aba9c.litertlm").delete();
            new File(storage,"qwen3-06b.part").delete();
        }
        if (cache == null) return;
        deleteModelCache(new File(cache,"qwen3-cache"));

        // A manual upgrade may leave a verified installer containing the old ASR model.
        File updates = new File(cache,"verified-updates");
        if (Files.isSymbolicLink(updates.toPath())) return;
        File[] installers = updates.listFiles();
        if (installers == null) return;
        for (File file : installers) {
            Matcher name = INSTALLER.matcher(file.getName());
            if (name.matches() && Integer.parseInt(name.group(1)) <= version && file.isFile()) file.delete();
        }
    }

    private static void deleteModelCache(File path) {
        if (!Files.isSymbolicLink(path.toPath())) {
            File[] children = path.listFiles();
            if (children != null) for (File child : children) deleteModelCache(child);
        }
        path.delete();
    }
}
