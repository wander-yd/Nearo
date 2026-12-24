package app.nearo;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/**
 * The one file the camera app writes a photo into, for the page to pick up, and the one the phone's installer
 * reads an update from (Update.java). Nobody else gets to them.
 */
public class Shot extends ContentProvider {
  static final Uri ADDRESS = Uri.parse("content://app.nearo.shot/photo.jpg"), UPDATE = Uri.parse("content://app.nearo.shot/update.apk");

  static File file(Context context) {
    return new File(context.getCacheDir(), "photo.jpg");
  }

  @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (UPDATE.equals(uri) && mode.equals("r")) return ParcelFileDescriptor.open(Update.file(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    if (!ADDRESS.equals(uri)) throw new FileNotFoundException();
    return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.parseMode(mode));
  }

  @Override public String getType(Uri uri) {
    return UPDATE.equals(uri) ? Update.TYPE : "image/jpeg";
  }

  @Override public Cursor query(Uri uri, String[] columns, String selection, String[] arguments, String order) {
    MatrixCursor cursor = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE });
    if (ADDRESS.equals(uri)) cursor.addRow(new Object[] { "photo.jpg", file(getContext()).length() });
    if (UPDATE.equals(uri)) cursor.addRow(new Object[] { "Nearo.apk", Update.file(getContext()).length() });
    return cursor;
  }

  @Override public boolean onCreate() { return true; }
  @Override public Uri insert(Uri uri, ContentValues values) { return null; }
  @Override public int update(Uri uri, ContentValues values, String selection, String[] arguments) { return 0; }
  @Override public int delete(Uri uri, String selection, String[] arguments) { return 0; }
}
