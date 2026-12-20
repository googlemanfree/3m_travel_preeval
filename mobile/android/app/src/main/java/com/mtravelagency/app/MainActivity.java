package com.mtravelagency.app;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends BridgeActivity {

  /**
   * Version minimale de « Android System WebView » (Chrome) pour afficher le site : mise en forme (couches CSS) et
   * JavaScript récent. En dessous, la page reste sur du texte brut sans interaction, comme si l'application ne s'ouvrait pas.
   */
  private static final int MIN_WEBVIEW_MAJOR = 111;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    try {
      warnIfWebViewTooOld();
    } catch (Exception ignored) {
      // l'avertissement ne doit jamais empêcher l'application de démarrer
    }
  }

  private void warnIfWebViewTooOld() {
    WebView webView = getBridge() != null ? getBridge().getWebView() : null;
    if (webView == null) return;
    Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(webView.getSettings().getUserAgentString());
    if (!m.find()) return;
    final int major = Integer.parseInt(m.group(1));
    if (major >= MIN_WEBVIEW_MAJOR) return;

    final boolean english = "en".equals(Locale.getDefault().getLanguage());
    new AlertDialog.Builder(this)
      .setTitle(english ? "Update required" : "Mise à jour requise")
      .setMessage(
        english
          ? "This app needs a recent \"Android System WebView\" (version " + MIN_WEBVIEW_MAJOR + " or later). Yours is version " + major + ". Update it from the Play Store, then reopen the app."
          : "Cette application a besoin d'une version récente d'« Android System WebView » (version " + MIN_WEBVIEW_MAJOR + " ou plus). La vôtre est la version " + major + ". Mettez-la à jour depuis le Play Store, puis rouvrez l'application."
      )
      .setPositiveButton(english ? "Update" : "Mettre à jour", (dialog, which) -> openWebViewInStore())
      .setNegativeButton(english ? "Later" : "Plus tard", null)
      .show();
  }

  private void openWebViewInStore() {
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview")));
    } catch (ActivityNotFoundException e) {
      try {
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")));
      } catch (ActivityNotFoundException ignored) {
        // aucun navigateur ni magasin disponible
      }
    }
  }
}
