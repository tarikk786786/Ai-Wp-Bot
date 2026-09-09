import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import makeWASocket, {
  fetchLatestBaileysVersion,
  Browsers,
  useMultiFileAuthState,
  DisconnectReason,
} from "@whiskeysockets/baileys";
import pino from "pino";
import fs from "fs";
import { Boom } from "@hapi/boom";

process.on("uncaughtException", (err: any) => {
  if (
    err?.code === "EPIPE" ||
    err?.message?.includes("EPIPE") ||
    err?.message?.includes("Socket instance")
  ) {
    console.warn("Caught internal socket error, ignoring:", err.message);
    return;
  }
  console.error("Unhandled Exception:", err);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});

type BotStatus = "offline" | "connecting" | "online";

// WhatsApp Bot State
let waSocket: ReturnType<typeof makeWASocket> | null = null;
let currentQr: string | null = null;
let botStatus: BotStatus = "offline";
let connectionStatusStr = "Disconnected";
/** When false, connection.close must not auto-reconnect (manual stop / logout). */
let keepAlive = true;
/** Prevents overlapping startWhatsAppBot() calls. */
let isStarting = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;

const AUTH_DIR = "baileys_auth_info";
const MAX_RECONNECT_DELAY_MS = 30_000;

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(reason: string) {
  if (!keepAlive) {
    botStatus = "offline";
    connectionStatusStr = "Disconnected";
    return;
  }

  clearReconnectTimer();
  const delay = Math.min(
    1_000 * Math.pow(2, reconnectAttempts),
    MAX_RECONNECT_DELAY_MS
  );
  reconnectAttempts += 1;
  botStatus = "connecting";
  connectionStatusStr = `${reason}. Reconnecting in ${Math.round(delay / 1000)}s...`;
  console.log(connectionStatusStr);

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startWhatsAppBot();
  }, delay);
}

async function destroySocket() {
  const sock = waSocket;
  waSocket = null;
  if (!sock) return;
  try {
    sock.ev.removeAllListeners("connection.update");
    sock.ev.removeAllListeners("creds.update");
    sock.ev.removeAllListeners("messages.upsert");
  } catch {
    /* ignore */
  }
  try {
    sock.end(undefined);
  } catch {
    /* ignore */
  }
}

async function startWhatsAppBot() {
  if (isStarting) {
    return;
  }
  if (!keepAlive) {
    botStatus = "offline";
    connectionStatusStr = "Offline (stopped)";
    return;
  }

  isStarting = true;
  clearReconnectTimer();
  botStatus = "connecting";
  connectionStatusStr = "Starting Baileys connection...";
  currentQr = null;

  try {
    await destroySocket();

    const { version } = await fetchLatestBaileysVersion();
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

    const sock = makeWASocket({
      logger: pino({ level: "silent" }) as any,
      printQRInTerminal: false,
      auth: state,
      version,
      browser: Browsers.ubuntu("Chrome"),
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      markOnlineOnConnect: true,
    });
    waSocket = sock;

    sock.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        currentQr = qr;
        botStatus = "connecting";
        connectionStatusStr = "Waiting for QR scan...";
      }

      if (connection === "connecting") {
        botStatus = "connecting";
        if (!currentQr) {
          connectionStatusStr = "Connecting to WhatsApp...";
        }
      }

      if (connection === "close") {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        const wasManualStop = !keepAlive;

        waSocket = null;
        currentQr = null;

        if (wasManualStop) {
          botStatus = "offline";
          connectionStatusStr = "Offline (stopped)";
          return;
        }

        if (loggedOut) {
          keepAlive = false;
          botStatus = "offline";
          connectionStatusStr = "Logged out. Link device again to continue.";
          try {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          } catch {
            /* ignore */
          }
          return;
        }

        botStatus = "offline";
        scheduleReconnect(
          `Connection closed (code ${statusCode ?? "unknown"})`
        );
      } else if (connection === "open") {
        reconnectAttempts = 0;
        botStatus = "online";
        currentQr = null;
        connectionStatusStr = "Connected to WhatsApp";
        console.log("WhatsApp connection opened");
      }
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("messages.upsert", async (m) => {
      if (m.type !== "notify") return;

      for (const msg of m.messages) {
        if (!msg.message) continue;

        const messageExtract = (message: any): string => {
          if (!message) return "";
          if (message.conversation) return message.conversation;
          if (message.extendedTextMessage?.text)
            return message.extendedTextMessage.text;
          if (message.imageMessage?.caption)
            return message.imageMessage.caption;
          if (message.videoMessage?.caption)
            return message.videoMessage.caption;
          if (message.ephemeralMessage?.message)
            return messageExtract(message.ephemeralMessage.message);
          return "";
        };

        const text = messageExtract(msg.message);
        if (!text) continue;

        const jid = msg.key.remoteJid;
        if (!jid || !waSocket) continue;

        const textLower = text.trim().toLowerCase();
        if (msg.key.fromMe && !textLower.startsWith(".")) continue;

        try {
          await waSocket.readMessages([msg.key]);
          await waSocket.sendPresenceUpdate("available", jid);
        } catch {
          /* ignore presence errors */
        }

        if (textLower === ".ping" || textLower === "ping") {
          await waSocket.sendMessage(
            jid,
            { text: "Pong! 🏓 Tarik Bot is online and ready." },
            { quoted: msg }
          );
        } else if (
          textLower === ".menu" ||
          textLower === "menu" ||
          textLower === ".help" ||
          textLower === "help"
        ) {
          const menuText = `*🤖 Tarik Bot Menu*\n\nPrefix: .\n\n*Commands:*\n❯ .ping - Check bot status\n❯ .menu - Show this help menu\n\n_More features coming soon!_`;
          await waSocket.sendMessage(jid, { text: menuText }, { quoted: msg });
        } else if (textLower === ".owner") {
          await waSocket.sendMessage(
            jid,
            { text: "My owner is Tarik." },
            { quoted: msg }
          );
        }
      }
    });
  } catch (err: any) {
    console.error("Failed to start WhatsApp bot:", err);
    botStatus = "offline";
    connectionStatusStr = `Start failed: ${err?.message ?? "unknown error"}`;
    if (keepAlive) {
      scheduleReconnect("Start failed");
    }
  } finally {
    isStarting = false;
  }
}

async function stopWhatsAppBot() {
  keepAlive = false;
  clearReconnectTimer();
  reconnectAttempts = 0;
  botStatus = "offline";
  connectionStatusStr = "Offline (stopped)";
  currentQr = null;
  await destroySocket();
}

async function restartWhatsAppBot() {
  await stopWhatsAppBot();
  keepAlive = true;
  reconnectAttempts = 0;
  await startWhatsAppBot();
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  app.get("/api/whatsapp/status", (_req, res) => {
    res.json({
      status: botStatus,
      message: connectionStatusStr,
      qr: currentQr,
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      bot: botStatus,
      message: connectionStatusStr,
    });
  });

  app.post("/api/whatsapp/start", async (_req, res) => {
    keepAlive = true;
    if (botStatus === "online") {
      res.json({ success: false, message: "Bot is already online" });
      return;
    }
    if (botStatus === "connecting" || isStarting) {
      res.json({ success: true, message: "Bot is already connecting" });
      return;
    }
    reconnectAttempts = 0;
    void startWhatsAppBot();
    res.json({ success: true, message: "Bot starting" });
  });

  app.post("/api/whatsapp/stop", async (_req, res) => {
    await stopWhatsAppBot();
    res.json({ success: true, message: "Bot stopped" });
  });

  app.post("/api/whatsapp/restart", async (_req, res) => {
    void restartWhatsAppBot();
    res.json({ success: true, message: "Bot restarting" });
  });

  app.post("/api/whatsapp/paircode", async (req, res) => {
    const { phone } = req.body;
    if (!phone || typeof phone !== "string") {
      res.json({ success: false, message: "Phone number required" });
      return;
    }

    keepAlive = true;
    if (!waSocket || botStatus === "offline") {
      void startWhatsAppBot();
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }

    if (waSocket) {
      try {
        const code = await waSocket.requestPairingCode(phone.replace(/\D/g, ""));
        res.json({ success: true, code });
      } catch (e: any) {
        res.json({ success: false, message: e.message });
      }
    } else {
      res.json({ success: false, message: "Engine not ready" });
    }
  });

  app.post("/api/whatsapp/logout", async (_req, res) => {
    keepAlive = false;
    clearReconnectTimer();
    if (waSocket) {
      try {
        await waSocket.logout();
      } catch {
        /* ignore */
      }
      await destroySocket();
    }
    try {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    botStatus = "offline";
    currentQr = null;
    connectionStatusStr = "Logged out";
    res.json({ success: true, message: "Logged out successfully" });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    keepAlive = true;
    void startWhatsAppBot();
  });
}

startServer();
