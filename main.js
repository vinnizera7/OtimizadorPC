const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const monitor = require('./monitor');
const optimizer = require('./optimizer');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#050812',
    autoHideMenuBar: true,
    title: 'OtimizadorPC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('stats:get', () => monitor.getStats());
ipcMain.handle('catalog:get', () => optimizer.catalog());
ipcMain.handle('action:run', (_e, id, arg) => optimizer.run(id, arg));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
