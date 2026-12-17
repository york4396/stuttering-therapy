package local.manmanshuo.practice;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.nio.file.Files;
import java.nio.file.Path;
import static org.junit.Assert.*;

public class LegacyCleanupTest {
    @Rule public TemporaryFolder sandbox = new TemporaryFolder();

    private Path file(String name) throws Exception {
        Path path = sandbox.getRoot().toPath().resolve(name);
        Files.createDirectories(path.getParent());
        return Files.write(path,new byte[]{1,2,3});
    }

    @Test public void removesOnlyLegacyPrivateModelsAndInstalledPackagesEvenOnRepeatedStarts() throws Exception {
        Path[] obsolete = {
            file("no_backup/qwen3-06b-bf1aba9c.litertlm"), file("no_backup/qwen3-06b.part"),
            file("cache/qwen3-cache/weights"), file("cache/qwen3-cache/runtime/cpu/page"),
            file("cache/verified-updates/android-12.apk"), file("cache/verified-updates/android-15.apk")
        };
        Path[] keep = {
            file("no_backup/recording.wav"), file("no_backup/other.part"),
            file("shared_prefs/online-chat.xml"), file("app_webview/Default/Local Storage/history"),
            file("cache/other/clip.wav"), file("cache/verified-updates/android-16.apk"),
            file("cache/verified-updates/unrelated.apk"), file("Downloads/android-12.apk")
        };
        Path root = sandbox.getRoot().toPath();
        Files.createSymbolicLink(root.resolve("cache/qwen3-cache/other"),root.resolve("cache/other"));
        for (int i=0;i<2;i++) {
            LegacyCleanup.run(root.resolve("no_backup").toFile(),root.resolve("cache").toFile(),15);
            for (Path path : obsolete) assertFalse(Files.exists(path));
            assertFalse(Files.exists(root.resolve("cache/qwen3-cache")));
            for (Path path : keep) assertArrayEquals(new byte[]{1,2,3},Files.readAllBytes(path));
        }
    }
}
