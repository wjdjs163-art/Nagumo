const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

const OWNER_NUMERO = '51944850134';
const OWNER_JID = OWNER_NUMERO + '@s.whatsapp.net';
const FOTO_DESPEDIDA = 'https://githubusercontent.com';

let codigoVinculacion = 'Generando código... actualiza en 10 segundos.';
let codigoPedido = false;

const botApagadoEnGrupo = new Set();
const welcomeApagadoEnGrupo = new Set();
const usuariosMuteados = new Map();
const antilinkActivo = new Set();
const reglasGrupos = new Map();

function esElOwner(jid) {
  if (!jid) return false;
  return jid.split(':')[0].split('@')[0] === OWNER_NUMERO;
}

app.get('/', (req, res) => {
  res.send(`<html><body style="font-family:sans-serif;text-align:center;padding-top:50px;background:#111;color:#fff;"><h1>Bot Nagumo Activo</h1><h2 style="font-size:32px;letter-spacing:3px;color:#25D366;">${codigoVinculacion}</h2></body></html>`);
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
      }
    }, 5000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection }) => {
    if (connection === 'close') setTimeout(iniciarBot, 5000);
    else if (connection === 'open') codigoVinculacion = '¡WhatsApp conectado con éxito!';
  });

  sock.ev.on('group-participants.update', async ({ id, participants, action, author }) => {
    try {
      const metadata = await sock.groupMetadata(id).catch(() => null);
      const nombreGrupo = metadata?.subject || 'el grupo';
      const total = metadata?.participants?.length || 0;
      const esMiGrupo = metadata && (esElOwner(metadata.owner) || metadata.participants.some(p => esElOwner(p.id) && p.admin === 'superadmin'));

      for (const user of participants) {
        if (esElOwner(user) && (action === 'remove' || action === 'demote')) {
          if (esMiGrupo) {
            if (author && !esElOwner(author)) {
              await sock.groupParticipantsUpdate(id, [author], 'demote').catch(() => {});
              await sock.sendMessage(id, { text: `🚨 *¡ALERTA EN MI GRUPO!* @${author.split('@')[0]} intentó tocar al creador y perdió su admin.`, mentions: [author] });
            }
            if (action === 'remove') {
              const code = await sock.groupInviteCode(id).catch(() => null);
              if (code) await sock.sendMessage(OWNER_JID, { text: `🛡️ *Escudo de tu grupo:* Intentaron sacarte de *${nombreGrupo}*:\nhttps://whatsapp.com{code}` });
            } else if (action === 'demote') {
              await sock.groupParticipantsUpdate(id, [user], 'promote').catch(() => {});
            }
          } else if (action === 'remove') {
            await sock.sendMessage(OWNER_JID, { text: `ℹ️ Te eliminaron del grupo ajeno *${nombreGrupo}*.` });
          }
          continue;
        }

        if (botApagadoEnGrupo.has(id) || welcomeApagadoEnGrupo.has(id)) continue;
        const tag = `@${user.split('@')[0]}`;

        if (action === 'add') {
          await sock.sendMessage(id, {
            text: `╭━━〔 *BIENVENIDO/A* 〕━━╮\n🎲 *「ようこそ〜」*\n¡Hola ${tag}, bienvenido/a a *${nombreGrupo}*!\n👥 Ahora somos *${total}* integrantes.\n📜 Escribe *.reglas* para ver las normas.\n╰━━━━━━━━━━━━━━━━━━╯`,
            mentions: [user]
          });
        } else if (action === 'remove') {
          const cap = `╭━━〔 *DESPEDIDA* 〕━━╮\n🎲 *「バイバイ〜」*\n${tag} ha salido de *${nombreGrupo}*.\n👋 ¡Hasta pronto! Quedamos *${total}* integrantes.\n╰━━━━━━━━━━━━━━━━━╯`;
          try {
            await sock.sendMessage(id, { image: { url: FOTO_DESPEDIDA }, caption: cap, mentions: [user] });
          } catch (e) {
            await sock.sendMessage(id, { text: cap, mentions: [user] });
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
    const esOwner = m.key.fromMe || esElOwner(remitente);
    const texto = (m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || '').trim();

    let participantes = [], admins = [], esAdmin = false, botEsAdmin = false, esMiGrupo = false;
    if (esGrupo) {
      try {
        const metadata = await sock.groupMetadata(chat);
        participantes = metadata.participants;
        admins = participantes.filter(p => p.admin).map(p => p.id);
        esMiGrupo = esElOwner(metadata.owner) || participantes.some(p => esElOwner(p.id) && p.admin === 'superadmin');
        esAdmin = admins.includes(remitente) || esOwner;
                const miNum = sock.user.id.split(':')[0];
        const miLid = sock.user.lid ? sock.user.lid.split(':')[0] : '';
        botEsAdmin = admins.some(id => id.startsWith(miNum) || (miLid && id.startsWith(miLid)));

      } catch (e) {}
    }

    if (esGrupo && !botApagadoEnGrupo.has(chat) && !esOwner && usuariosMuteados.get(chat)?.has(remitente)) {
      return sock.sendMessage(chat, { delete: m.key }).catch(() => {});
    }

    if (!texto) return;

    if (esGrupo && !botApagadoEnGrupo.has(chat) && antilinkActivo.has(chat) && !esAdmin && /chat\.whatsapp\.com\/[a-zA-Z0-9]+/i.test(texto)) {
      await sock.sendMessage(chat, { delete: m.key }).catch(() => {});
      return sock.sendMessage(chat, { text: `🚫 *¡Antilink activo!* @${remitente.split('@')[0]}, no se permiten enlaces.`, mentions: [remitente] });
    }

    const args = texto.split(/\s+/);
    const cmd = args[0].toLowerCase();
    const resto = args.slice(1).join(' ');
    const ctx = m.message.extendedTextMessage?.contextInfo;
    const objetivo = ctx?.participant || ctx?.mentionedJid?.[0];

    if (cmd === '.bot') {
      if (esGrupo && !esAdmin) return sock.sendMessage(chat, { text: '⛔ Solo los administradores pueden encender o apagar el bot.' });
      if (!esGrupo && !esOwner) return;
      if (resto.toLowerCase() === 'off') { botApagadoEnGrupo.add(chat); return sock.sendMessage(chat, { text: '🔴 *Bot Nagumo APAGADO.*' }); }
      if (resto.toLowerCase() === 'on') { botApagadoEnGrupo.delete(chat); return sock.sendMessage(chat, { text: '🟢 *Bot Nagumo ENCENDIDO.*' }); }
      return sock.sendMessage(chat, { text: 'ℹ️ Usa: *.bot on* o *.bot off*' });
    }

    if (botApagadoEnGrupo.has(chat)) return;

    if (['nagumo', '.nagumo', '/nagumo', 'sakamoto'].includes(cmd)) {
      return sock.sendMessage(chat, { text: '🎲 *「よっ、坂本くん〜 久しぶりだね！」*\n_(Yo, Sakamoto-kun~ Hisashiburi da ne!)_\n\nEscribe *.menu* para ver mis comandos.' });
    }

    if (['menu', '.menu', '/menu'].includes(cmd)) {
      return sock.sendMessage(chat, { text: `╭━━〔 *南雲 与市 - SEGURIDAD* 〕━━╮\n┃ 🎲 *「よっ、坂本くん〜」*\n┃ ⚡ *.bot on* / *.bot off*\n┃ 👋 *.welcome on* / *off*\n┃ 🛡️ *.antilink on* / *off*\n┃ 🔒 *.grupo abrir* / *cerrar*\n┃ 🔇 *.mute* / *.unmute*\n┃ 🚫 *.ban* / *.kick*\n┃ 👑 *.promote* / *.demote*\n┃ 📢 *.todos* / *.hidetag*\n┃ 🔗 *.link* | 📜 *.reglas* | *.setreglas*\n╰━━━━━━━━━━━━━━━━━━━━━━━╯` });
    }

    const soloGrupos = ['.welcome', '.antilink', '.grupo', '.mute', '.unmute', '.ban', '.kick', '.promote', '.demote', '.todos', '.tagall', '.hidetag', '.link', '.reglas', '.setreglas'];
    if (!esGrupo && soloGrupos.includes(cmd)) return sock.sendMessage(chat, { text: '⚠️ Solo funciona en grupos.' });

    const reqAdmin = ['.welcome', '.antilink', '.grupo', '.mute', '.unmute', '.ban', '.kick', '.promote', '.demote', '.todos', '.tagall', '.hidetag', '.setreglas'];
    if (reqAdmin.includes(cmd) && !esAdmin) return sock.sendMessage(chat, { text: '⛔ Solo los administradores pueden usar este comando.' });

    if (cmd === '.welcome') {
      if (resto.toLowerCase() === 'on') { welcomeApagadoEnGrupo.delete(chat); return sock.sendMessage(chat, { text: '👋 *Bienvenidas y despedidas ACTIVADAS.*' }); }
      if (resto.toLowerCase() === 'off') { welcomeApagadoEnGrupo.add(chat); return sock.sendMessage(chat, { text: '🔕 *Bienvenidas y despedidas DESACTIVADAS.*' }); }
      return sock.sendMessage(chat, { text: 'ℹ️ Usa: *.welcome on* o *.welcome off*' });
    }

    if (cmd === '.antilink') {
      if (resto.toLowerCase() === 'on') { antilinkActivo.add(chat); return sock.sendMessage(chat, { text: '🛡️ *Antilink ACTIVADO.*' }); }
      if (resto.toLowerCase() === 'off') { antilinkActivo.delete(chat); return sock.sendMessage(chat, { text: '🔓 *Antilink DESACTIVADO.*' }); }
      return sock.sendMessage(chat, { text: 'ℹ️ Usa: *.antilink on* o *.antilink off*' });
    }

    if (cmd === '.grupo') {
      if (!botEsAdmin) return sock.sendMessage(chat, { text: '⚠️ Necesito ser administrador.' });
      if (resto.toLowerCase() === 'cerrar') { await sock.groupSettingUpdate(chat, 'announcement'); return sock.sendMessage(chat, { text: '🔒 *Grupo cerrado.*' }); }
      if (resto.toLowerCase() === 'abrir') { await sock.groupSettingUpdate(chat, 'not_announcement'); return sock.sendMessage(chat, { text: '🔓 *Grupo abierto.*' }); }
      return sock.sendMessage(chat, { text: 'ℹ️ Usa: *.grupo abrir* o *.grupo cerrar*' });
    }

    if (cmd === '.mute') {
      if (!objetivo) return sock.sendMessage(chat, { text: '⚠️ Responde o menciona a alguien.' });
      if (esElOwner(objetivo)) return sock.sendMessage(chat, { text: esMiGrupo ? '🛡️ *No puedes silenciar al creador de este grupo.*' : '⚠️ Este usuario está protegido.' });
      if (admins.includes(objetivo) && !esOwner) return sock.sendMessage(chat, { text: '⚠️ No puedes silenciar a un administrador.' });
      if (!usuariosMuteados.has(chat)) usuariosMuteados.set(chat, new Set());
      usuariosMuteados.get(chat).add(objetivo);
      return sock.sendMessage(chat, { text: '🔇 Usuario silenciado.', mentions: [objetivo] });
    }

    if (cmd === '.unmute') {
      if (!objetivo) return sock.sendMessage(chat, { text: '⚠️ Responde o menciona a alguien.' });
      usuariosMuteados.get(chat)?.delete(objetivo);
      return sock.sendMessage(chat, { text: '🔊 Usuario desmuteado.', mentions: [objetivo] });
    }

    if (cmd === '.ban' || cmd === '.kick') {
      if (!botEsAdmin) return sock.sendMessage(chat, { text: '⚠️ Necesito ser administrador.' });
      if (!objetivo) return sock.sendMessage(chat, { text: '⚠️ Responde o menciona a alguien.' });
      if (esElOwner(objetivo)) return sock.sendMessage(chat, { text: esMiGrupo ? '🛡️ *No puedes expulsar al creador de este grupo.*' : '⚠️ No se puede expulsar a este usuario.' });
      if (admins.includes(objetivo) && !esOwner) return sock.sendMessage(chat, { text: '⚠️ No puedes expulsar a un administrador.' });
      await sock.groupParticipantsUpdate(chat, [objetivo], 'remove');
      return sock.sendMessage(chat, { text: '🎲 *「バイバイ〜」* Usuario expulsado.' });
    }

    if (cmd === '.promote') {
      if (!botEsAdmin) return sock.sendMessage(chat, { text: '⚠️ Necesito ser administrador.' });
      if (!objetivo) return sock.sendMessage(chat, { text: '⚠️ Responde o menciona a alguien.' });
      await sock.groupParticipantsUpdate(chat, [objetivo], 'promote');
      return sock.sendMessage(chat, { text: '👑 Ahora es administrador.', mentions: [objetivo] });
    }

    if (cmd === '.demote') {
      if (!botEsAdmin) return sock.sendMessage(chat, { text: '⚠️ Necesito ser administrador.' });
      if (!objetivo) return sock.sendMessage(chat, { text: '⚠️ Responde o menciona a alguien.' });
      if (esElOwner(objetivo)) return sock.sendMessage(chat, { text: esMiGrupo ? '🛡️ *No puedes quitarle admin al creador de este grupo.*' : '⚠️ No se puede quitar el cargo.' });
      await sock.groupParticipantsUpdate(chat, [objetivo], 'demote');
      return sock.sendMessage(chat, { text: '📉 Cargo de administrador retirado.', mentions: [objetivo] });
    }

    if (cmd === '.todos' || cmd === '.tagall') {
      const ids = participantes.map(p => p.id);
      return sock.sendMessage(chat, { text: `🎲 *「ねえねえ、みんな〜」*\n${resto ? `*Aviso:* ${resto}\n\n` : ''}${ids.map(id => `• @${id.split('@')[0]}`).join('\n')}`, mentions: ids });
    }

    if (cmd === '.hidetag') {
      return sock.sendMessage(chat, { text: resto || '🎲 *「よっ、みんな〜」*', mentions: participantes.map(p => p.id) });
    }

    if (cmd === '.link') {
      if (!botEsAdmin) return sock.sendMessage(chat, { text: '⚠️ Necesito ser administrador.' });
      return sock.sendMessage(chat, { text: `🔗 https://whatsapp.com{await sock.groupInviteCode(chat)}` });
    }

    if (cmd === '.setreglas') {
      if (!resto) return sock.sendMessage(chat, { text: 'ℹ️ Ejemplo: *.setreglas No spam*' });
      reglasGrupos.set(chat, resto);
      return sock.sendMessage(chat, { text: '✅ *Reglas guardadas.*' });
    }

    if (cmd === '.reglas') {
      return sock.sendMessage(chat, { text: `╭━━〔 *REGLAS* 〕━━╮\n${reglasGrupos.get(chat) || '📜 Sin reglas configuradas.'}\n╰━━━━━━━━━━━━━━╯` });
    }
  });
}

iniciarBot();
