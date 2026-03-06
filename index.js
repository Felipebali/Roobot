import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason
} from '@whiskeysockets/baileys'

import pino from 'pino'
import fs from 'fs'
import chalk from 'chalk'
import qrcode from 'qrcode-terminal'

import './config.js'

// =====================
// MAPA DE PLUGINS
// =====================

const plugins = new Map()
const pluginFolder = './plugins'

// =====================
// CARGAR PLUGINS
// =====================

async function loadPlugins() {

  const files = fs.readdirSync(pluginFolder)

  for (let file of files) {

    if (!file.endsWith('.js')) continue

    try {

      const plugin = await import(`./plugins/${file}?update=${Date.now()}`)

      plugins.set(file, plugin.default)

      console.log(chalk.green(`✔ Plugin cargado → ${file}`))

    } catch (err) {

      console.log(chalk.red(`❌ Error en plugin ${file}`))
      console.log(err)

    }

  }

}

// =====================
// INICIAR BOT
// =====================

async function startBot() {

  await loadPlugins()

  const { state, saveCreds } = await useMultiFileAuthState('./session')

  const { version } = await fetchLatestBaileysVersion()

  const conn = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: [global.botname || 'Roobot', 'Chrome', '1.0']
  })

  conn.ev.on('creds.update', saveCreds)

  // =====================
  // CONEXIÓN
  // =====================

  conn.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {

    if (qr) {
      console.log(chalk.yellow('\n📱 Escanea el QR:\n'))
      qrcode.generate(qr, { small: true })
    }

    if (connection === 'open') {
      console.log(chalk.green(`🤖 ${global.botname} conectado`))
    }

    if (connection === 'close') {

      const reason = lastDisconnect?.error?.output?.statusCode

      if (reason !== DisconnectReason.loggedOut) {
        console.log(chalk.yellow('🔄 Reconectando...'))
        startBot()
      } else {
        console.log(chalk.red('❌ Sesión cerrada'))
      }

    }

  })

  // =====================
  // MENSAJES
  // =====================

  conn.ev.on('messages.upsert', async ({ messages }) => {

    const m = messages[0]

    if (!m.message) return
    if (m.key?.remoteJid === 'status@broadcast') return

    const msg =
      m.message.conversation ||
      m.message.extendedTextMessage?.text ||
      ''

    if (!msg.startsWith(global.prefix)) return

    const args = msg.slice(global.prefix.length).trim().split(/ +/)
    const command = args.shift().toLowerCase()

    for (let plugin of plugins.values()) {

      if (!plugin.command) continue

      if (plugin.command.includes(command)) {

        try {

          await plugin(m, {
            conn,
            text: args.join(' '),
            command,
            args
          })

        } catch (err) {

          console.log(chalk.red('❌ Error en plugin'))
          console.log(err)

        }

      }

    }

  })

}

startBot()
