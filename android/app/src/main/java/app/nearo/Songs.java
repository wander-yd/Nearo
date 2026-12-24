package app.nearo;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Log;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** The person's own music for the page: chosen files, or every sound file in a chosen folder. */
class Songs {
  /** In a file button's accept list, asks for a folder: Android's web view has no way of its own to say so. */
  static final String FOLDER = ".nearo-folder";

  static Intent files() {
    return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
      .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "audio/*", "application/ogg" });
  }

  static Intent folder() {
    return new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
  }

  /** The files chosen in the phone's own picker. */
  static Uri[] chosen(Intent data) {
    List<Uri> files = new ArrayList<>();
    ClipData several = data == null ? null : data.getClipData();
    if (several != null) for (int i = 0; i < several.getItemCount(); i++) files.add(several.getItemAt(i).getUri());
    else if (data != null) files.add(data.getData());
    files.removeIf(file -> file == null || !"content".equals(file.getScheme()) || Shot.ADDRESS.getAuthority().equals(file.getAuthority()));
    return files.isEmpty() ? null : files.toArray(new Uri[0]);
  }

  /** Every sound file in the folder and the folders in it, by path. Slow: not for the main thread. */
  static Uri[] inside(Context context, Uri tree) {
    ContentResolver resolver = context.getContentResolver();
    Map<String, Uri> files = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    ArrayDeque<String[]> folders = new ArrayDeque<>(); // { id, path }
    Set<String> seen = new HashSet<>();
    folders.add(new String[] { DocumentsContract.getTreeDocumentId(tree), "" });
    while (!folders.isEmpty()) {
      String[] folder = folders.remove();
      if (!seen.add(folder[0])) continue;
      Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, folder[0]);
      try (Cursor row = resolver.query(children, new String[] { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE }, null, null, null)) {
        while (row != null && row.moveToNext()) {
          String id = row.getString(0), path = folder[1] + "/" + row.getString(1), type = String.valueOf(row.getString(2));
          if (type.equals(Document.MIME_TYPE_DIR)) folders.add(new String[] { id, path });
          // The id tells apart two files of one name.
          else if (type.startsWith("audio/") || type.equals("application/ogg")) files.put(path + "\n" + id, DocumentsContract.buildDocumentUriUsingTree(tree, id));
        }
      } catch (RuntimeException unreadable) { // this folder only; the others may be fine
        Log.i("Nearo", "A folder cannot be read: " + unreadable);
      }
    }
    return files.isEmpty() ? null : files.values().toArray(new Uri[0]);
  }
}
