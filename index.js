const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const MI_NUMERO = '51944850134';

let codigoVinculacion = 'Generando código... actualiza en 10 segundos.';
let codigoPedido = false;

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family: sans-serif; text-align: center; padding-top: 50px; background: #111; color: #fff;">
        <h1>Bot Nagumo Activo</h1>
        <p>Código de vinculación de WhatsApp:</p>
        <h2 style="font-size: 36px; letter-spacing: 5px; color: #25D366;">${codigoVinculacion}</h2>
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
        const code = await sock.requestPairingCode(MI_NUMERO);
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

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const m = messages[0];
    if (!m.message || m.key.fromMe) return;

    const texto = m.message.conversation || m.message.extendedTextMessage?.text || '';
    const remitente = m.key.remoteJid;

    if (texto.toLowerCase().startsWith('nagumo')) {
      await sock.sendMessage(remitente, {
        text: 'Hola, soy Nagumo. Ya estoy conectado y funcionando correctamente.'
      });
    }
  });
}

iniciarBot();
