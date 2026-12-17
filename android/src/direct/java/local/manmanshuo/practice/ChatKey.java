package local.manmanshuo.practice;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Only the sealed API credential is persisted. The wrapping key stays in Android Keystore. */
final class ChatKey {
    private static final String ALIAS = "manmanshuo.chat.v1";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final String STORE = "AndroidKeyStore";
    private final SharedPreferences prefs;

    ChatKey(Context context) {
        prefs = context.getSharedPreferences("online-chat",Context.MODE_PRIVATE);
    }

    boolean present() { return prefs.contains(ALIAS); }
    void clear() { prefs.edit().remove(ALIAS).apply(); }
    void save(String sealed) { prefs.edit().putString(ALIAS,sealed).apply(); }

    private static SecretKey deviceKey(boolean create) throws GeneralSecurityException {
        KeyStore store = KeyStore.getInstance(STORE);
        try { store.load(null); }
        catch (java.io.IOException e) { throw new GeneralSecurityException(e); }
        SecretKey key = (SecretKey)store.getKey(ALIAS,null);
        if (key != null) return key;
        if (!create) throw new GeneralSecurityException();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,STORE);
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }

    String read() throws GeneralSecurityException {
        return decrypt(deviceKey(false),prefs.getString(ALIAS,""));
    }
    String seal(String key) throws GeneralSecurityException {
        return encrypt(deviceKey(true),key);
    }

    static String encrypt(SecretKey device, String key) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE,device);
        byte[] nonce = cipher.getIV();
        if (nonce.length != 12) throw new GeneralSecurityException();
        byte[] sealed = cipher.doFinal(key.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(ByteBuffer.allocate(nonce.length+sealed.length)
            .put(nonce).put(sealed).array());
    }

    static String decrypt(SecretKey device, String value) throws GeneralSecurityException {
        byte[] data = Base64.getDecoder().decode(value);
        if (data.length < 28) throw new GeneralSecurityException();
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE,device,new GCMParameterSpec(128,data,0,12));
        return new String(cipher.doFinal(data,12,data.length-12),StandardCharsets.UTF_8);
    }
}
