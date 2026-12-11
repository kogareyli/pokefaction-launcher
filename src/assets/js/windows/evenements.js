/**
 * Launcher 3.4.0 : notifications Windows des événements du serveur (rassemblement, raid, largage…).
 * Noël 2026 (Eddy : « remets les notifs du launcher, mets des notifs pour dire "tu reviens ce soir ?", ou tu dis son niveau ») :
 * des RAPPELS en plus, au plus 2 par jour et 3 h d'écart, jamais si le joueur a déjà joué aujourd'hui : le calendrier de l'Avent
 * (l'après-midi) et « tu reviens ce soir ? » (le soir), avec ses vrais chiffres (badges, Pokédex, prochaine arène : pf_mon_profil,
 * envoyés par la fenêtre du launcher) ou le prochain événement du soir. Réglables dans Paramètres > Launcher et par l'icône.
 * Le planning de la semaine est lu en ligne (web/evenements.json, fait depuis la config du serveur). Le launcher
 * prévient 10 minutes avant et au début. Quand on ferme le launcher, il reste près de l'horloge pour pouvoir
 * prévenir (clic droit sur l'icône : couper les notifications, ou Quitter pour de bon).
 */
const { app, Notification, Tray, Menu, nativeImage, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");

const JOURS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
let liste = [];
let deja = new Set();
let icone = null;
let montrerFenetre = () => { };
let quitter = () => app.quit();

const fichierReglage = () => path.join(app.getPath("userData"), "notifications.json");

function lireReglage() {
    try { return JSON.parse(fs.readFileSync(fichierReglage(), "utf8")); } catch { return { actif: true, rappels: true, explique: false }; }
}

function ecrireReglage(r) {
    try { fs.writeFileSync(fichierReglage(), JSON.stringify(r)); } catch { }
}

function actif() { return lireReglage().actif !== false; }
function rappelsActifs() { return lireReglage().rappels !== false; }

function cheminIcone() {
    return path.join(app.getAppPath(), "src/assets/images/icon/icon.ico");
}

/** Jour (« MONDAY »…) et minute de la journée, heure de Paris. */
function maintenantParis(decalageMin = 0) {
    const d = new Date(Date.now() + decalageMin * 60000);
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
    return { jour: p.weekday.toUpperCase(), minute: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}

function charger(url) {
    https.get(`${url}/evenements.json?t=${Date.now()}`, { headers: { "User-Agent": "PokeFaction-Launcher" } }, res => {
        if (res.statusCode !== 200) { res.resume(); return; }
        let t = "";
        res.setEncoding("utf8");
        res.on("data", c => t += c);
        res.on("end", () => { try { liste = JSON.parse(t).evenements || []; } catch { } });
    }).on("error", () => { });
}

function notifier(titre, texte) {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title: titre, body: texte, icon: nativeImage.createFromPath(cheminIcone()), silent: false });
    n.on("click", () => montrerFenetre());
    n.show();
}

function verifier() {
    if (!actif() || !liste.length) return;
    for (const [avance, prefixe] of [[10, "Dans 10 min : "], [0, ""]]) {
        const m = maintenantParis(avance);
        for (const e of liste) {
            const [h, mn] = String(e.heure).split(":").map(Number);
            if (e.jour !== m.jour || h * 60 + mn !== m.minute) continue;
            const cle = `${m.date}|${e.heure}|${e.titre}|${avance}`;
            if (deja.has(cle)) continue;
            deja.add(cle);
            notifier("PokéFaction · " + prefixe + e.titre, (avance ? "" : "Ça commence ! ") + (e.texte || ""));
        }
    }
    if (deja.size > 500) deja = new Set([...deja].slice(-100));
}

// ------------------------------------------------------------------ rappels (Noël 2026)
const MAX_RAPPELS_JOUR = 2;
const ECART_RAPPELS = 3 * 60; // minutes

function hasardDans(liste) { return liste[Math.floor(Math.random() * liste.length)]; }

/** Textes du soir, seulement avec des chiffres réels (profil du serveur, planning des événements). */
function texteDuSoir(r, m) {
    const p = r.profil || {};
    const choix = [];
    const total = Number(p.arenesTotal) || 8;
    if (Number.isFinite(p.arenes) && p.arenes < total) {
        choix.push([`Tu reviens ce soir${p.pseudo ? ", " + p.pseudo : ""} ?`, `${p.arenes} badge${p.arenes > 1 ? "s" : ""} sur ${total}${p.prochaineArene ? ". Prochaine arène : " + p.prochaineArene : ""}. Plus que ${total - p.arenes} avant la Ligue !`]);
    }
    if (Number(p.limite) > 0) choix.push(["Tes Pokémon t'attendent", `Ils peuvent monter jusqu'au niveau ${p.limite}. Une petite session ce soir ?`]);
    if (Number(p.especes) > 0) choix.push(["Ton Pokédex t'attend", `${p.especes} espèce${p.especes > 1 ? "s" : ""} capturée${p.especes > 1 ? "s" : ""}. Il en reste plein à trouver, viens chasser ce soir !`]);
    const ce = liste.filter(e => e.jour === m.jour).map(e => ({ e, min: (([h, mn]) => h * 60 + mn)(String(e.heure).split(":").map(Number)) }))
        .filter(x => x.min > m.minute).sort((a, b) => a.min - b.min)[0];
    if (ce) choix.push(["Ce soir sur PokéFaction", `${ce.e.heure.replace(":", " h ")} : ${ce.e.titre}. ${ce.e.texte || ""}`.trim()]);
    if (!choix.length) choix.push(["Tu reviens ce soir ?", "Tes Pokémon et ta faction t'attendent sur PokéFaction."]);
    return hasardDans(choix);
}

function verifierRappels() {
    if (!rappelsActifs()) return;
    const m = maintenantParis(0);
    const r = lireReglage();
    if (r.dernierJeu === m.date) return; // déjà joué aujourd'hui : on ne dérange pas
    const jour = r.rappelsJour && r.rappelsJour.date === m.date ? r.rappelsJour : { date: m.date, n: 0, types: [], dernier: -9999 };
    if (jour.n >= MAX_RAPPELS_JOUR || m.minute - jour.dernier < ECART_RAPPELS) return;
    const [annee, mois, j] = m.date.split("-").map(Number);
    let envoi = null, type = null;
    // calendrier de l'Avent : l'après-midi, du 1er au 24 décembre
    if (mois === 12 && j <= 24 && m.minute >= 13 * 60 && m.minute < 18 * 60 + 30 && !jour.types.includes("avent")) {
        type = "avent";
        envoi = hasardDans([
            [`Calendrier de l'Avent : case du ${j === 1 ? "1er" : j} décembre`, "Ta case du jour t'attend. Connecte-toi et tape /avent pour l'ouvrir !"],
            ["Une case t'attend 🎁", `Le calendrier de l'Avent continue : ouvre ta case du ${j === 1 ? "1er" : j} décembre en jeu (/avent).`],
        ]);
    } else if (m.minute >= 19 * 60 && m.minute < 21 * 60 + 30 && !jour.types.includes("soir")) {
        type = "soir";
        envoi = texteDuSoir(r, m);
    }
    void annee;
    if (!envoi) return;
    jour.n++; jour.types.push(type); jour.dernier = m.minute;
    r.rappelsJour = jour;
    ecrireReglage(r);
    notifier(envoi[0], envoi[1]);
}

function brancherIpc() {
    // profil réel du joueur (envoyé par la fenêtre du launcher après pf_mon_profil)
    ipcMain.on("notif-profil", (_, p) => {
        if (!p || typeof p !== "object") return;
        const r = lireReglage();
        const nombreOuRien = v => Number.isFinite(Number(v)) ? Number(v) : undefined;
        r.profil = { pseudo: String(p.pseudo || "").slice(0, 16), arenes: nombreOuRien(p.arenes), arenesTotal: nombreOuRien(p.arenesTotal),
            prochaineArene: String(p.prochaineArene || "").slice(0, 60), especes: nombreOuRien(p.especes), limite: nombreOuRien(p.limite) };
        ecrireReglage(r);
    });
    // le joueur lance le jeu : pas de rappel aujourd'hui
    ipcMain.on("notif-joue", () => { const r = lireReglage(); r.dernierJeu = maintenantParis(0).date; ecrireReglage(r); });
    // réglages (Paramètres > Launcher)
    ipcMain.handle("notif-reglages", (_, changer) => {
        const r = lireReglage();
        if (changer && typeof changer === "object") {
            if (typeof changer.evenements === "boolean") r.actif = changer.evenements;
            if (typeof changer.rappels === "boolean") r.rappels = changer.rappels;
            ecrireReglage(r);
            majMenu();
        }
        return { evenements: r.actif !== false, rappels: r.rappels !== false };
    });
}

function majMenu() {
    if (!icone) return;
    icone.setContextMenu(Menu.buildFromTemplate([
        { label: "Ouvrir PokéFaction", click: () => montrerFenetre() },
        { type: "separator" },
        { label: "Me prévenir des événements", type: "checkbox", checked: actif(), click: item => { const r = lireReglage(); r.actif = item.checked; ecrireReglage(r); } },
        { label: "Rappels (calendrier, « tu reviens ce soir ? »)", type: "checkbox", checked: rappelsActifs(), click: item => { const r = lireReglage(); r.rappels = item.checked; ecrireReglage(r); } },
        { type: "separator" },
        { label: "Quitter", click: () => quitter() },
    ]));
}

/** Démarre la surveillance (planning relu toutes les 30 min, vérifié toutes les 20 s). */
function demarrer(url, ouvrir, fin) {
    montrerFenetre = ouvrir;
    quitter = fin;
    brancherIpc();
    charger(url);
    setInterval(() => charger(url), 30 * 60 * 1000);
    setInterval(verifier, 20 * 1000);
    setInterval(verifierRappels, 60 * 1000);
}

/** Le joueur ferme le launcher : s'il veut les notifications, on reste près de l'horloge (true), sinon on quitte (false). */
function enArrierePlan() {
    if (!actif() && !rappelsActifs()) return false;
    try {
        if (!icone) {
            icone = new Tray(nativeImage.createFromPath(cheminIcone()));
            icone.setToolTip("PokéFaction : je te préviens des événements et de ton calendrier de l'Avent");
            icone.on("click", () => montrerFenetre());
        }
        majMenu();
    } catch { return false; }
    const r = lireReglage();
    if (!r.explique) {
        r.explique = true;
        ecrireReglage(r);
        notifier("PokéFaction reste près de l'horloge", "Je te préviens des événements et de ta case du calendrier de l'Avent. Clic droit sur l'icône PokéFaction pour couper ou quitter.");
    }
    return true;
}

function cacherIcone() {
    if (icone) { try { icone.destroy(); } catch { } icone = null; }
}

module.exports = { demarrer, enArrierePlan, cacherIcone, actif, rappelsActifs };
