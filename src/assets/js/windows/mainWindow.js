/**
 * @author Luuxis
 * Luuxis License v1.0 (voir fichier LICENSE pour les détails en FR/EN)
 */

const { app, BrowserWindow, Menu, screen } = require("electron");
const path = require("path");
const os = require("os");
let dev = process.env.DEV_TOOL === 'open';
let mainWindow = undefined;

function getWindow() {
    return mainWindow;
}

function destroyWindow() {
    if (!mainWindow) return;
    app.quit();
    mainWindow = undefined;
}

// 3.7.26 (Eddy : « le launcher faut pas pouvoir l'agrandir comme on veut car ça fait bug, mets-le de la bonne taille ») :
// taille fixe 1280 × 720, ni agrandie ni étirée. Sur un écran trop petit (ou avec un fort zoom Windows), la plus grande taille
// 16:9 qui tient, sans descendre sous l'ancien minimum 980 × 552 (la page a déjà une version pour les petites fenêtres).
function tailleFixe() {
    try {
        const { width, height } = screen.getPrimaryDisplay().workAreaSize;
        if (width >= 1280 && height >= 720) return { width: 1280, height: 720 };
        const r = Math.min(width / 1280, height / 720);
        return { width: Math.max(980, Math.floor(1280 * r)), height: Math.max(552, Math.floor(720 * r)) };
    } catch (e) {
        return { width: 1280, height: 720 };
    }
}

function createWindow() {
    destroyWindow();
    const taille = tailleFixe();
    mainWindow = new BrowserWindow({
        title: app.getName(),
        width: taille.width,
        height: taille.height,
        minWidth: taille.width,
        minHeight: taille.height,
        resizable: false,
        maximizable: false,
        icon: require("path").join(require("electron").app.getAppPath(), `src/assets/images/icon/icon.${os.platform() === "win32" ? "ico" : "png"}`), // 5.1 : même icône que le panel, chemin valable une fois installé
        frame: false,
        show: false,
        webPreferences: {
            contextIsolation: false,
            nodeIntegration: true,
            autoplayPolicy: 'no-user-gesture-required' // 3.7.18 : musique de Noël de l’accueil
        },
    });
    Menu.setApplicationMenu(null);
    mainWindow.setMenuBarVisibility(false);
    mainWindow.on('maximize', () => mainWindow?.unmaximize()); // 3.7.26 : jamais agrandie (double-clic sur la barre, Windows + flèche…)
    mainWindow.loadFile(path.join(`${app.getAppPath()}/src/launcher.html`));
    mainWindow.once('ready-to-show', () => {
        if (mainWindow) {
            if (dev) mainWindow.webContents.openDevTools({ mode: 'detach' })
            mainWindow.show()
        }
    });
}

module.exports = {
    getWindow,
    createWindow,
    destroyWindow,
};