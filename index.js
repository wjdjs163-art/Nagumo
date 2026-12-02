const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;

// IMPORTANTE: Cambia este número por tu número de WhatsApp con código de país (sin + ni espacios)
const MI_NUMERO = '51944850134';

let codigoVinculacion = 'Generando código... actualiza esta página en 10 segundos.';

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

app.listen(PORT, () => console.log('Servidor web listo en puerto ' + PORT));

async function iniciarBot() {
  const { state, saveCreds } = await useMultiFileAuthState('sesion_nagumo');
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Nagumo Bot', 'Chrome', '1.0.0']
  });

  if (!sock.authState.creds.registered) {
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(MI_NUMERO);
        codigoVinculacion = code;
        console.log('TU CÓDIGO DE WHATSAPP ES:', code);
      } catch (err) {
        console.log('Error al pedir código:', err);
      }
    }, 3000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'close') {
      const reconectar = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (reconectar) iniciarBot();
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
