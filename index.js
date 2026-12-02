const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

// OWNER PRINCIPAL
const OWNER_NUMERO = '51944850134';
const OWNER_JID = OWNER_NUMERO + '@s.whatsapp.net';

// ENLACE DIRECTO DE TU FOTO EN GITHUB (Sube la foto como despedida.jpg en tu carpeta Nagumo)
const FOTO_DESPEDIDA = 'https://githubusercontent.com';

let codigoVinculacion = 'Generando código... actualiza en 10 segundos.';
let codigoPedido = false;

// Memoria de seguridad y estado por grupo
const botApagadoEnGrupo = new Set();
const welcomeApagadoEnGrupo = new Set();
const usuariosMuteados = new Map();
const antilinkActivo = new Set();
const reglasGrupos = new Map();

function esElOwner(jid) {
  if (!jid) return false;
  const limpio = jid.split(':')[0].split('@')[0];
  return limpio === OWNER_NUMERO;
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family: sans-serif; text-align: center; padding-top: 50px; background: #111; color: #fff;">
        <h1>Bot Nagumo - Seguridad Inteligente</h1>
        <p>Estado / Código de vinculación:</p>
        <h2 style="font-size: 32px; letter-spacing: 3px; color: #25D366;">${codigoVinculacion}</h2>
      </body>
    </html>
  `);
});

app.listen(PORT, () => console.log('Servidor listo en puerto ' + PORT));

async function iniciarBot() {
  const { state, saveCreds } = await useMultiFileAuthState('sesion_nagumo');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome')
  });

  if (!sock.authState.creds.registered && !codigoPedido) {
    codigoPedido = true;
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(OWNER_NUMERO);
        codigoVinculacion = code;
        console.log('TU CÓDIGO FIJO DE WHATSAPP ES:', code);
      } catch (err) {
        codigoPedido = false;
        console.log('Reintentando código...', err.message);
      }
    }, 5000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection }) => {
    if (connection === 'close') {
      setTimeout(iniciarBot, 5000);
    } else if (connection === 'open') {
      codigoVinculacion = '¡WhatsApp conectado con éxito!';
      console.log('¡Nagumo está conectado a WhatsApp!');
    }
  });

  // SALUDO DE BIENVENIDA, DESPEDIDA CON FOTO Y ESCUDO DEL OWNER
  sock.ev.on('group-participants.update', async ({ id, participants, action, author }) => {
    try {
      const metadata = await sock.groupMetadata(id).catch(() => null);
      const nombreGrupo = metadata?.subject || 'el grupo';
      const totalMiembros = metadata?.participants?.length || 0;
      const esMiGrupo = metadata && (
        esElOwner(metadata.owner) ||
        metadata.participants.some(p => esElOwner(p.id) && p.admin === 'superadmin')
      );

      for (const user of participants) {
        if (esElOwner(user) && (action === 'remove' || action === 'demote')) {
          if (esMiGrupo) {
            if (author && !esElOwner(author)) {
              await sock.groupParticipantsUpdate(id, [author], 'demote').catch(() => {});
              await sock.sendMessage(id, {
                text: `🚨 *¡ALERTA EN MI GRUPO!* @${author.split('@')[0]} intentó tocar al creador y perdió su admin.`,
                mentions: [author]
              });
            }
            if (action === 'remove') {
              const code = await sock.groupInviteCode(id).catch(() => null);
              if (code) {
                await sock.sendMessage(OWNER_JID, {
                  text: `🛡️ *Escudo de tu grupo:* Intentaron sacarte de *${nombreGrupo}*. Aquí tienes tu enlace:\nhttps://whatsapp.com{code}`
                });
              }
            } else if (action === 'demote') {
              await sock.groupParticipantsUpdate(id, [user], 'promote').catch(() => {});
            }
          } else if (action === 'remove') {
            await sock.sendMessage(OWNER_JID, {
              text: `ℹ️ Te han eliminado del grupo ajeno *${nombreGrupo}*.`
            });
          }
          continue;
        }

        if (botApagadoEnGrupo.has(id) || welcomeApagadoEnGrupo.has(id)) continue;

        const tag = `@${user.split('@')[0]}`;

        // SALUDO CUANDO ENTRA ALGUIEN
        if (action === 'add') {
          await sock.sendMessage(id, {
            text: `╭━━〔 *BIENVENIDO/A* 〕━━╮\n🎲 *「ようこそ〜」*\n¡Hola ${tag}, bienvenido/a a *${nombreGrupo}*!\n\n👥 Ahora somos *${totalMiembros}* integrantes.\n📜 Escribe *.reglas* para ver las normas del grupo.\n╰━━━━━━━━━━━━━━━━━━╯`,
            mentions: [user]
          });
        }

        // DESPEDIDA CON FOTO DE NAGUMO CUANDO SALE ALGUIEN
        if (action === 'remove') {
          const textoDespedida = `╭━━〔 *DESPEDIDA* 〕━━╮\n🎲 *「バイバイ〜」*\n${tag} ha salido de *${nombreGrupo}*.\n\n👋 ¡Hasta pronto! Ahora quedamos *${totalMiembros}* integrantes.\n╰━━━━━━━━━━━━━━━━━╯`;
          try {
            await sock.sendMessage(id, {
              image: { url: FOTO_DESPEDIDA },
              caption: textoDespedida,
              mentions: [user]
            });
          } catch (e) {
            await sock.sendMessage(id, {
              text: textoDespedida,
              mentions: [user]
            });
          }
        }
      }
    } catch (e) {}
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const m = messages[0];
    if (!m.message) return;

    const chat = m.key.remoteJid;
    const esGrupo = chat.endsWith('@g.us');
    const remitente = m.key.participant || m.key.remoteJid;
    const remitenteLimpio = remitente.split(':')[0].split('@')[0];
    const esOwner = m.key.fromMe || esElOwner(remitente);

    const texto = (
      m.message.conversation ||
      m.message.extendedTextMessage?.text ||
      m.message.imageMessage?.caption ||
      m.message.videoMessage?.caption ||
      ''
    ).trim();

    let participantes = [];
    let admins = [];
    let esAdmin = false;
    let botEsAdmin = false;
    let esMiGrupo = false;

    if (esGrupo) {
      try {
        const metadata = await sock.groupMetadata(chat);
        participantes = metadata.participants;
        admins = participantes.filter(p => p.admin).map(p => p.id);
        const botId = sock.user.id.split(':')[0] + '@s.whatsapp.net';

        esMiGrupo = esElOwner(metadata.owner) || participantes.some(p => esElOwner(p.id) && p.admin === 'superadmin');
        esAdmin = admins.includes(remitente) || esOwner;
        botEsAdmin = admins.includes(botId);
      } catch (e) {}
    }

    // 1. FILTRO DE USUARIOS MUTEADOS
    if (esGrupo && !botApagadoEnGrupo.has(chat) && !esOwner) {
      const muteadosChat = usuariosMuteados.get(chat);
      if (muteadosChat && muteadosChat.has(remitente)) {
        try {
          await sock.sendMessage(chat, { delete: m.key });
        } catch (e) {}
        return;
      }
    }

    if (!texto) return;

    // 2. SEGURIDAD ANTILINK
    if (esGrupo && !botApagadoEnGrupo.has(chat) && antilinkActivo.has(chat) && !esAdmin) {
      if (/chat\.whatsapp\.com\/[a-zA-Z0-9]+/i.test(texto)) {
        try {
          await sock.sendMessage(chat, { delete: m.key });
          await sock.sendMessage(chat, {
            text: `🚫 *¡Antilink activo!* @${remitenteLimpio}, no se permiten enlaces de otros grupos aquí.`,
            mentions: [remitente]
          });
        } catch (e) {}
        return;
      }
    }

    const args = texto.split(/\s+/);
    const cmd = args[0].toLowerCase();
    const restoTexto = args.slice(1).join(' ');
    const contextInfo = m.message.extendedTextMessage?.contextInfo;
    const objetivo = contextInfo?.participant || (contextInfo?.mentionedJid && contextInfo.mentionedJid[0]);

    // COMANDO DE ENCENDIDO / APAGADO (SOLO OWNER O ADMINS)
    if (cmd === '.bot') {
      if (esGrupo && !esAdmin) {
        return sock.sendMessage(chat, { text: '⛔ Solo los administradores pueden encender o apagar el bot.' });
      }
      if (!esGrupo && !esOwner) return;

      if (restoTexto.toLowerCase() === 'off' || restoTexto.toLowerCase() === 'apagar') {
        botApagadoEnGrupo.add(chat);
        return sock.sendMessage(chat, { text: '🔴 *Bot Nagumo APAGADO* en este chat.\nUsa *.bot on* para volver a encenderlo.' });
      } else if (restoTexto.toLowerCase() === 'on' || restoTexto.toLowerCase() === 'encender') {
        botApagadoEnGrupo.delete(chat);
        return sock.sendMessage(chat, { text: '🟢 *Bot Nagumo ENCENDIDO.*' });
      }
      return sock.sendMessage(chat, { text: 'ℹ️ Usa: *.bot on* (encender) o *.bot off* (apagar).' });
    }

    if (botApagadoEnGrupo.has(chat)) return;

    // SALUDO DE NAGUMO EN JAPONÉS
    if (cmd === 'nagumo' || cmd === '.nagumo' || cmd === '/nagumo' || cmd === 'sakamoto') {
      return sock.sendMessage(chat, {
        text: '🎲 *「よっ、坂本くん〜 久しぶりだね！」*\n_(Yo, Sakamoto-kun~ Hisashiburi da ne!)_\n\nEscribe *.menu* para ver mis comandos.'
      });
    }

    // MENÚ PRINCIPAL
    if (cmd === 'menu' || cmd === '.menu' || cmd === '/menu') {
      const menuTexto = `╭━━〔 *南雲 与市 - SEGURIDAD* 〕━━╮
┃ 🎲 *「よっ、坂本くん〜」*
┃
┃ ⚡ *CONTROL (ADMIN / OWNER)*
┃ • *.bot on* / *.bot off*
┃ • *.welcome on* / *off*
┃
┃ 🛡️ *SEGURIDAD DE GRUPO*
┃ • *.antilink on* / *off*
┃ • *.grupo abrir* / *cerrar*
┃ • *.mute* (responde o menciona)
┃ • *.unmute* (responde o menciona)
┃ • *.ban* (responde o menciona)
┃
┃ 👑 *ADMINISTRACIÓN*
┃ • *.promote* (dar admin)
┃ • *.demote* (quitar admin)
┃ • *.todos* <mensaje>
┃ • *.hidetag* <mensaje>
┃ • *.link* (enlace del grupo)
┃ • *.reglas* / *.setreglas* <texto>
┃
┃ 🎲 *EXTRAS*
┃ • *nagumo* / *sakamoto*
╰━━━━━━━━━━━━━━━━━━━━━━━╯`;
      return sock.sendMessage(chat, { text: menuTexto });
