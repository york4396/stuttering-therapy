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
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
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

    @Test public void speechUsesOnlyOneBoundedWavAndReturnsTheTranscription() throws Exception {
        for (int rate : new int[]{8000,16000,44100,48000}) {
            Fake req = new Fake("/v1/tools/asr",200,"{\"text\":\" 我、我周五去。 \",\"duration_ms\":1000}");
            short[] recording = new short[rate+10];
            java.util.Arrays.fill(recording,0,rate,(short)-1234);
            java.util.Arrays.fill(recording,rate,recording.length,(short)555);
            SpeechUpload clip = new SpeechUpload(recording,rate,rate);
            assertEquals("我、我周五去。",req.api().transcribe(TEST_KEY,clip));
            assertEquals("POST",req.getRequestMethod());
            assertEquals("Bearer "+TEST_KEY,req.getRequestProperty("Authorization"));
            assertFalse(req.getInstanceFollowRedirects());
            assertTrue(req.disconnected);
            assertEquals(clip.length(),req.output.size());
            String type = req.getRequestProperty("Content-Type");
            assertTrue(type.startsWith("multipart/form-data; boundary="));
            String boundary = type.substring(type.indexOf('=')+1);
            String body = req.output.toString("ISO-8859-1");
            assertTrue(body.startsWith("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\nContent-Type: audio/wav\r\n\r\nRIFF"));
            assertFalse(body.contains(TEST_KEY));
            int start = body.indexOf("RIFF");
            ByteBuffer wav = ByteBuffer.wrap(req.output.toByteArray()).order(ByteOrder.LITTLE_ENDIAN);
            int hz = Math.min(16000,rate);
            assertEquals("WAVEfmt ",body.substring(start+8,start+16));
            assertEquals(36+2*hz,wav.getInt(start+4));
            assertEquals(1,wav.getShort(start+20));
            assertEquals(1,wav.getShort(start+22));
            assertEquals(hz,wav.getInt(start+24));
            assertEquals(16,wav.getShort(start+34));
            assertEquals("data",body.substring(start+36,start+40));
            assertEquals(hz*2,wav.getInt(start+40));
            for (int j=0;j<hz;j++) assertEquals(-1234,wav.getShort(start+44+2*j));
            assertEquals("\r\n--"+boundary+"--\r\n",body.substring(start+44+2*hz));
        }
    }

    @Test public void twoMinuteSpeechFitsAndCancellationStopsTheWrite() throws Exception {
        short[] pcm = new short[48000*120];
        SpeechUpload clip = new SpeechUpload(pcm,pcm.length,48000);
        assertTrue(clip.length()<8*1024*1024);
        assertTrue(clip.length()>16000*120*2);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertThrows(InterruptedIOException.class,()->clip.write(out,()->{
            if (out.size()>16384) throw new InterruptedIOException();
        }));
        assertTrue(out.size()<clip.length());
        out.reset();
        clip.write(out,()->{});
        assertEquals(clip.length(),out.size());
        // The last, partially filled interval must not read the unused tail of a clip.
        SpeechUpload uneven = new SpeechUpload(new short[]{4,6,9,10},4,44100);
        out.reset();
        uneven.write(out,()->{});
        assertEquals(uneven.length(),out.size());
        assertThrows(IllegalArgumentException.class,()->new SpeechUpload(pcm,0,16000));
        assertThrows(IllegalArgumentException.class,()->new SpeechUpload(pcm,16000*120+1,16000));
        assertThrows(IllegalArgumentException.class,()->new SpeechUpload(pcm,1,0));
    }

    @Test public void speechRejectsInvalidResponsesAndNeverUsesRawErrorBodies() throws Exception {
        SpeechUpload clip = new SpeechUpload(new short[]{1,2,3},3,16000);
        for(int code : new int[]{301,400,401,402,408,413,429,503,504}) {
            Fake req = new Fake("/v1/tools/asr",code,"private");
            Exception e = assertThrows(DeepSeekApi.Rejected.class,()->req.api().transcribe(TEST_KEY,clip));
            assertFalse(DeepSeekApi.speechProblem(e).contains("private"));
            assertFalse(req.getInstanceFollowRedirects());
            assertTrue(req.disconnected);
        }
        for (String body : new String[]{"{}","{\"text\":null}","{\"text\":[1]}"}) {
            Fake req = new Fake("/v1/tools/asr",200,body);
            assertThrows(JSONException.class,()->req.api().transcribe(TEST_KEY,clip));
        }
        DeepSeekApi api = new DeepSeekApi(address -> { throw new AssertionError("Unexpected call"); });
        assertThrows(DeepSeekApi.Rejected.class,()->api.transcribe("",clip));
        api.cancel();
        assertThrows(InterruptedIOException.class,()->api.transcribe(TEST_KEY,clip));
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
