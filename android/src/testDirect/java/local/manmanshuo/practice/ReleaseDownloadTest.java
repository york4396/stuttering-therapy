package local.manmanshuo.practice;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InterruptedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.junit.Assert.*;

public class ReleaseDownloadTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();
    private static final String HASH = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; // abc
    private static final String URL = BuildConfig.RELEASE_BASE + "android-6/manmanshuo.apk";

    private JSONObject release() throws Exception {
        JSONObject apk = new JSONObject().put("name","manmanshuo.apk").put("size",3)
            .put("browser_download_url",URL).put("state","uploaded").put("digest","sha256:" + HASH);
        return new JSONObject().put("tag_name","android-6").put("draft",false).put("prerelease",false)
            .put("assets",new JSONArray().put(apk));
    }

    @Test public void onlyNewerVersionsAreDownloaded() throws Exception {
        String json = release().toString();
        assertNull(ReleaseDownload.parse(json,6));
        assertNull(ReleaseDownload.parse(json,7));
        ReleaseDownload.Release latest = ReleaseDownload.parse(json,5);
        assertEquals(6,latest.version);
        assertEquals(3,latest.size);
        assertEquals(URL,latest.url);
        assertEquals(HASH,latest.digest);
    }

    @Test public void rejectsUnexpectedVersionsAndFiles() throws Exception {
        for (Object[] change : new Object[][]{
            {"draft",true},{"prerelease",true},{"tag_name","android-006"},
            {"tag_name","android-6/beta"},{"tag_name","android-9999999999999"},
            {"assets",new JSONArray()}
        }) {
            JSONObject data = release().put((String)change[0],change[1]);
            assertThrows(ReleaseDownload.Rejected.class,() -> ReleaseDownload.parse(data.toString(),5));
        }
        for (Object[] change : new Object[][]{
            {"name","another.apk"},{"size",0},{"size",ReleaseDownload.MAX_APK+1},
            {"state","new"},{"digest","md5:"+HASH},{"digest","sha256:abc"},
            {"browser_download_url",URL.replace("android-6","android-7")},
            {"browser_download_url","https://github.com/other/repo/manmanshuo.apk"}
        }) {
            JSONObject data = release();
            data.getJSONArray("assets").getJSONObject(0).put((String)change[0],change[1]);
            assertThrows(ReleaseDownload.Rejected.class,() -> ReleaseDownload.parse(data.toString(),5));
        }
    }

    @Test public void redirectsStayOnAuthorizedHosts() throws Exception {
        assertTrue(ReleaseDownload.allowed(new URL(URL)));
        assertTrue(ReleaseDownload.allowed(new URL(BuildConfig.RELEASE_API)));
        assertTrue(ReleaseDownload.allowed(new URL("https://release-assets.githubusercontent.com/path")));
        for (String url : new String[]{"http://github.com/", "https://github.com.example.org/",
            "https://user@github.com/", "https://github.com:8080/", "https://example.org/"}) {
            assertFalse(ReleaseDownload.allowed(new URL(url)));
        }
    }

    @Test public void verifiesBytesAndProgress() throws Exception {
        File part = folder.newFile();
        ReleaseDownload job = new ReleaseDownload();
        ReleaseDownload.Release info = ReleaseDownload.parse(release().toString(),5);
        List<Integer> progress = new ArrayList<>();
        byte[] content = "abc".getBytes(StandardCharsets.UTF_8);
        job.copyChecked(info,new ByteArrayInputStream(content),part,progress::add);
        assertTrue(job.validCache(info,part));
        assertArrayEquals(content,Files.readAllBytes(part.toPath()));
        assertEquals(Collections.singletonList(100),progress);
        for (String bad : new String[]{"ab","abcX","abd"}) {
            assertThrows(ReleaseDownload.Rejected.class,() -> job.copyChecked(info,
                new ByteArrayInputStream(bad.getBytes(StandardCharsets.UTF_8)),part,n -> {}));
            assertFalse(job.validCache(info,part));
        }
    }

    @Test public void cancellationStopsTheCopy() throws Exception {
        ReleaseDownload job = new ReleaseDownload();
        ReleaseDownload.Release info = ReleaseDownload.parse(release().toString(),5);
        File part = folder.newFile();
        job.cancelled = true;
        assertThrows(InterruptedIOException.class,() -> job.copyChecked(info,
            new ByteArrayInputStream(new byte[]{1,2,3}),part,n -> fail()));
        assertEquals(0,part.length());
    }
}
