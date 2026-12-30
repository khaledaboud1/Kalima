package com.kalima.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;
import java.util.Calendar;
import java.util.concurrent.ConcurrentLinkedQueue;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int PICK_IMAGE = 10;
    private static final int REQUEST_AUDIO = 20;
    private static final int REQUEST_NOTIFICATIONS = 21;
    static final String PREFS = "kalima_reminder";
    static final String CHANNEL = "learning_reminders";
    private WebView webView;
    private TextToSpeech speech;
    private volatile boolean speechReady;
    private ValueCallback<Uri[]> imageCallback;
    private android.webkit.PermissionRequest pendingAudioRequest;
    private static final int MIC_RATE = 16000;
    private final ConcurrentLinkedQueue<String> micChunks = new ConcurrentLinkedQueue<>();
    private AudioRecord audioRecord;
    private Thread micThread;
    private volatile boolean micRunning;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.rgb(250, 244, 231));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(250, 244, 231));
        container.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(container);
        setupReminderChannel();
        scheduleReminder();
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
        }

        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(lightBars, lightBars);
            }
            container.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
            container.requestApplyInsets();
        } else {
            getWindow().setStatusBarColor(Color.rgb(250, 244, 231));
            getWindow().setNavigationBarColor(Color.rgb(250, 244, 231));
            int visibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) visibility |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(visibility);
        }

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setTextZoom(100);
        if (Build.VERSION.SDK_INT >= 33) settings.setAlgorithmicDarkeningAllowed(false);

        speech = new TextToSpeech(getApplicationContext(), status -> {
            if (status == TextToSpeech.SUCCESS && speech != null) {
                int language = speech.setLanguage(Locale.US);
                speechReady = language != TextToSpeech.LANG_MISSING_DATA
                        && language != TextToSpeech.LANG_NOT_SUPPORTED;
            }
        });
        webView.addJavascriptInterface(new SpeechBridge(), "KalimaAndroid");
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!HOST.equals(uri.getHost())) return null;
                if (!isAppUrl(uri)) return missingAsset();
                String assetPath = uri.getPath();
                if (assetPath == null || assetPath.equals("/")) assetPath = "/index.html";
                if (!(assetPath.equals("/index.html") || assetPath.startsWith("/css/")
                        || assetPath.startsWith("/js/")) || assetPath.contains("..")
                        || assetPath.contains("\\")) return missingAsset();
                try {
                    WebResourceResponse response = new WebResourceResponse(
                            mimeType(assetPath), "UTF-8", getAssets().open("www" + assetPath));
                    response.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                            "default-src 'self'; script-src 'self' 'unsafe-inline'; "
                                    + "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                                    + "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; "
                                    + "connect-src https: wss:; media-src 'self' data: blob: https:; "
                                    + "frame-src 'none'; object-src 'none'; base-uri 'none'"));
                    return response;
                } catch (IOException error) {
                    return missingAsset();
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (isAppUrl(request.getUrl())) return false;
                if (request.isForMainFrame()) openExternal(request.getUrl());
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean audioOnly = true;
                    for (String resource : request.getResources()) {
                        if (!android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) audioOnly = false;
                    }
                    if (!audioOnly) {
                        request.deny();
                        return;
                    }
                    if (Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                        return;
                    }
                    if (pendingAudioRequest != null) {
                        try { pendingAudioRequest.deny(); } catch (Exception ignored) {}
                    }
                    pendingAudioRequest = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_AUDIO);
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (imageCallback != null) imageCallback.onReceiveValue(null);
                imageCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                try {
                    startActivityForResult(intent, PICK_IMAGE);
                } catch (ActivityNotFoundException error) {
                    imageCallback.onReceiveValue(null);
                    imageCallback = null;
                    Toast.makeText(MainActivity.this, R.string.image_picker_missing, Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        webView.loadUrl(HOME);
    }

    private boolean isAppUrl(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private void openExternal(Uri uri) {
        if (!("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException error) {
            Toast.makeText(this, R.string.browser_missing, Toast.LENGTH_SHORT).show();
        }
    }

    private void setupReminderChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(new NotificationChannel(
                CHANNEL, "تذكيرات التعلم", NotificationManager.IMPORTANCE_DEFAULT));
    }

    private void scheduleReminder() {
        AlarmManager alarms = (AlarmManager) getSystemService(ALARM_SERVICE);
        if (alarms == null) return;
        Intent intent = new Intent(this, ReminderReceiver.class);
        PendingIntent pending = PendingIntent.getBroadcast(this, 41, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("enabled", true)) {
            alarms.cancel(pending);
            return;
        }
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, 12);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_YEAR, 1);
        alarms.setInexactRepeating(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), AlarmManager.INTERVAL_DAY, pending);
    }

    private void refreshProfileIfOpen() {
        if (webView == null) return;
        webView.evaluateJavascript("if (window.App && App.tab === 'profile' && typeof App.refresh === 'function') App.refresh();", null);
    }

    private static WebResourceResponse missingAsset() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mimeType(String filename) {
        if (filename.endsWith(".html")) return "text/html";
        if (filename.endsWith(".css")) return "text/css";
        if (filename.endsWith(".js")) return "text/javascript";
        if (filename.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_NOTIFICATIONS) {
            if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("enabled", true)) scheduleReminder();
            refreshProfileIfOpen();
            return;
        }
        if (requestCode != REQUEST_AUDIO || pendingAudioRequest == null) return;
        android.webkit.PermissionRequest request = pendingAudioRequest;
        pendingAudioRequest = null;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED
                && (Build.VERSION.SDK_INT < 23 || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        try {
            if (granted) request.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else request.deny();
        } catch (Exception ignored) {}
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_IMAGE && imageCallback != null) {
            Uri image = data == null ? null : data.getData();
            imageCallback.onReceiveValue(resultCode == RESULT_OK && image != null ? new Uri[]{image} : null);
            imageCallback = null;
        }
    }

    @Override
    // Legacy fallback only; API 33+ uses OnBackInvokedDispatcher in onCreate.
    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        webView.evaluateJavascript("(() => {"
                + "const modal = document.getElementById('modal');"
                + "if (modal && !modal.classList.contains('hidden')) { closeModal(); return true; }"
                + "const lesson = document.getElementById('lesson');"
                + "if (lesson && !lesson.classList.contains('hidden')) { Lesson.close(); return true; }"
                + "if (document.querySelector('.source-menu.open')) { App.closeSourceMenus(); return true; }"
                + "if (window.App && App.tab !== 'learn') { App.go('learn'); return true; }"
                + "return false; })()", result -> {
            if (!"true".equals(result)) finish();
        });
    }

    @Override
    protected void onPause() {
        webView.evaluateJavascript("if (typeof Fish !== 'undefined') Fish.cancel();", null);
        webView.onPause();
        if (speech != null) speech.stop();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        scheduleReminder();
        refreshProfileIfOpen();
    }

    @Override
    protected void onDestroy() {
        speechReady = false;
        stopMicCapture();
        if (pendingAudioRequest != null) {
            try { pendingAudioRequest.deny(); } catch (Exception ignored) {}
            pendingAudioRequest = null;
        }
        if (imageCallback != null) imageCallback.onReceiveValue(null);
        if (speech != null) { speech.stop(); speech.shutdown(); }
        if (webView != null) {
            webView.removeJavascriptInterface("KalimaAndroid");
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }

    boolean hasMicPermission() {
        return Build.VERSION.SDK_INT < 23
                || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    boolean startMicCapture() {
        if (!hasMicPermission()) return false;
        stopMicCapture();
        micChunks.clear();
        int minimum = AudioRecord.getMinBufferSize(MIC_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int bufferSize = Math.max(Math.max(minimum, 4096), 1600);
        AudioRecord recorder = null;
        try {
            recorder = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, MIC_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferSize);
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                recorder.release();
                recorder = new AudioRecord(MediaRecorder.AudioSource.MIC, MIC_RATE,
                        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, bufferSize);
            }
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                recorder.release();
                return false;
            }
            recorder.startRecording();
            if (recorder.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                recorder.release();
                return false;
            }
        } catch (Exception error) {
            if (recorder != null) {
                try { recorder.release(); } catch (Exception ignored) {}
            }
            return false;
        }
        final AudioRecord active = recorder;
        audioRecord = active;
        micRunning = true;
        micThread = new Thread(() -> {
            byte[] buffer = new byte[1600];
            while (micRunning && audioRecord == active) {
                int read;
                try { read = active.read(buffer, 0, buffer.length); }
                catch (Exception error) { break; }
                if (read > 0) {
                    byte[] chunk = read == buffer.length ? buffer.clone() : java.util.Arrays.copyOf(buffer, read);
                    micChunks.add(Base64.encodeToString(chunk, Base64.NO_WRAP));
                    while (micChunks.size() > 24) micChunks.poll();
                } else if (read < 0) {
                    break;
                }
            }
        }, "kalima-mic");
        micThread.start();
        return true;
    }

    void stopMicCapture() {
        micRunning = false;
        final AudioRecord recorder = audioRecord;
        audioRecord = null;
        if (recorder != null) {
            try { recorder.stop(); } catch (Exception ignored) {}
        }
        Thread thread = micThread;
        micThread = null;
        if (thread != null && thread != Thread.currentThread()) {
            try { thread.join(300); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
        }
        if (recorder != null) {
            try { recorder.release(); } catch (Exception ignored) {}
        }
        micChunks.clear();
    }

    public final class SpeechBridge {
        @JavascriptInterface
        public boolean hasMicPermission() {
            return MainActivity.this.hasMicPermission();
        }

        @JavascriptInterface
        public void requestMicPermission() {
            if (MainActivity.this.hasMicPermission()) return;
            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_AUDIO));
        }

        @JavascriptInterface
        public boolean startMicCapture() {
            return MainActivity.this.startMicCapture();
        }

        @JavascriptInterface
        public String readMicChunk() {
            return micChunks.poll();
        }

        @JavascriptInterface
        public void stopMicCapture() {
            MainActivity.this.stopMicCapture();
        }

        @JavascriptInterface
        public boolean speak(String text, float rate) {
            return speakWith(text, rate, 1.05f, "en-US", "kalima-word");
        }

        /* نطق قصير لرفيق بالعربية (أو أي لغة) مع سرعة ونبرة حسب الصوت المختار */
        @JavascriptInterface
        public boolean speakText(String text, float rate, float pitch, String lang) {
            return speakWith(text, rate, pitch, lang, "kalima-voice");
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(() -> { if (speech != null) speech.stop(); });
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return Build.VERSION.SDK_INT < 33
                    || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }

        /* تفعيل/تعطيل التذكير اليومي من إعدادات التطبيق */
        @JavascriptInterface
        public void setReminders(boolean enabled) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("enabled", enabled).apply();
            scheduleReminder();
            if (enabled && !hasNotificationPermission()) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS));
            }
        }

        /* مزامنة حالة المفتاح عند فتح التطبيق دون طلب إذن جديد */
        @JavascriptInterface
        public void applyReminders(boolean enabled) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("enabled", enabled).apply();
            scheduleReminder();
        }

        @JavascriptInterface
        public void noteLearningState(boolean remaining, String day) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putBoolean("remaining", remaining)
                    .putString("lastUseDay", day == null ? "" : day)
                    .apply();
            scheduleReminder();
        }
    }

    private boolean speakWith(String text, float rate, float pitch, String lang, String utteranceId) {
        final TextToSpeech tts = speech;
        if (!speechReady || tts == null || text == null || text.trim().isEmpty()
                || text.length() > TextToSpeech.getMaxSpeechInputLength()) return false;
        Locale locale = Locale.US;
        if (lang != null && lang.toLowerCase(Locale.ROOT).startsWith("ar")) locale = new Locale("ar");
        int available;
        try {
            available = tts.isLanguageAvailable(locale);
        } catch (Exception error) {
            return false;
        }
        if (available == TextToSpeech.LANG_MISSING_DATA || available == TextToSpeech.LANG_NOT_SUPPORTED) return false;
        final Locale useLocale = locale;
        float speed = Math.max(0.5f, Math.min(2.2f, rate > 0 ? rate : 1f));
        float tone = Math.max(0.5f, Math.min(2.0f, pitch > 0 ? pitch : 1f));
        runOnUiThread(() -> {
            if (!speechReady || speech == null) return;
            int res = speech.setLanguage(useLocale);
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) return;
            speech.setSpeechRate(speed);
            speech.setPitch(tone);
            speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
        });
        return true;
    }
}
