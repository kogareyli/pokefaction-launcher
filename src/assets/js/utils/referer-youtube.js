/**
 * 3.7.18 : YouTube demande que les applications qui intègrent son lecteur s'identifient par l'en-tête Referer
 * (sinon le lecteur refuse de démarrer). Le launcher est une page locale sans Referer : on ajoute celui du site,
 * seulement pour les adresses de YouTube. Processus principal (CommonJS).
 */

const SITE = 'https://xn--pokfaction-d7a.com/';
const ADRESSES = ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*', '*://*.googlevideo.com/*', '*://*.ytimg.com/*'];

function activerRefererYoutube(session) {
    session.webRequest.onBeforeSendHeaders({ urls: ADRESSES }, (details, callback) => {
        const entetes = details.requestHeaders;
        if (!entetes.Referer && !entetes.referer) entetes.Referer = SITE;
        callback({ requestHeaders: entetes });
    });
}

module.exports = { activerRefererYoutube };
