package app.nearo;

import android.app.Activity;
import android.net.Uri;
import android.os.CancellationSignal;
import android.util.Log;
import android.webkit.WebView;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.moduleinstall.ModuleInstall;
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner;
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import java.util.Set;

/**
 * What the sign-in page cannot do in a web view. The page gets window.nearoSignIn and sends
 *   "scan": the phone's own scanner reads the QR code on another device; Nearo needs no camera permission.
 *           The answer is "code <what follows # in its link>".
 *   "google <client id> <nonce>": the phone's own list of Google accounts. The answer is "token <id token>",
 *           which the server checks (signin.js).
 * Either answers "none" when the person changes their mind, and "failed" when it does not work.
 */
class SignIn {
  private final Activity activity;
  private final Uri site;

  SignIn(Activity activity, WebView web, Uri site) {
    this.activity = activity;
    this.site = site;
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
    WebViewCompat.addWebMessageListener(web, "nearoSignIn", Set.of(site.toString()), (view, message, origin, mainFrame, page) -> {
      if (!mainFrame) return;
      String[] wish = String.valueOf(message.getData()).split(" ");
      if (wish[0].equals("scan")) scan(page);
      else if (wish[0].equals("google") && wish.length == 3) google(wish[1], wish[2], page);
      else page.postMessage("failed");
    });
  }

  private void scan(JavaScriptReplyProxy page) {
    // Switched off or missing, Google's own message would leave the page waiting. It may still offer an update.
    int google = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(activity);
    if (google != ConnectionResult.SUCCESS && google != ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED) {
      Log.w("Nearo", "No scanner: Google services " + google);
      page.postMessage("failed");
      return;
    }
    GmsBarcodeScannerOptions options = new GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build();
    GmsBarcodeScanner scanner = GmsBarcodeScanning.getClient(activity, options);
    // Play services fetches the scanner when it is first wanted.
    ModuleInstall.getClient(activity).installModules(ModuleInstallRequest.newBuilder().addApi(scanner).build());
    scanner.startScan()
      .addOnSuccessListener(code -> page.postMessage(read(code.getRawValue())))
      .addOnCanceledListener(() -> page.postMessage("none"))
      .addOnFailureListener(error -> failed(page, error));
  }

  /** Only Nearo's own links count; anything else on a QR code is left alone. */
  private String read(String text) {
    Uri link = Uri.parse(String.valueOf(text));
    boolean ours = String.valueOf(site.getScheme()).equals(link.getScheme()) && String.valueOf(site.getAuthority()).equals(link.getAuthority());
    return ours && link.getFragment() != null ? "code " + link.getFragment() : "code";
  }

  private void google(String client, String nonce, JavaScriptReplyProxy page) {
    GetCredentialRequest request = new GetCredentialRequest.Builder()
      .addCredentialOption(new GetSignInWithGoogleOption.Builder(client).setNonce(nonce).build()).build();
    CredentialManager.create(activity).getCredentialAsync(activity, request, new CancellationSignal(), activity.getMainExecutor(),
      new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
        @Override public void onResult(GetCredentialResponse result) {
          Credential found = result.getCredential();
          if (!found.getType().equals(GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL)) { page.postMessage("failed"); return; }
          page.postMessage("token " + GoogleIdTokenCredential.createFrom(found.getData()).getIdToken());
        }

        @Override public void onError(GetCredentialException error) {
          if (error instanceof GetCredentialCancellationException) { Log.i("Nearo", "Sign-in: " + error.getMessage()); page.postMessage("none"); }
          else failed(page, error);
        }
      });
  }

  private static void failed(JavaScriptReplyProxy page, Exception error) {
    Log.w("Nearo", "Sign-in failed", error);
    page.postMessage("failed");
  }
}
