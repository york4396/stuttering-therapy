package local.manmanshuo.practice;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.cert.Certificate;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.net.ssl.HttpsURLConnection;
import static org.junit.Assert.*;

public class DeepSeekApiTest {
    private static final String TEST_KEY = "sk-" + "test-credential-only";
    private static final String HISTORY = "[{\"mine\":false,\"text\":\"去哪儿？\"},"
        + "{\"mine\":true,\"text\":\"苏州。\",\"note\":\"私密笔记\"},{\"mine\":false,\"text\":\"和谁去？\"}]";
    private static final String ANSWER = "改去杭州，和小林。";

    private static class Fake extends HttpsURLConnection {
        final ByteArrayOutputStream output = new ByteArrayOutputStream();
        final String response;
        final int status;
        boolean disconnected;
        Fake(String endpoint, int status, String response) throws Exception {
            super(new URL("https://api.deepseek.com"+endpoint));
            this.response = response;
            this.status = status;
        }
        DeepSeekApi api() {
            return new DeepSeekApi(address -> {
                assertEquals(url.toString(),address);
                return this;
            });
        }
        @Override public void connect() {}
        @Override public void disconnect() { disconnected = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public String getCipherSuite() { return null; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        @Override public ByteArrayOutputStream getOutputStream() { return output; }
        @Override public int getResponseCode() { return status; }
        @Override public InputStream getInputStream() {
            if (status!=200) fail("An API error body can include private data");
            return new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));
        }
    }

    @Test public void verifiesKeyWithoutSendingPracticeOrGeneratingText() throws Exception {
        for (boolean available : new boolean[]{true,false}) {
            Fake req = new Fake("/user/balance",200,"{\"is_available\":"+available+"}");
            assertEquals(available,req.api().available(TEST_KEY));
            assertEquals("GET",req.getRequestMethod());
            assertEquals("Bearer "+TEST_KEY,req.getRequestProperty("Authorization"));
            assertEquals(0,req.output.size());
            assertFalse(req.getInstanceFollowRedirects());
            assertFalse(req.getUseCaches());
            assertTrue(req.disconnected);
        }
    }

    @Test public void sendsOnlyOnlineDialogueInOrderAndReadsOnlyAssistantText() throws Exception {
        Fake req = new Fake("/chat/completions",200,
            "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"role\":\"assistant\",\"content\":\"周末出发吗？\",\"reasoning_content\":\"不要显示\"}}]}");
        JSONObject payload = DeepSeekApi.payload("场景：出游。你是朋友",HISTORY,ANSWER,false);
        assertEquals("周末出发吗？",req.api().reply(TEST_KEY,payload));
        assertEquals("POST",req.getRequestMethod());
        assertEquals("Bearer "+TEST_KEY,req.getRequestProperty("Authorization"));
        assertFalse(req.getInstanceFollowRedirects());
        assertTrue(req.disconnected);
        String body = req.output.toString("UTF-8");
        assertFalse(body.contains("私密笔记"));
        assertFalse(body.contains(TEST_KEY));
        JSONObject sent = new JSONObject(body);
        assertEquals("deepseek-flash",sent.getString("model"));
        assertEquals("disabled",sent.getJSONObject("thinking").getString("type"));
        assertFalse(sent.getBoolean("stream"));
        assertTrue(sent.getInt("max_tokens")<=160);
        JSONArray messages = sent.getJSONArray("messages");
        assertEquals(5,messages.length());
        String[] roles = {"system","assistant","user","assistant","user"};
        for (int i=0;i<roles.length;i++) assertEquals(roles[i],messages.getJSONObject(i).getString("role"));
        assertTrue(messages.getJSONObject(0).getString("content").contains("你是朋友"));
        assertEquals("苏州。",messages.getJSONObject(2).getString("content"));
        assertEquals(ANSWER,messages.getJSONObject(4).getString("content"));
    }

    @Test public void invalidInputsNeverReachTheService() throws Exception {
        DeepSeekApi api = new DeepSeekApi(address -> { throw new AssertionError("Unexpected request"); });
        for (String invalid : new String[]{"",TEST_KEY+"\nTest: bad","other"}) {
            assertThrows(DeepSeekApi.Rejected.class,()->api.available(invalid));
        }
        api.cancel();
        assertThrows(InterruptedIOException.class,()->api.available(TEST_KEY));
        for(String history : new String[]{"[]", "[{\"mine\":true,\"text\":\"错位\"}]", "invalid"}) {
            assertThrows(JSONException.class,()->DeepSeekApi.payload("对话",history,ANSWER,false));
        }
    }

    @Test public void redirectsAndErrorsAreNotFollowedOrEchoed() throws Exception {
        for (int status : new int[]{302,401,402,429,500,503}) {
            Fake req = new Fake("/user/balance",status,"raw server data");
            DeepSeekApi.Rejected error = assertThrows(DeepSeekApi.Rejected.class,()->req.api().available(TEST_KEY));
            assertTrue(req.disconnected);
            assertFalse(req.getInstanceFollowRedirects());
            assertEquals(status,error.status);
            String description = DeepSeekApi.problem(error);
            assertFalse(description.contains("raw"));
            if(status==401)assertTrue(description.contains("密钥"));
            if(status==402)assertTrue(description.contains("余额"));
        }
        assertFalse(DeepSeekApi.problem(new IOException(TEST_KEY)).contains(TEST_KEY));
    }

    @Test public void truncatedEmptyOrInvalidRepliesAreRejected() throws Exception {
        for(String body : new String[]{"{}","not json",
            "{\"choices\":[{\"finish_reason\":\"length\",\"message\":{\"role\":\"assistant\",\"content\":\"等一\"}}]}",
            "{\"choices\":[{\"finish_reason\":\"stop\",\"message\":{\"role\":\"assistant\",\"content\":null}}]}"}) {
            Fake req = new Fake("/chat/completions",200,body);
            assertThrows(JSONException.class,()->req.api().reply(TEST_KEY,new JSONObject()));
            assertTrue(req.disconnected);
        }
    }

    @Test public void credentialSurvivesReloadOnlyWithTheSameWrappingKey() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        SecretKey device = generator.generateKey();
        String encrypted = ChatKey.encrypt(device,TEST_KEY);
        assertFalse(encrypted.contains(TEST_KEY));
        assertNotEquals(encrypted,ChatKey.encrypt(device,TEST_KEY));
        assertEquals(TEST_KEY,ChatKey.decrypt(device,encrypted));
        assertThrows(GeneralSecurityException.class,()->ChatKey.decrypt(generator.generateKey(),encrypted));
        assertThrows(GeneralSecurityException.class,()->ChatKey.decrypt(device,""));
    }
}
