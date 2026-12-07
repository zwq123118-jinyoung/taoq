package com.taoqi.ledger;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 桃气记账 · 原生壳
 * 界面就是 assets/index.html（无构建 H5），数据由 JS 桥落到本机 SQLite。
 */
public class MainActivity extends Activity {

    private static final String DB_NAME = "taoqi_ledger.db";
    private WebView web;
    private SQLiteDatabase db;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.setStatusBarColor(Color.parseColor("#fff6f8"));
        w.setNavigationBarColor(Color.parseColor("#fff6f8"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        web = new WebView(this);
        setContentView(web);
        web.setBackgroundColor(Color.parseColor("#fff6f8"));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton("知道了", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface d, int w) {
                            result.confirm();
                        }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface d) {
                            result.cancel();
                        }
                    })
                    .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface d, int w) {
                            result.cancel();
                        }
                    })
                    .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface d, int w) {
                            result.confirm();
                        }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override
                        public void onCancel(DialogInterface d) {
                            result.cancel();
                        }
                    })
                    .show();
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Taoqi");
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        // 弹层打开时，返回键先关弹层；否则按 WebView 历史/退出处理
        if (web != null) {
            web.evaluateJavascript(
                "(function(){var s=document.getElementById('sheet');return !!(s&&s.classList.contains('show'))})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            web.evaluateJavascript("document.getElementById('btnClose').click()", null);
                        } else if (web.canGoBack()) {
                            web.goBack();
                        } else {
                            MainActivity.super.onBackPressed();
                        }
                    }
                });
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (db != null) {
            try {
                db.close();
            } catch (Throwable ignored) {
            }
            db = null;
        }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // ---------------- SQLite ----------------

    private SQLiteDatabase openDb() {
        if (db != null && db.isOpen()) {
            return db;
        }
        try {
            db = openOrCreateDatabase(DB_NAME, Context.MODE_PRIVATE, null);
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS entries (" +
                "id TEXT PRIMARY KEY," +
                "type TEXT NOT NULL," +
                "cents INTEGER NOT NULL," +
                "category TEXT," +
                "date TEXT," +
                "memo TEXT," +
                "refund_for TEXT," +
                "created INTEGER)"
            );
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(date)");
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_entries_refund ON entries(refund_for)");
            return db;
        } catch (Throwable t) {
            db = null;
            return null;
        }
    }

    // ---------------- JS 桥 ----------------

    private class Bridge {

        @JavascriptInterface
        public boolean hasDb() {
            return openDb() != null;
        }

        @JavascriptInterface
        public void exec(String sql) {
            if (sql == null) return;
            SQLiteDatabase d = openDb();
            if (d == null) return;
            try {
                d.execSQL(sql);
            } catch (Throwable t) {
                toast("数据库操作失败：" + t.getMessage());
            }
        }

        @JavascriptInterface
        public String query(String sql) {
            SQLiteDatabase d = openDb();
            if (d == null || sql == null) return "[]";
            Cursor c = null;
            try {
                c = d.rawQuery(sql, null);
                JSONArray out = new JSONArray();
                String[] cols = c.getColumnNames();
                while (c.moveToNext()) {
                    JSONObject row = new JSONObject();
                    for (int i = 0; i < cols.length; i++) {
                        if (c.isNull(i)) {
                            row.put(cols[i], JSONObject.NULL);
                        } else if (c.getType(i) == Cursor.FIELD_TYPE_INTEGER) {
                            row.put(cols[i], c.getLong(i));
                        } else if (c.getType(i) == Cursor.FIELD_TYPE_FLOAT) {
                            row.put(cols[i], c.getDouble(i));
                        } else {
                            row.put(cols[i], c.getString(i));
                        }
                    }
                    out.put(row);
                }
                return out.toString();
            } catch (Throwable t) {
                return "[]";
            } finally {
                if (c != null) c.close();
            }
        }

        /** 导出备份：Q 及以上写「下载/TaoqiBackup」，以下写应用私有外部目录。成功返回展示路径，失败返回空串。 */
        @JavascriptInterface
        public String saveBackup(String fileName, String content) {
            String name = (fileName == null || fileName.length() == 0) ? "taoqi-backup.json" : fileName;
            byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    cv.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                    cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/TaoqiBackup");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "";
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    if (os == null) return "";
                    os.write(bytes);
                    os.close();
                    return "Download/TaoqiBackup/" + name;
                }
                File dir = new File(getExternalFilesDir(null), "backup");
                if (!dir.exists() && !dir.mkdirs()) return "";
                File f = new File(dir, name);
                FileOutputStream fos = new FileOutputStream(f);
                fos.write(bytes);
                fos.close();
                return f.getAbsolutePath();
            } catch (Throwable t) {
                return "";
            }
        }

        @JavascriptInterface
        public void copy(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("taoqi", text == null ? "" : text));
        }

        @JavascriptInterface
        public String paste() {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip() || cm.getPrimaryClip() == null) return "";
            ClipData.Item item = cm.getPrimaryClip().getItemAt(0);
            CharSequence cs = item == null ? null : item.coerceToText(MainActivity.this);
            return cs == null ? "" : cs.toString();
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, msg == null ? "" : msg, Toast.LENGTH_SHORT).show();
                }
            });
        }
    }
}
