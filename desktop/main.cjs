const { app, BrowserWindow, shell, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("node:path");

const APP_URL = "https://school-management-system-v2-black.vercel.app";
const APP_ORIGIN = new URL(APP_URL).origin;
let mainWindow;
let updateTimer;

function offlineHtml() {
  return `<!doctype html>
  <html lang="ar" dir="rtl">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>إدارة المدرسة</title>
  <style>
    body{font-family:Tahoma,Arial,sans-serif;background:#f4f7fb;color:#172033;display:grid;place-items:center;min-height:100vh;margin:0}
    main{max-width:480px;margin:24px;padding:32px;background:white;border-radius:18px;text-align:center;box-shadow:0 12px 40px #14213d12}
    button{border:0;border-radius:10px;padding:12px 24px;background:#2457d6;color:white;font-size:16px;cursor:pointer}
  </style></head><body><main><h2>ماكو اتصال بالإنترنت</h2><p>برنامج إدارة المدرسة يحتاج اتصال حتى يفتح بيانات المدرسة. تأكد من الإنترنت وحاول مرة ثانية.</p><button onclick="location.reload()">إعادة المحاولة</button></main></body></html>`;
}

function openExternal(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") shell.openExternal(parsed.toString());
  } catch {
    // Ignore malformed or non-web URLs.
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 980,
    minHeight: 650,
    autoHideMenuBar: true,
    show: false,
    backgroundColor: "#f4f7fb",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    try {
      if (new URL(url).origin !== APP_ORIGIN) {
        event.preventDefault();
        openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on("did-fail-load", (_event, code, _description, _validatedURL, isMainFrame) => {
    if (isMainFrame && code !== -3 && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(offlineHtml()));
    }
  });

  mainWindow.loadURL(APP_URL);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function configureUpdates() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("error", (error) => {
    console.error("Update check failed:", error?.message || error);
  });
  autoUpdater.on("update-downloaded", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "تحديث جديد جاهز",
      message: "تم تنزيل تحديث جديد. راح يثبت من تغلق البرنامج.",
      buttons: ["تمام"]
    });
  });

  autoUpdater.checkForUpdatesAndNotify().catch((error) => {
    console.error("Initial update check failed:", error?.message || error);
  });
  updateTimer = setInterval(() => {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error("Scheduled update check failed:", error?.message || error);
    });
  }, 4 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  app.setAppUserModelId("iq.schoolmanagement.desktop");
  createWindow();
  configureUpdates();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  if (updateTimer) clearInterval(updateTimer);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
