import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import makeWASocket, { fetchLatestBaileysVersion, Browsers, useMultiFileAuthState, DisconnectReason } from "@whiskeysockets/baileys";
import pino from "pino";
import fs from "fs";
import { Boom } from "@hapi/boom";

process.on('uncaughtException', (err: any) => {
  if (err?.code === 'EPIPE' || err?.message?.includes('EPIPE') || err?.message?.includes('Socket instance')) {
    console.warn('Caught internal socket error, ignoring:', err.message);
    return;
  }
  console.error('Unhandled Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// WhatsApp Bot State
let waSocket: ReturnType<typeof makeWASocket> | null = null;
let currentQr: string | null = null;
let botStatus: "offline" | "connecting" | "online" = "offline";
let connectionStatusStr: string = "Disconnected";

async function startWhatsAppBot() {
  const { version, isLatest } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState('baileys_auth_info');
  botStatus = "connecting";
  connectionStatusStr = "Starting Baileys connection...";

  waSocket = makeWASocket({
    logger: pino({ level: 'silent' }) as any,
    printQRInTerminal: false,
    auth: state,
    version,
    browser: ['Tarik Bot', 'Chrome', '1.0.0'],
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    markOnlineOnConnect: true,
  });

  waSocket.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      currentQr = qr;
      connectionStatusStr = "Waiting for QR scan...";
    }

    if (connection === 'close') {
      botStatus = "offline";
      const shouldReconnect = (lastDisconnect?.error as Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
      connectionStatusStr = `Connection closed. Reconnecting: ${shouldReconnect}`;
      if (shouldReconnect) {
        startWhatsAppBot();
      } else {
        // Logged out, clean up auth folder
        try {
          fs.rmSync('baileys_auth_info', { recursive: true, force: true });
        } catch (e) {}
        currentQr = null;
      }
    } else if (connection === 'open') {
      botStatus = "online";
      currentQr = null;
      connectionStatusStr = "Connected to WhatsApp!";
      console.log('WhatsApp connection opened');
    }
  });

  waSocket.ev.on('creds.update', saveCreds);

  waSocket.ev.on('messages.upsert', async (m) => {
    if (m.type !== 'notify') return;

    for (const msg of m.messages) {
      if (!msg.message) continue;

      const messageExtract = (message: any): string => {
        if (!message) return '';
        if (message.conversation) return message.conversation;
        if (message.extendedTextMessage?.text) return message.extendedTextMessage.text;
        if (message.imageMessage?.caption) return message.imageMessage.caption;
        if (message.videoMessage?.caption) return message.videoMessage.caption;
        if (message.ephemeralMessage?.message) return messageExtract(message.ephemeralMessage.message);
        return '';
      };

      const text = messageExtract(msg.message);
      if (!text) continue;

      const jid = msg.key.remoteJid;
      if (!jid || !waSocket) continue;

      const textLower = text.trim().toLowerCase();
      // Allow if it's not fromMe, or if it is a command
      if (msg.key.fromMe && !textLower.startsWith('.')) continue;

      try {
        await waSocket.readMessages([msg.key]);
        await waSocket.sendPresenceUpdate('available', jid);
      } catch (err) {}

      if (textLower === '.ping' || textLower === 'ping') {
        await waSocket.sendMessage(jid, { text: 'Pong! 🏓 Tarik Bot is online and ready.' }, { quoted: msg });
      } else if (textLower === '.menu' || textLower === 'menu' || textLower === '.help' || textLower === 'help') {
        const menuText = `*🤖 Tarik Bot Menu*\n\nPrefix: .\n\n*Commands:*\n❯ .ping - Check bot status\n❯ .menu - Show this help menu\n\n_More features coming soon!_`;
        await waSocket.sendMessage(jid, { text: menuText }, { quoted: msg });
      } else if (textLower === '.owner') {
        await waSocket.sendMessage(jid, { text: 'My owner is Tarik.' }, { quoted: msg });
      }
    }
  });
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // JSON middleware
  app.use(express.json());

  // API Routes
  app.get("/api/whatsapp/status", (req, res) => {
    res.json({
      status: botStatus,
      message: connectionStatusStr,
      qr: currentQr
    });
  });

  app.post("/api/whatsapp/start", (req, res) => {
    if (botStatus === "offline") {
      startWhatsAppBot();
      res.json({ success: true, message: "Bot starting" });
    } else {
      res.json({ success: false, message: "Bot is already running or connecting" });
    }
  });

  app.post("/api/whatsapp/stop", (req, res) => {
    if (waSocket) {
      botStatus = "offline";
      connectionStatusStr = "Offline manually stopped";
      currentQr = null;
      waSocket.end(undefined);
      waSocket = null;
      res.json({ success: true, message: "Bot stopped" });
    } else {
      res.json({ success: false, message: "Bot not running" });
    }
  });

  app.post("/api/whatsapp/paircode", async (req, res) => {
    const { phone } = req.body;
    if (!waSocket || botStatus === "offline") {
      startWhatsAppBot();
      // wait a bit for socket to initialize
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    
    if (waSocket) {
      try {
        const code = await waSocket.requestPairingCode(phone);
        res.json({ success: true, code });
      } catch (e: any) {
        res.json({ success: false, message: e.message });
      }
    } else {
      res.json({ success: false, message: "Engine not ready" });
    }
  });

  app.post("/api/whatsapp/logout", (req, res) => {
    if (waSocket) {
      waSocket.logout();
      res.json({ success: true, message: "Logged out successfully" });
    } else {
      res.json({ success: false, message: "Not logged in" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    // Start bot on startup
    startWhatsAppBot();
  });
}

startServer();
