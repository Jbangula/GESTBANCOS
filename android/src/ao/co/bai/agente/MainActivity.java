package ao.co.bai.agente;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String PREFS = "agente";
    private static final String KEY = "origin";
    private static final String PAUSED = "pausedAt";
    private static final long IDLE_MS = 15L * 60L * 1000L;

    private WebView web;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        route(getIntent(), false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        route(intent, true);
    }

    private void route(Intent intent, boolean fromNewIntent) {
        String incoming = urlFromIntent(intent);
        String saved = prefs.getString(KEY, "");
        if (incoming != null && !incoming.equals(saved)) {
            showSetup(null, incoming);
            return;
        }
        if (fromNewIntent && incoming != null) {
            showWeb(incoming);
            return;
        }
        if (saved != null && saved.length() > 0) {
            showWeb(saved);
            return;
        }
        showSetup(null, "");
    }

    private String urlFromIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return null;
        Uri data = intent.getData();
        if (!"agentebai".equals(data.getScheme())) return null;
        return cleanUrl(data.getQueryParameter("url"));
    }

    private String cleanUrl(String raw) {
        if (raw == null) return null;
        String url = raw.trim();
        if (url.startsWith("https://") || url.startsWith("http://")) return url;
        return null;
    }

    private void showWeb(final String origin) {
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUserAgentString(settings.getUserAgentString() + " AgenteBAIApp/1.0");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUri(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUri(Uri.parse(url));
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showSetup("Não foi possível abrir a consola. Confirme o endereço e a ligação.", origin);
                }
            }
        });
        setContentView(web);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        if (idleExpired()) {
            prefs.edit().remove(PAUSED).apply();
            openLoginAfterIdle(origin);
            return;
        }
        web.loadUrl(origin);
    }

    private boolean idleExpired() {
        long paused = prefs.getLong(PAUSED, 0);
        return paused > 0 && System.currentTimeMillis() - paused >= IDLE_MS;
    }

    private String loginUrl(String origin) {
        String base = origin.endsWith("/") ? origin.substring(0, origin.length() - 1) : origin;
        return base + "/login?motivo=inactivo";
    }

    private void openLoginAfterIdle(final String origin) {
        if (web == null) return;
        web.evaluateJavascript(
            "(function(){if(window.__agenteEndSession){window.__agenteEndSession('inactivo');return 'js';}return 'no';})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (value != null && value.contains("js")) return;
                    CookieManager.getInstance().removeAllCookies(new ValueCallback<Boolean>() {
                        @Override
                        public void onReceiveValue(Boolean ignored) {
                            runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    if (web != null) web.loadUrl(loginUrl(origin));
                                }
                            });
                        }
                    });
                }
            }
        );
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) prefs.edit().putLong(PAUSED, System.currentTimeMillis()).apply();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web == null) return;
        if (!idleExpired()) {
            prefs.edit().remove(PAUSED).apply();
            return;
        }
        String origin = prefs.getString(KEY, "");
        prefs.edit().remove(PAUSED).apply();
        if (origin != null && origin.length() > 0) openLoginAfterIdle(origin);
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) return false;
        String text = uri.toString();
        if (text.contains("redefinir-aplicacao=1")) {
            showSetup(null, prefs.getString(KEY, ""));
            return true;
        }
        String scheme = uri.getScheme();
        if ("agentebai".equals(scheme)) {
            String url = cleanUrl(uri.getQueryParameter("url"));
            if (url != null) showSetup(null, url);
            return true;
        }
        if ("http".equals(scheme) || "https".equals(scheme)) return false;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            return true;
        }
        return true;
    }

    private void showSetup(String error, String prefill) {
        web = null;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(24);
        root.setPadding(pad, dp(36), pad, pad);
        root.setBackgroundColor(Color.parseColor("#f3f8fb"));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.logo);
        logo.setAdjustViewBounds(true);
        logo.setContentDescription("Agente BAI");
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(220), ViewGroup.LayoutParams.WRAP_CONTENT);
        logoParams.bottomMargin = dp(20);
        logo.setLayoutParams(logoParams);
        logo.setBackgroundColor(Color.WHITE);

        TextView title = new TextView(this);
        title.setText("Abrir a consola");
        title.setTextColor(Color.parseColor("#0c2d74"));
        title.setTextSize(28);
        title.setTypeface(Typeface.DEFAULT_BOLD);

        TextView hint = new TextView(this);
        hint.setText("Confirme o endereço deste site antes de entrar. Use o mesmo email da consola.");
        hint.setTextColor(Color.parseColor("#5c6e86"));
        hint.setTextSize(16);
        hint.setPadding(0, dp(8), 0, dp(16));

        final EditText input = new EditText(this);
        input.setHint("https://");
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setTextColor(Color.parseColor("#0c2d74"));
        input.setHintTextColor(Color.parseColor("#5c6e86"));
        if (prefill != null) input.setText(prefill);

        root.addView(logo);
        root.addView(title);
        root.addView(hint);
        if (error != null) {
            TextView err = new TextView(this);
            err.setText(error);
            err.setTextColor(Color.parseColor("#9b2c2c"));
            err.setPadding(0, 0, 0, dp(12));
            root.addView(err);
        }
        root.addView(input);

        Button go = new Button(this);
        go.setText("Abrir consola");
        go.setAllCaps(false);
        go.setTextColor(Color.WHITE);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#0c2d74"));
        bg.setCornerRadius(dp(24));
        go.setBackground(bg);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        params.topMargin = dp(16);
        go.setLayoutParams(params);
        go.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String url = cleanUrl(input.getText().toString());
                if (url == null) {
                    input.setError("O endereço deve começar por https:// ou http://");
                    return;
                }
                prefs.edit().putString(KEY, url).apply();
                showWeb(url);
            }
        });
        root.addView(go);
        setContentView(root);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }
}
