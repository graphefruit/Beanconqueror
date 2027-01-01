package com.beanconqueror;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.util.Log;
import android.view.View;
import android.view.ViewConfiguration;
import android.webkit.MimeTypeMap;
import android.webkit.WebSettings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.documentfile.provider.DocumentFile;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.Candidate;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.GenerateContentRequest;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.GenerativeModel;
import com.google.mlkit.genai.prompt.SystemInstruction;
import com.google.mlkit.genai.prompt.TextPart;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

@CapacitorPlugin(
  name = "BCAndroidNativeCalls",
  permissions = {
    @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(
      alias = "bluetooth",
      strings = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT})
  })
public class BCAndroidNativeCallsPlugin extends Plugin {
  private static final String TAG = BCAndroidNativeCallsPlugin.class.getSimpleName();
  private GenerativeModel geminiNanoModel;

  /** Null without document-start scripts: the WebView then keeps its own text zoom. */
  private ScriptHandler textZoomScript;
  private int textZoom;

  /**
   * The WebView's text zoom (the system font size) grows glyphs but not rem, em or container
   * queries, so rem-sized layouts break at a large text size. Hand the zoom to the page as its
   * root font size instead (see applyAndroidTextZoom). Runs before the app loads.
   */
  @Override
  public void load() {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      return;
    }
    textZoom = textZoomFor(getContext().getResources().getConfiguration().fontScale);
    textZoomScript = addTextZoomScript(textZoom);
    getBridge().getWebView().getSettings().setTextZoom(webViewTextZoom(true, textZoom));
  }

  /**
   * The WebView takes the system font scale only once, when it is created. Since fontScale is in
   * the activity's configChanges, the activity and its WebView stay, so pass a new size on: to the
   * open page and to the script of the next load.
   */
  @Override
  protected void handleOnConfigurationChanged(Configuration newConfig) {
    int newTextZoom = textZoomFor(newConfig.fontScale);
    WebSettings settings = getBridge().getWebView().getSettings();
    int webViewZoom = webViewTextZoom(textZoomScript != null, newTextZoom);
    if (settings.getTextZoom() != webViewZoom) {
      settings.setTextZoom(webViewZoom);
    }
    if (textZoomScript == null || newTextZoom == textZoom) {
      return;
    }
    textZoom = newTextZoom;
    textZoomScript.remove();
    textZoomScript = addTextZoomScript(textZoom);
    getBridge().eval(textZoomJs(textZoom) + "window.dispatchEvent(new Event('bqandroidtextzoom'));",
      null);
  }

  private ScriptHandler addTextZoomScript(int zoom) {
    // Only the app's own origin, as Capacitor does for its script: other pages never learn the
    // font size.
    String appOrigin = Uri.parse(getBridge().getAppUrl())
      .buildUpon().path(null).fragment(null).clearQuery().build().toString();
    return WebViewCompat.addDocumentStartJavaScript(
      getBridge().getWebView(), textZoomJs(zoom), Collections.singleton(appOrigin));
  }

  private static String textZoomJs(int zoom) {
    return "window.bqAndroidTextZoom=" + zoom + ";";
  }

  static int textZoomFor(float fontScale) {
    return Math.round(fontScale * 100);
  }

  /**
   * Where the page takes the size as its root font size, a WebView zoom on top would apply it
   * twice.
   */
  static int webViewTextZoom(boolean pageTakesSize, int textZoom) {
    return pageTakesSize ? 100 : textZoom;
  }

  @PluginMethod()
  public void pickDirectory(PluginCall call) {
    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
    startActivityForResult(call, intent, "pickDirectoryResult");
  }

  @ActivityCallback
  private void pickDirectoryResult(PluginCall call, ActivityResult activityResult) {
    if (call == null) {
      return;
    }

    if (activityResult.getResultCode() != Activity.RESULT_OK) {
      call.reject("Intent result was not OK, got result " + activityResult.getResultCode());
      return;
    }
    if (activityResult.getData() == null) {
      call.reject("Intent result data was null");
      return;
    }
    Uri uri = activityResult.getData().getData();
    if (uri == null) {
      call.reject("Intent result uri was null");
      return;
    }

    boolean takePersistentPermissions = call.getBoolean("takePersistentPermissions", false);
    if (takePersistentPermissions) {
      final int takeFlags =
        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
      getContext().getContentResolver().takePersistableUriPermission(uri, takeFlags);
    }

    JSObject result = new JSObject();
    result.put("safTreeUri", uri.toString());
    call.resolve(result);
  }

  /**
   * Colours what the edge-to-edge plugin leaves out: that plugin keeps the WebView clear of a
   * display cutout with a margin, but draws only behind the status and the navigation bar.
   * The strip beside the cutout shows what lies behind the WebView. The WebView parent is used
   * rather than the window background, which the system splash screen resets to the theme's value
   * when it hides.
   * Up to Android 14 the window draws a navigation bar of its own over that of the plugin, in the
   * colour of the theme, which follows the phone and not the app. From Android 15 on it has none
   * and ignores the call.
   */
  @SuppressWarnings("deprecation")
  @PluginMethod()
  public void setBackgroundColor(PluginCall call) {
    String color = call.getString("color");
    if (color == null) {
      call.reject("color was null");
      return;
    }
    int parsedColor;
    try {
      parsedColor = Color.parseColor(color);
    } catch (IllegalArgumentException ex) {
      call.reject("color is not a valid colour", ex);
      return;
    }
    getActivity().runOnUiThread(() -> {
      ((View) getBridge().getWebView().getParent()).setBackgroundColor(parsedColor);
      getActivity().getWindow().setNavigationBarColor(parsedColor);
      call.resolve();
    });
  }

  /** The time of a long press, which the accessibility setting "Touch & hold delay" changes. */
  @PluginMethod()
  public void longPressTimeout(PluginCall call) {
    JSObject result = new JSObject();
    result.put("value", ViewConfiguration.getLongPressTimeout());
    call.resolve(result);
  }

  @PluginMethod
  public void checkBluetoothPermissions(PluginCall call) {
    call.resolve(bluetoothPermissions());
  }

  /** Asks for "location" or "bluetooth" and answers like checkBluetoothPermissions. */
  @PluginMethod
  public void requestBluetoothPermissions(PluginCall call) {
    String permission = call.getString("permission", "");
    if (!"location".equals(permission) && !"bluetooth".equals(permission)) {
      call.reject("permission must be location or bluetooth");
      return;
    }
    // Up to Android 11 Bluetooth is granted on install, from 12 on the search needs no location;
    // there is nothing to ask for then.
    boolean needed = "bluetooth".equals(permission)
      ? Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
      : BluetoothPermissionRules.searchNeedsLocation(Build.VERSION.SDK_INT);
    if (!needed) {
      call.resolve(bluetoothPermissions());
      return;
    }
    requestPermissionForAlias(permission, call, "bluetoothPermissionsResult");
  }

  @PermissionCallback
  private void bluetoothPermissionsResult(PluginCall call) {
    if (call != null) {
      call.resolve(bluetoothPermissions());
    }
  }

  private JSObject bluetoothPermissions() {
    boolean location = !BluetoothPermissionRules.searchNeedsLocation(Build.VERSION.SDK_INT)
      || granted(Manifest.permission.ACCESS_FINE_LOCATION);
    boolean bluetooth = granted(BluetoothPermissionRules.bluetooth(Build.VERSION.SDK_INT));
    JSObject result = new JSObject();
    result.put("location", location);
    result.put("bluetooth", bluetooth);
    result.put("askable", (location || stillAsked("location"))
      && (bluetooth || stillAsked("bluetooth")));
    return result;
  }

  /** Android asks no more once the user has refused for good. */
  private boolean stillAsked(String alias) {
    return getPermissionState(alias) != PermissionState.DENIED;
  }

  private boolean granted(String... permissions) {
    for (String permission : permissions) {
      if (ContextCompat.checkSelfPermission(getContext(), permission)
        != PackageManager.PERMISSION_GRANTED) {
        return false;
      }
    }
    return true;
  }

  @PluginMethod()
  public void fileExistsSaf(PluginCall call) {
    String safTreeUriStr = call.getString("safTreeUri");
    if (safTreeUriStr == null) {
      call.reject("safTreeUri was null");
      return;
    }
    Uri safTreeUri = Uri.parse(safTreeUriStr);

    List<String> pathComponents;
    try {
      pathComponents = call.getArray("pathComponents").toList();
    } catch (JSONException ex) {
      call.reject("Cannot extract pathComponents", ex);
      return;
    }

    DocumentFile safTreeFile = DocumentFile.fromTreeUri(getContext(), safTreeUri);
    if (safTreeFile == null) {
      call.reject("safTreeFile created from safTreeUri was null.");
      return;
    }

    DocumentFile currentFile = safTreeFile;
    for (int i = 0; i < pathComponents.size(); i++) {
      boolean isLastComponent = i == (pathComponents.size() - 1);
      String component = pathComponents.get(i);
      DocumentFile nextFile = currentFile.findFile(component);
      if (nextFile == null) {
        Log.d(TAG, "Could not find path component " + component + " at pathComponents[" + i + "]");
        JSObject result = new JSObject();
        result.put("exists", false);
        call.resolve(result);
        return;
      }
      if (!isLastComponent && !nextFile.isDirectory()) {
        call.reject("Intermediate path component " + component + " at pathComponents[" + i +
          "] is not a directory.");
        return;
      }
      currentFile = nextFile;
    }

    boolean exists = currentFile.exists();

    JSObject result = new JSObject();
    result.put("exists", exists);
    call.resolve(result);
  }

  /**
   * Copies the items of an import out of the picked folder into the folder
   * "to", each folder of the picked one listed once; one result for each:
   * copied, unchanged, absent or failed (see folder-import.ts).
   */
  @PluginMethod
  public void copySafFiles(PluginCall call) {
    String safTreeUriStr = call.getString("safTreeUri");
    String toStr = call.getString("to");
    String existingStr = call.getString("existing");
    JSArray items = call.getArray("items");
    if (safTreeUriStr == null || toStr == null || existingStr == null || items == null) {
      call.reject("safTreeUri, to, existing or items was null");
      return;
    }
    Uri treeUri = Uri.parse(safTreeUriStr);
    File to = new File(Uri.parse(toStr).getPath());
    File existing = new File(Uri.parse(existingStr).getPath());
    new Thread(() -> {
      try {
        Map<String, Map<String, SafEntry>> listings = new HashMap<>();
        JSArray results = new JSArray();
        for (int i = 0; i < items.length(); i++) {
          results.put(copySafFile(treeUri, listings, items.getJSONObject(i), to, existing));
        }
        JSObject result = new JSObject();
        result.put("results", results);
        call.resolve(result);
      } catch (JSONException e) {
        call.reject("Cannot read the items", e);
      }
    }).start();
  }

  /** A file or folder of the picked folder. */
  private static final class SafEntry {
    final String documentId;
    final long size;
    final boolean folder;

    SafEntry(String documentId, long size, boolean folder) {
      this.documentId = documentId;
      this.size = size;
      this.folder = folder;
    }
  }

  private String copySafFile(Uri treeUri, Map<String, Map<String, SafEntry>> listings,
                             JSONObject item, File toRoot, File existingRoot) throws JSONException {
    String target = item.getString("target");
    String compare = item.getString("compare");
    JSONArray candidates = item.getJSONArray("candidates");
    File part = new File(toRoot, target + ".part");
    try {
      SafEntry source = null;
      for (int i = 0; i < candidates.length() && source == null; i++) {
        String candidate = candidates.getString(i);
        int slash = candidate.lastIndexOf('/');
        SafEntry found = listing(treeUri, listings, slash < 0 ? "" : candidate.substring(0, slash))
          .get(candidate.substring(slash + 1));
        if (found != null && !found.folder) {
          source = found;
        }
      }
      if (source == null) {
        return "absent";
      }
      Uri sourceUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, source.documentId);
      ContentResolver resolver = getContext().getContentResolver();
      File existing = new File(existingRoot, target);
      FolderCopyRules.Decision decision = FolderCopyRules.decide(
        compare, existing.isFile() ? existing.length() : -1, source.size);
      if (decision == FolderCopyRules.Decision.UNCHANGED) {
        return "unchanged";
      }
      if (decision == FolderCopyRules.Decision.COMPARE_CONTENT
        && FolderCopyRules.sameContent(open(resolver.openInputStream(sourceUri)), existing)) {
        return "unchanged";
      }
      File destination = new File(toRoot, target);
      File parent = destination.getParentFile();
      if (parent != null) {
        parent.mkdirs();
      }
      try (InputStream in = open(resolver.openInputStream(sourceUri));
           OutputStream out = new FileOutputStream(part)) {
        this.transferStream(in, out);
      }
      if (!part.renameTo(destination)) {
        throw new IOException("Could not rename " + part);
      }
      return "copied";
    } catch (IOException | RuntimeException e) {
      Log.e(TAG, "Could not copy " + target + " out of the picked folder.", e);
      part.delete();
      return "failed";
    }
  }

  /**
   * The children of the folder at path (below the picked one) by name,
   * listed with one query; none when there is no such folder.
   */
  private Map<String, SafEntry> listing(Uri treeUri, Map<String, Map<String, SafEntry>> listings,
                                        String path) throws IOException {
    Map<String, SafEntry> known = listings.get(path);
    if (known != null) {
      return known;
    }
    String documentId;
    if (path.isEmpty()) {
      documentId = DocumentsContract.getTreeDocumentId(treeUri);
    } else {
      int slash = path.lastIndexOf('/');
      SafEntry folder = listing(treeUri, listings, slash < 0 ? "" : path.substring(0, slash))
        .get(path.substring(slash + 1));
      if (folder == null || !folder.folder) {
        listings.put(path, new HashMap<>());
        return listings.get(path);
      }
      documentId = folder.documentId;
    }
    Map<String, SafEntry> children = new HashMap<>();
    Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, documentId);
    try (Cursor cursor = getContext().getContentResolver().query(childrenUri, new String[]{
      DocumentsContract.Document.COLUMN_DOCUMENT_ID,
      DocumentsContract.Document.COLUMN_DISPLAY_NAME,
      DocumentsContract.Document.COLUMN_SIZE,
      DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null)) {
      // Taken as empty, every file of the folder would count as absent.
      if (cursor == null) {
        throw new IOException("The storage provider did not list the folder " + path);
      }
      while (cursor.moveToNext()) {
        children.put(cursor.getString(1), new SafEntry(
          cursor.getString(0),
          cursor.isNull(2) ? -1 : cursor.getLong(2),
          DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(3))));
      }
    }
    listings.put(path, children);
    return children;
  }

  @PluginMethod
  public void moveFileDirectoryToSafDirectory(PluginCall call) {
    String fromDirectoryUriStr = call.getString("fromDirectoryUri");
    String toSafTreeUriStr = call.getString("toSafTreeUri");

    if (fromDirectoryUriStr == null) {
      call.reject("fromDirectoryUri was null");
      return;
    }
    if (toSafTreeUriStr == null) {
      call.reject("toSafTreeUri was null");
      return;
    }

    Uri toSafTreeUri = Uri.parse(toSafTreeUriStr);
    Uri fromDirectoryUri = Uri.parse(fromDirectoryUriStr);
    File fromDirectory = new File(fromDirectoryUri.getPath());
    Log.d(TAG, "Got request to move " + fromDirectoryUri + "(resolved to" + fromDirectory + "to " +
      toSafTreeUri);

    try {
      this.writeExportToSaf(fromDirectory, toSafTreeUri, call);
    } catch (IOException | RuntimeException e) {
      Log.e(TAG, "Error while moving directory to SAF.", e);
      call.reject("An error occurred while moving", e);
    }
  }

  /**
   * Writes the files of srcDir into the SAF folder as SafExportPlan says and
   * deletes each one after it was written.
   */
  private void writeExportToSaf(File srcDir, Uri treeUri, PluginCall call)
    throws IOException {
    ContentResolver resolver = getContext().getContentResolver();
    Uri root = DocumentsContract.buildDocumentUriUsingTree(
      treeUri, DocumentsContract.getTreeDocumentId(treeUri));
    Map<String, Uri> folders = new HashMap<>();
    folders.put("", root);
    List<String> files = new ArrayList<>();
    Map<String, Uri> taken = new HashMap<>();
    Map<String, Uri> rootChildren = scanSaf(srcDir, "", root, treeUri, folders, files, taken);

    Uri marker = rootChildren.get(SafExportPlan.MARKER_NAME);
    Set<String> marked = new HashSet<>();
    if (marker != null) {
      try (BufferedReader reader = new BufferedReader(
        new InputStreamReader(open(resolver.openInputStream(marker)), StandardCharsets.UTF_8))) {
        String line;
        while ((line = reader.readLine()) != null) {
          marked.add(line);
        }
      }
    }
    SafExportPlan plan = SafExportPlan.of(files, taken.keySet(), marked, "Beanconqueror.zip");
    if (plan.conflict != null) {
      JSObject data = new JSObject();
      data.put("fileName", plan.conflict);
      call.reject("File exists already: " + plan.conflict, "FILE_EXISTS", null, data);
      return;
    }

    // "wt" truncates a file written over; a new one is opened as before,
    // because not every provider takes "wt".
    String markerMode = marker == null ? "w" : "wt";
    if (marker == null) {
      marker = create(resolver, root, "text/plain", SafExportPlan.MARKER_NAME);
    }
    if (plan.writeMarker) {
      try (OutputStream out = open(resolver.openOutputStream(marker, markerMode))) {
        out.write(String.join("\n", plan.marked).getBytes(StandardCharsets.UTF_8));
      }
    }

    for (String path : plan.order) {
      int slash = path.lastIndexOf('/');
      String name = path.substring(slash + 1);
      Uri target = taken.get(path);
      String mode = target == null ? "w" : "wt";
      if (target == null) {
        Uri parent = folder(resolver, folders, slash < 0 ? "" : path.substring(0, slash));
        String mimeType = MimeTypeMap.getSingleton()
          .getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase());
        target = create(resolver, parent, mimeType == null ? "application/octet-stream" : mimeType, name);
      }
      File src = new File(srcDir, path);
      Log.d(TAG, "Moving file " + src + " to SAF file " + target);
      try (InputStream in = new FileInputStream(src);
           OutputStream out = open(resolver.openOutputStream(target, mode))) {
        this.transferStream(in, out);
      }
      src.delete();
    }
    // A marker left behind would let the next export write over this one.
    boolean markerDeleted;
    try {
      markerDeleted = DocumentsContract.deleteDocument(resolver, marker);
    } catch (IOException | RuntimeException e) {
      Log.e(TAG, "Could not delete the marker of the export.", e);
      markerDeleted = false;
    }
    if (!markerDeleted) {
      JSObject data = new JSObject();
      data.put("fileName", SafExportPlan.MARKER_NAME);
      call.reject("Could not delete " + SafExportPlan.MARKER_NAME, "MARKER_LEFT", null, data);
      return;
    }
    call.resolve();
  }

  /**
   * Lists the files of srcDir (relative to the export root) into files, and
   * into taken those the SAF folder has already, or whose folder is a file
   * there. Returns the children of targetDir.
   */
  private Map<String, Uri> scanSaf(
    File srcDir, String prefix, Uri targetDir, Uri treeUri,
    Map<String, Uri> folders, List<String> files, Map<String, Uri> taken) throws IOException {
    Map<String, Uri> children = new HashMap<>();
    Set<String> childFolders = new HashSet<>();
    if (targetDir != null) {
      Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
        treeUri, DocumentsContract.getDocumentId(targetDir));
      try (Cursor cursor = getContext().getContentResolver().query(childrenUri, new String[]{
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null)) {
        // Taken as empty, the folder would let files of the user be written over.
        if (cursor == null) {
          throw new IOException("The storage provider did not list the folder " + prefix);
        }
        while (cursor.moveToNext()) {
          String name = cursor.getString(1);
          children.put(name, DocumentsContract.buildDocumentUriUsingTree(treeUri, cursor.getString(0)));
          if (DocumentsContract.Document.MIME_TYPE_DIR.equals(cursor.getString(2))) {
            childFolders.add(name);
          }
        }
      }
    }
    File[] srcFiles = srcDir.listFiles();
    if (srcFiles == null) {
      return children;
    }
    for (File src : srcFiles) {
      String path = prefix + src.getName();
      Uri there = children.get(src.getName());
      if (src.isDirectory()) {
        boolean isFolder = childFolders.contains(src.getName());
        if (there != null && !isFolder) {
          taken.put(path, there);
        }
        if (isFolder) {
          folders.put(path, there);
        }
        scanSaf(src, path + "/", isFolder ? there : null, treeUri, folders, files, taken);
      } else {
        files.add(path);
        if (there != null) {
          taken.put(path, there);
        }
      }
    }
    return children;
  }

  /** The SAF folder at path, created with its parents where they are missing. */
  private Uri folder(ContentResolver resolver, Map<String, Uri> folders, String path)
    throws IOException {
    Uri known = folders.get(path);
    if (known != null) {
      return known;
    }
    int slash = path.lastIndexOf('/');
    Uri parent = folder(resolver, folders, slash < 0 ? "" : path.substring(0, slash));
    Uri created = create(resolver, parent, DocumentsContract.Document.MIME_TYPE_DIR,
      path.substring(slash + 1));
    folders.put(path, created);
    return created;
  }

  private static Uri create(ContentResolver resolver, Uri parent, String mimeType, String name)
    throws IOException {
    Uri created = DocumentsContract.createDocument(resolver, parent, mimeType, name);
    if (created == null) {
      throw new IOException("Could not create " + name);
    }
    return created;
  }

  private static <T> T open(T stream) throws IOException {
    if (stream == null) {
      throw new IOException("The storage provider did not open the file");
    }
    return stream;
  }

  private void transferStream(InputStream in, OutputStream out) throws IOException {
    byte[] buffer = new byte[8192];
    int bytesRead;
    while ((bytesRead = in.read(buffer)) != -1) {
      out.write(buffer, 0, bytesRead);
    }
  }

  private synchronized GenerativeModelFutures getGeminiNanoModel() {
    if (geminiNanoModel == null) {
      geminiNanoModel = Generation.INSTANCE.getClient();
    }
    return GenerativeModelFutures.from(geminiNanoModel);
  }

  @Override
  protected void handleOnDestroy() {
    if (geminiNanoModel != null) {
      geminiNanoModel.close();
    }
    super.handleOnDestroy();
  }

  /** Raw threads: an exception escaping one would end the app, so each catches all. */
  @PluginMethod
  public void geminiNanoStatus(PluginCall call) {
    new Thread(() -> {
      String status = "unavailable";
      try {
        int featureStatus = getGeminiNanoModel().checkStatus().get(10, TimeUnit.SECONDS);
        if (featureStatus == FeatureStatus.AVAILABLE) {
          status = "available";
        } else if (featureStatus == FeatureStatus.DOWNLOADING) {
          status = "downloading";
        } else if (featureStatus == FeatureStatus.DOWNLOADABLE) {
          status = "downloadable";
        }
      } catch (Exception | LinkageError e) {
        Log.e(TAG, "Error while checking Gemini Nano status.", e);
      }
      JSObject result = new JSObject();
      result.put("status", status);
      call.resolve(result);
    }).start();
  }

  @PluginMethod
  public void geminiNanoDownload(PluginCall call) {
    try {
      getGeminiNanoModel().download(new DownloadCallback() {
        @Override
        public void onDownloadFailed(GenAiException e) {
          Log.e(TAG, "Gemini Nano download failed.", e);
        }
      });
      call.resolve();
    } catch (Exception | LinkageError e) {
      Log.e(TAG, "Could not start the Gemini Nano download.", e);
      call.reject("Could not start the Gemini Nano download: " + e);
    }
  }

  @PluginMethod
  public void geminiNanoGenerate(PluginCall call) {
    String prompt = call.getString("prompt");
    String instructions = call.getString("instructions");
    long timeoutMs = call.getInt("timeoutMs", 15000);

    if (prompt == null) {
      call.reject("prompt was null");
      return;
    }

    new Thread(() -> {
      // One budget for the whole call, so it ends when the app stops waiting for it.
      long deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs);
      Future<GenerateContentResponse> response = null;
      try {
        GenerativeModelFutures model = getGeminiNanoModel();
        TextPart promptPart = new TextPart(prompt);
        GenerateContentRequest.Builder builder;
        if (instructions == null) {
          builder = new GenerateContentRequest.Builder(promptPart);
        } else if (model.isSystemPromptAvailable().get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS)) {
          builder = new GenerateContentRequest.Builder(new SystemInstruction(instructions), promptPart);
        } else {
          builder = new GenerateContentRequest.Builder(new TextPart(instructions + "\n\n" + prompt));
        }
        builder.setTemperature(0.1f);
        builder.setMaxOutputTokens(512);

        response = model.generateContent(builder.build());
        List<Candidate> candidates = response.get(deadline - System.nanoTime(), TimeUnit.NANOSECONDS).getCandidates();
        JSObject result = new JSObject();
        result.put("text", candidates.isEmpty() ? "" : candidates.get(0).getText());
        call.resolve(result);
      } catch (TimeoutException e) {
        // Frees AICore for the next prompt instead of letting it queue behind this one.
        if (response != null) {
          response.cancel(true);
        }
        call.reject("Gemini Nano did not answer in time", "TIMEOUT");
      } catch (Exception | LinkageError e) {
        Log.e(TAG, "Error while generating with Gemini Nano.", e);
        call.reject("An error occurred while generating: " + e);
      }
    }).start();
  }
}
